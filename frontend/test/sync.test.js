import test from 'node:test';
import assert from 'node:assert/strict';
import { create } from '../src/data.js';
import { createLibrary } from '../src/resumes.js';

function memory(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
}

function mockServer() {
  const rows = new Map();
  return {
    rows,
    list: async () => Array.from(rows, ([id, row]) => ({ id, revision: row.revision })),
    read: async (id) => rows.get(id),
    async save(document, baseRevision) {
      const current = rows.get(document.id)?.revision ?? 0;
      if (current !== baseRevision) {
        throw Object.assign(new Error(), { status: 409 });
      }
      rows.set(document.id, { document, revision: current + 1 });
      return { revision: current + 1 };
    },
  };
}

async function withDocument(storage, server) {
  const lib = createLibrary(storage, server, 'first');
  await lib.sync();
  lib.updateDocs(() => [create(true)]);
  await lib.sync();
  return lib;
}

test('登录后不读取旧版匿名简历', async () => {
  const old = JSON.stringify({ docs: [create(true)] });
  const storage = memory({ 'jianye.library.v1': old, 'jianye.library.v2': old });
  const server = mockServer();
  const lib = createLibrary(storage, server, 'first');
  await lib.sync();
  assert.equal(server.rows.size, 0);
  assert.equal(lib.snapshot().docs.length, 0);
  assert.equal(storage.getItem('jianye.library.v1'), old);
  assert.equal(storage.getItem('jianye.library.v2'), old);
});

test('只缓存未同步的草稿，切换账号后不能访问原有草稿', async () => {
  const storage = memory();
  const a = await withDocument(storage, mockServer());
  assert.equal(JSON.parse(storage.getItem('jianye.drafts.v3.first')).docs.length, 0);
  a.updateDocs(([doc]) => [{ ...doc, title: '私有草稿' }]);
  a.dispose();
  const b = createLibrary(storage, mockServer(), 'second');
  await b.sync();
  assert.equal(b.snapshot().docs.length, 0);
  assert.equal(createLibrary(storage, mockServer(), 'first').snapshot().docs[0].title, '私有草稿');
});

test('会话失效时停止排队写入，并只通知一次', async () => {
  const server = mockServer();
  let expired = 0;
  let attempts = 0;
  const lib = createLibrary(memory(), server, 'user', () => expired++);
  server.save = async () => {
    attempts++;
    throw Object.assign(new Error(), { status: 403 });
  };
  lib.updateDocs(() => [create()]);
  await lib.sync();
  await lib.sync();
  assert.equal(expired, 1);
  assert.equal(attempts, 1);
});

test('重新打开后重试离线期间的回收站操作', async () => {
  const storage = memory();
  const server = mockServer();
  const lib = await withDocument(storage, server);
  lib.updateDocs(([doc]) => [{ ...doc, trash: true }]);
  const { save } = server;
  server.save = async () => {
    throw new Error('offline');
  };
  await lib.sync();
  assert.equal(lib.snapshot().pending.length, 1);
  lib.dispose();
  server.save = save;
  const fresh = createLibrary(storage, server, 'first');
  await fresh.sync();
  const [row] = server.rows.values();
  assert.equal(row.document.trash, true);
  assert.equal(row.revision, 2);
});

test('保存期间继续编辑，最终提交最新版本', async () => {
  const server = mockServer();
  const lib = await withDocument(memory(), server);
  const { save } = server;
  server.save = (doc, rev) => {
    if (rev === 1) {
      lib.updateDocs(([d]) => [{ ...d, title: '最后修改' }]);
    }
    return save(doc, rev);
  };
  lib.updateDocs(([d]) => [{ ...d, title: '第一次修改' }]);
  await lib.sync();
  lib.dispose();
  assert.equal([...server.rows.values()][0].document.title, '最后修改');
  assert.equal(lib.snapshot().pending.length, 0);
});

test('版本冲突时另存本地副本，保留服务器原件', async () => {
  const server = mockServer();
  const lib = await withDocument(memory(), server);
  const [local] = lib.snapshot().docs;
  await server.save({ ...local, note: '远端' }, 1);
  lib.updateDocs(() => [{ ...local, note: '本地' }]);
  await lib.sync();
  assert.equal(server.rows.size, 2);
  assert.equal(server.rows.get(local.id).document.note, '远端');
  assert.equal(lib.snapshot().docs[0].note, '本地');
  assert.equal(lib.snapshot().conflict, true);
});

test('当前简历发生冲突后，续写和刷新都停留在本地副本', async () => {
  const storage = memory();
  const server = mockServer();
  const original = create(true);
  await server.save(original, 0);
  const lib = createLibrary(storage, server, 'first');
  await lib.sync();
  assert.equal(lib.snapshot().current, original.id);

  await server.save({ ...original, title: '另一窗口的原件' }, 1);
  lib.updateDocs(([doc]) => [{ ...doc, title: '我的修改' }]);
  await lib.sync();
  const { current } = lib.snapshot();
  assert.notEqual(current, original.id);
  assert.equal(server.rows.get(current).document.title, '我的修改（冲突副本）');

  lib.updateDocs((docs) => {
    return docs.map((doc) => (doc.id === current ? { ...doc, title: '继续编辑' } : doc));
  });
  await lib.sync();
  lib.dispose();
  const restored = createLibrary(storage, server, 'first');
  await restored.sync();
  assert.equal(restored.snapshot().current, current);
  assert.equal(server.rows.get(current).document.title, '继续编辑');
  assert.equal(server.rows.get(original.id).document.title, '另一窗口的原件');
  assert.equal(server.rows.get(original.id).revision, 2);
});

test('读取冲突原件期间切换简历，后台生成副本不改变当前选择', async () => {
  const server = mockServer();
  const lib = await withDocument(memory(), server);
  const [original] = lib.snapshot().docs;
  const other = create();
  lib.remember(original.id, false);
  await server.save({ ...original, title: '远端' }, 1);
  const { read } = server;
  server.read = async (id) => {
    lib.remember(other.id, false);
    return read(id);
  };
  lib.updateDocs(() => [{ ...original, title: '本地' }, other]);
  await lib.sync();
  assert.equal(lib.snapshot().current, other.id);
  assert.equal(lib.snapshot().library, false);
  assert.equal(server.rows.size, 3);
  assert.equal(server.rows.get(original.id).document.title, '远端');
});

test('列表中的备注输入框跟随冲突副本，返回编辑仍指向原先选中的其他简历', async () => {
  const server = mockServer();
  const lib = await withDocument(memory(), server);
  const [original] = lib.snapshot().docs;
  const other = create();
  lib.remember(other.id, true);
  lib.editNote(original.id);
  await server.save({ ...original, note: '另一窗口的备注' }, 1);
  lib.updateDocs(() => [{ ...original, note: '本地备注' }, other]);
  await lib.sync();
  const { current, noteId, library } = lib.snapshot();
  assert.equal(library, true);
  assert.equal(current, other.id);
  assert.notEqual(noteId, original.id);
  assert.equal(server.rows.get(noteId).document.note, '本地备注');
  assert.equal(server.rows.get(original.id).document.note, '另一窗口的备注');
  lib.remember(current, false);
  assert.equal(lib.snapshot().noteId, '');
});

test('单份简历不符合要求时继续保存其余简历', async () => {
  const server = mockServer();
  const lib = await withDocument(memory(), server);
  const { save } = server;
  server.save = (doc, rev) => {
    if (doc.note === 'oversized') {
      throw Object.assign(new Error(), { status: 413 });
    }
    return save(doc, rev);
  };
  const valid = create();
  lib.updateDocs(([first]) => [{ ...first, note: 'oversized' }, valid]);
  await lib.sync();
  assert.equal(lib.snapshot().pending.length, 1);
  assert.ok(server.rows.has(valid.id));
  assert.equal(lib.snapshot().status, '内容异常，未同步');
});

test('无法读取的草稿保留原文，同步后仍提示用户备份', async () => {
  const key = 'jianye.drafts.v3.first';
  const raw = JSON.stringify({ accountId: 'first', docs: [], pending: ['unknown'] });
  const storage = memory({ [key]: raw });
  const library = createLibrary(storage, mockServer(), 'first');
  await library.sync();
  assert.equal(library.snapshot().localSaved, false);
  assert.equal(storage.getItem(key), raw);
});

test('读取冲突原件期间的编辑也进入冲突副本', async () => {
  const server = mockServer();
  const library = await withDocument(memory(), server);
  const [local] = library.snapshot().docs;
  await server.save({ ...local, note: '服务器原件' }, 1);
  const { read } = server;
  server.read = async (id) => {
    library.updateDocs(([doc]) => [{ ...doc, note: '读取时的最后一次编辑' }]);
    return read(id);
  };
  library.updateDocs(() => [{ ...local, note: '待同步' }]);
  await library.sync();
  library.dispose();
  assert.equal(server.rows.get(local.id).document.note, '服务器原件');
  assert.equal(library.snapshot().docs[0].note, '读取时的最后一次编辑');
  assert.equal(library.snapshot().pending.length, 0);
});
