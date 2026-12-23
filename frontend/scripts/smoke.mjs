import { randomInt } from 'node:crypto';
import assert from 'node:assert/strict';
import { createLibrary } from '../src/resumes.js';
import { create, parseBackup } from '../src/data.js';
import { getSession, getProfile, updateProfile, resumeApi, signIn, signOut } from '../src/api.js';

// 仅在独立开发环境创建两个临时账号。脚本自行管理会话，不读取浏览器 Cookie。
const origin = new URL(process.argv[2] || 'http://127.0.0.1:5173');
assert.ok(['localhost', '127.0.0.1'].includes(origin.hostname));
const send = globalThis.fetch;
const sessionCookies = new Headers();
globalThis.fetch = async (path, options) => {
  const headers = new Headers(options?.headers);
  if (sessionCookies.has('cookie')) {
    headers.set('cookie', sessionCookies.get('cookie'));
  }
  const response = await send(new URL(path, origin), { ...options, headers });
  const next = response.headers.get('set-cookie');
  if (next) {
    sessionCookies.set('cookie', next.split(';')[0]);
  }
  return response;
};

async function start(session) {
  const lib = createLibrary(
    { getItem: () => null, setItem: () => {} },
    resumeApi(session),
    session.user.id,
  );
  await lib.sync();
  assert.equal(lib.snapshot().status, '已同步');
  return lib;
}

const suffix = randomInt(10000000, 100000000);
const phone = `139${suffix}`;
const password = crypto.randomUUID();
const a = await signIn(phone, password, true);
assert.equal(a.user.phone, phone);
assert.equal((await getProfile(a)).email, '');
await updateProfile(a, 'contact@example.org');
const first = await start(a);
assert.equal(first.snapshot().docs.length, 0);
const original = create(true);
first.updateDocs(() => [original]);
await first.sync();
for (const trash of [true, false]) {
  first.updateDocs(([doc]) => [{ ...doc, title: '集成测试 📝', note: '保存测试', trash }]);
  await first.sync();
  const other = await start(a);
  const state = other.snapshot();
  assert.equal(state.docs.length, 1);
  assert.equal(state.docs[0].id, original.id);
  assert.equal(state.docs[0].title, '集成测试 📝');
  assert.equal(state.docs[0].trash, trash);
  assert.deepEqual(parseBackup(JSON.stringify(state.docs[0])).style, original.style);
  assert.equal(state.docs[0].sections[1].items[0].text, original.sections[1].items[0].text);
  await start(a);
}
await signOut(a);
assert.equal((await getSession()).user, null);
await assert.rejects(resumeApi(a).list(), { status: 401 });

const b = await signIn(`138${suffix}`, crypto.randomUUID(), true);
assert.equal((await start(b)).snapshot().docs.length, 0);
await assert.rejects(resumeApi(b).read(original.id), { status: 404 });
await assert.rejects(resumeApi(b).save({ ...original, trash: true }, 3), { status: 404 });
await assert.rejects(resumeApi(b).save(original, 0), { status: 404 });
await assert.rejects(resumeApi(a).list(), { status: 403 });
await signOut(b);
const returning = await signIn(phone, password);
assert.equal((await getProfile(returning)).email, 'contact@example.org');
const saved = await resumeApi(returning).read(original.id);
assert.equal(saved.document.trash, false);
assert.equal(saved.revision, 3);
await signOut(returning);
process.stdout.write(
  '联调通过，已覆盖手机号注册、登录、联系邮箱、简历读写、回收站、还原、账号隔离、退出与重新登录。\n',
);
