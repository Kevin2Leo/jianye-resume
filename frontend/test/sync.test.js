import test from 'node:test';
import assert from 'node:assert/strict';
import { create, filterResumes } from '../src/data.js';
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

/** 模拟摘要接口，返回值不带照片、模块和排版数据。 */
function summaryServer(docs) {
  const server = mockServer();
  const reads = [];
  docs.forEach((document) => server.rows.set(document.id, { document, revision: 1 }));
  const { read } = server;
  server.list = async () => {
    return Array.from(server.rows.values(), ({ document, revision }) => {
      const { id, title, note, updated, trash = false, basic } = document;
      const { name, phone, email } = basic;
      return { id, revision, title, note, updated, trash, name, phone, email };
    });
  };
  server.read = (id) => {
    reads.push(id);
    return read(id);
  };
  return { server, reads };
}

test('首屏列表、搜索和回收站均只使用摘要，打开同一份简历复用请求及已加载版本', async () => {
  const docs = Array.from({ length: 20 }, (_, index) => ({
    ...create(true),
    title: `简历 ${index}`,
    note: `投递备注 ${index}`,
    trash: index >= 18,
  }));
  const { server, reads } = summaryServer(docs);
  const lib = createLibrary(memory(), server, 'first');
  await lib.sync();
  const { items } = lib.snapshot();
  assert.equal(items.length, 20);
  assert.equal(lib.snapshot().docs.length, 0);
  assert.equal(items[0].basic.photo, undefined);
  assert.equal(filterResumes(items, false, '投递备注 17')[0].id, docs[17].id);
  assert.equal(filterResumes(items, true, 'LINZX@')[0].trash, true);
  assert.deepEqual(reads, []);
  const { id } = docs[7];
  const [opened, same] = await Promise.all([lib.loadDocument(id), lib.loadDocument(id)]);
  assert.equal(opened, same);
  assert.deepEqual(opened, docs[7]);
  await lib.loadDocument(id);
  await lib.refresh();
  assert.deepEqual(reads, [id]);
});

test('重新打开编辑页只读取当前正文，后台的其他简历发生变化仅更新摘要', async () => {
  const first = create(true);
  const other = create();
  const { server, reads } = summaryServer([first, other]);
  const storage = memory();
  const lib = createLibrary(storage, server, 'first');
  lib.remember(first.id, false);
  lib.dispose();
  const restored = createLibrary(storage, server, 'first');
  await restored.sync();
  assert.deepEqual(reads, [first.id]);
  await server.save({ ...other, title: '另一台设备' }, 1);
  await server.save({ ...first, title: '更新当前简历' }, 1);
  await restored.refresh();
  assert.deepEqual(reads, [first.id, first.id]);
  assert.equal(restored.snapshot().docs[0].title, '更新当前简历');
  assert.equal(restored.snapshot().items[1].title, '另一台设备');
  assert.equal(restored.snapshot().historyVersion, 2);
});

test('返回列表后发现摘要版本变更，下一次打开刷新正文并保留隐藏内容', async () => {
  const doc = create(true);
  const { server, reads } = summaryServer([doc]);
  const lib = createLibrary(memory(), server, 'first');
  await lib.sync();
  await lib.loadDocument(doc.id);
  lib.remember(doc.id, true);
  const updated = { ...doc, note: '外部备注', sections: doc.sections.slice(1) };
  await server.save(updated, 1);
  await lib.refresh();
  assert.equal(lib.snapshot().items[0].note, '外部备注');
  assert.equal(lib.snapshot().revisions[doc.id], 1);
  assert.deepEqual(reads, [doc.id]);
  assert.deepEqual(await lib.loadDocument(doc.id), updated);
  lib.updateDocs(([full]) => [{ ...full, note: '本地备注' }]);
  await lib.flush();
  const saved = server.rows.get(doc.id).document;
  assert.deepEqual(saved.sections, updated.sections);
  assert.equal(saved.basic.photo, updated.basic.photo);
  assert.equal(saved.note, '本地备注');
  assert.equal(lib.snapshot().items[0].note, '本地备注');
});

test('摘要刷新不覆盖待上传草稿，发生冲突仍保留独立副本', async () => {
  const doc = create(true);
  const { server, reads } = summaryServer([doc]);
  const lib = createLibrary(memory(), server, 'first');
  await lib.sync();
  await lib.loadDocument(doc.id);
  lib.remember(doc.id, false);
  lib.updateDocs(([full]) => [{ ...full, title: '本地' }]);
  await server.save({ ...doc, title: '远端' }, 1);
  await lib.refresh();
  assert.equal(lib.snapshot().items[0].title, '本地');
  assert.equal(lib.snapshot().revisions[doc.id], 1);
  assert.equal((await lib.loadDocument(doc.id)).title, '本地');
  assert.deepEqual(reads, [doc.id]);
  await lib.flush();
  assert.equal(server.rows.get(doc.id).document.title, '远端');
  assert.equal(lib.snapshot().items.length, 2);
  assert.equal(lib.snapshot().docs[0].title, '本地（冲突副本）');
});

test('打开失败保留摘要并允许重试，其他简历仍可正常打开', async () => {
  const first = create();
  const other = create();
  const { server } = summaryServer([first, other]);
  const lib = createLibrary(memory(), server, 'first');
  await lib.sync();
  const { read } = server;
  server.read = async () => {
    throw new Error('模拟断网');
  };
  assert.equal(await lib.loadDocument(first.id), undefined);
  assert.equal(lib.snapshot().items.length, 2);
  assert.equal(lib.snapshot().pending.length, 0);
  server.read = read;
  assert.deepEqual(await lib.loadDocument(other.id), other);
  await lib.refresh();
  assert.ok(lib.snapshot().docs.some((doc) => doc.id === first.id));
  assert.deepEqual(await lib.loadDocument(first.id), first);
  assert.equal(lib.snapshot().status, '已同步');
});

test('上次编辑的简历已在其他设备移入回收站，重新进入时不加载它的正文', async () => {
  const doc = { ...create(true), trash: true };
  const { server, reads } = summaryServer([doc]);
  const lib = createLibrary(memory(), server, 'first');
  lib.remember(doc.id, false);
  await lib.sync();
  assert.equal(lib.snapshot().items[0].trash, true);
  assert.deepEqual(reads, []);
});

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

test('再次同步只读取远端变更，新增和移入回收站都能刷新', async () => {
  const server = mockServer();
  const first = create();
  const other = create();
  await server.save(first, 0);
  await server.save(other, 0);
  const lib = createLibrary(memory(), server, 'first');
  await lib.sync();
  const { read } = server;
  const reads = [];
  server.read = (id) => {
    reads.push(id);
    return read(id);
  };
  await server.save({ ...other, note: '另一设备' }, 1);
  await lib.sync();
  assert.deepEqual(reads, [other.id]);
  assert.equal(lib.snapshot().historyVersion, 0);
  assert.equal(lib.snapshot().docs[1].note, '另一设备');

  const added = create();
  await server.save({ ...first, trash: true }, 1);
  await server.save(added, 0);
  await Promise.all([lib.refresh(), lib.refresh(), lib.sync()]);
  assert.deepEqual(reads, [other.id, first.id, added.id]);
  assert.equal(lib.snapshot().docs[0].trash, true);
  assert.equal(lib.snapshot().docs[2].id, added.id);
  assert.equal(lib.snapshot().historyVersion, 1);
  assert.equal(lib.snapshot().status, '已同步');
});

test('单份读取失败时仍展示其他简历并上传草稿，重试只补读失败的正文', async (t) => {
  const server = mockServer();
  const broken = create();
  const good = create();
  const draft = create();
  await server.save(broken, 0);
  await server.save(good, 0);
  const lib = createLibrary(memory(), server, 'first');
  t.after(() => lib.dispose());
  const { read } = server;
  const reads = [];
  server.read = async (id) => {
    reads.push(id);
    if (id === broken.id && reads.length === 1) {
      throw new Error('读取超时');
    }
    return read(id);
  };
  lib.updateDocs(() => [draft]);
  await lib.sync();
  assert.ok(lib.snapshot().docs.includes(good));
  assert.ok(server.rows.has(draft.id));
  assert.equal(lib.snapshot().pending.length, 0);
  assert.equal(lib.snapshot().revisions[broken.id], undefined);
  assert.match(lib.snapshot().status, /加载失败/);
  await lib.sync();
  assert.deepEqual(reads, [broken.id, good.id, broken.id]);
  assert.ok(lib.snapshot().docs.includes(broken));
  assert.equal(lib.snapshot().status, '已同步');
});

test('列表刷新失败不阻塞保存，保留旧内容并在恢复后重新检查版本', async (t) => {
  const server = mockServer();
  const lib = await withDocument(memory(), server);
  t.after(() => lib.dispose());
  const [doc] = lib.snapshot().docs;
  const { list } = server;
  server.list = async () => {
    throw new Error('索引超时');
  };
  lib.updateDocs(() => [{ ...doc, title: '仍能保存' }]);
  await lib.sync();
  assert.equal(server.rows.get(doc.id).document.title, '仍能保存');
  assert.match(lib.snapshot().status, /重试/);
  server.list = list;
  await server.save({ ...doc, title: '其他设备' }, 2);
  await lib.refresh();
  assert.equal(lib.snapshot().docs[0].title, '其他设备');
  assert.equal(lib.snapshot().status, '已同步');
});

test('远端正文到达前开始编辑，刷新不能替换待保存内容或抬高它的基准版本', async (t) => {
  const server = mockServer();
  const lib = await withDocument(memory(), server);
  t.after(() => lib.dispose());
  const [doc] = lib.snapshot().docs;
  await server.save({ ...doc, title: '远端新标题' }, 1);
  const { read } = server;
  server.read = async (id) => {
    lib.updateDocs(() => [{ ...doc, title: '本地新标题' }]);
    return read(id);
  };
  await lib.refresh();
  assert.equal(lib.snapshot().docs[0].title, '本地新标题');
  assert.equal(lib.snapshot().revisions[doc.id], 1);
  server.read = read;
  await lib.flush();
  assert.equal(server.rows.get(doc.id).document.title, '远端新标题');
  assert.equal(lib.snapshot().docs[0].title, '本地新标题（冲突副本）');
});

test('迟到的读取结果不能覆盖已通过重试确认的更新版本', async () => {
  const server = mockServer();
  const lib = await withDocument(memory(), server);
  const [doc] = lib.snapshot().docs;
  const remote = { ...doc, title: '已到达服务器' };
  await server.save(remote, 1);
  const { read } = server;
  server.read = async (id) => {
    const old = await read(id);
    // 模拟第一次提交响应丢失，重试时服务端认出相同内容，随后又编辑了一次。
    server.save = async () => ({ revision: 3 });
    lib.updateDocs(() => [{ ...doc, title: '已保存的新版本' }]);
    await lib.flush();
    return old;
  };
  await lib.refresh();
  assert.equal(lib.snapshot().docs[0].title, '已保存的新版本');
  assert.equal(lib.snapshot().revisions[doc.id], 3);
});

test('各份草稿独立防抖和定时重试，编辑其他简历不会重发失败的请求', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const server = mockServer();
  const lib = createLibrary(memory(), server, 'first');
  t.after(() => lib.dispose());
  const first = create();
  const other = create();
  const { save } = server;
  const attempts = [];
  server.save = async (doc, revision) => {
    attempts.push(doc.id);
    if (attempts.length === 1) {
      throw new Error('单份上传失败');
    }
    return save(doc, revision);
  };
  lib.updateDocs(() => [first]);
  t.mock.timers.tick(500);
  lib.updateDocs(() => [first, other]);
  t.mock.timers.tick(50);
  await new Promise(setImmediate);
  assert.deepEqual(attempts, [first.id]);
  t.mock.timers.tick(500);
  await new Promise(setImmediate);
  assert.deepEqual(attempts, [first.id, other.id]);
  assert.deepEqual(lib.snapshot().pending, [first.id]);
  assert.match(lib.snapshot().issues[first.id], /保存失败/);
  t.mock.timers.tick(29500);
  await new Promise(setImmediate);
  assert.deepEqual(attempts, [first.id, other.id, first.id]);
  assert.equal(lib.snapshot().status, '已同步');
  assert.deepEqual(lib.snapshot().issues, {});
});

test('同一份草稿只发一次在途请求，另一份可以先完成保存', async () => {
  const server = mockServer();
  const lib = createLibrary(memory(), server, 'first');
  const first = create();
  const other = create();
  const hold = Promise.withResolvers();
  const { save } = server;
  let attempts = 0;
  server.save = async (doc, revision) => {
    if (doc.id === first.id) {
      attempts++;
      await hold.promise;
    }
    return save(doc, revision);
  };
  lib.updateDocs(() => [first, other]);
  const pending = Promise.all([lib.sync(), lib.flush(), lib.sync()]);
  await new Promise(setImmediate);
  assert.equal(attempts, 1);
  assert.ok(server.rows.has(other.id));
  hold.resolve();
  await pending;
  assert.equal(lib.snapshot().pending.length, 0);
});

test('冲突原件读取失败时保留本地草稿，其他草稿正常保存', async (t) => {
  const server = mockServer();
  const lib = await withDocument(memory(), server);
  t.after(() => lib.dispose());
  const [doc] = lib.snapshot().docs;
  const other = create();
  await server.save({ ...doc, title: '服务器原件' }, 1);
  const { read } = server;
  server.read = async () => {
    throw new Error('读取冲突失败');
  };
  lib.updateDocs(() => [{ ...doc, title: '本地修改' }, other]);
  await lib.sync();
  assert.deepEqual(lib.snapshot().pending, [doc.id]);
  assert.equal(lib.snapshot().revisions[doc.id], 1);
  assert.equal(lib.snapshot().docs[0].title, '本地修改');
  assert.ok(server.rows.has(other.id));
  server.read = read;
  await lib.sync();
  assert.equal(server.rows.get(doc.id).document.title, '服务器原件');
  assert.equal(lib.snapshot().docs[0].title, '本地修改（冲突副本）');
});

test('超限草稿保留在本标签页，精简前不重复上传', async () => {
  const storage = memory();
  const server = mockServer();
  const lib = createLibrary(storage, server, 'first');
  const doc = create();
  const item = doc.sections[0].items[0];
  doc.sections[0].items = Array(12).fill({ ...item, text: '简'.repeat(60000) });
  lib.updateDocs(() => [doc]);
  await lib.sync();
  assert.match(lib.snapshot().issues[doc.id], /2 MB/);
  assert.equal(server.rows.size, 0);
  assert.equal(JSON.parse(storage.getItem('jianye.drafts.v3.first')).docs[0].id, doc.id);
  lib.updateDocs(() => [{ ...doc, sections: [] }]);
  await lib.flush();
  assert.equal(server.rows.size, 1);
  assert.equal(lib.snapshot().status, '已同步');
});

test('限并发读取正文，完成顺序不影响首次选中项', async () => {
  const server = mockServer();
  const docs = Array.from({ length: 20 }, () => create());
  await Promise.all(docs.map((doc) => server.save(doc, 0)));
  const lib = createLibrary(memory(), server, 'first');
  const { read } = server;
  const first = Promise.withResolvers();
  let active = 0;
  let peak = 0;
  server.read = async (id) => {
    active++;
    peak = Math.max(peak, active);
    if (id === docs[0].id) {
      await first.promise;
    } else {
      await new Promise(setImmediate);
    }
    active--;
    return read(id);
  };
  const ready = lib.sync();
  await new Promise(setImmediate);
  first.resolve();
  await ready;
  assert.equal(peak, 4);
  assert.equal(lib.snapshot().current, docs[0].id);
  assert.deepEqual(lib.snapshot().docs, docs);
});

test('并发读取中会话失效时停止重试，忽略随后返回的正文', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const server = mockServer();
  const first = create();
  await server.save(first, 0);
  const other = create();
  await server.save(other, 0);
  const delayed = Promise.withResolvers();
  let expired = 0;
  let writes = 0;
  const lib = createLibrary(memory(), server, 'first', () => expired++);
  server.save = async () => {
    writes++;
    throw new Error('上传超时');
  };
  lib.updateDocs(() => [create()]);
  await lib.flush();
  server.read = async (id) => {
    if (id === other.id) {
      return delayed.promise;
    }
    throw Object.assign(new Error(), { status: 401 });
  };
  await lib.refresh();
  delayed.resolve(server.rows.get(other.id));
  await new Promise(setImmediate);
  t.mock.timers.tick(30000);
  await lib.sync();
  assert.equal(expired, 1);
  assert.equal(writes, 1);
  assert.equal(lib.snapshot().docs.length, 1);
  assert.equal(lib.snapshot().pending.length, 1);
});
