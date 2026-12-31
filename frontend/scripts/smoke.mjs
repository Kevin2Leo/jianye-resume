import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import assert from 'node:assert/strict';
import { createLibrary } from '../src/resumes.js';
import { create, parseBackup } from '../src/data.js';
import {
  getSession,
  getProfile,
  getLoginRecords,
  getLoginDevices,
  logoutDevice,
  logoutOtherDevices,
  updateProfile,
  changePassword,
  changePhone,
  cancelAccount,
  requestCancellationCode,
  requestPhoneChangeCode,
  requestLoginCode,
  requestRegistrationCode,
  resumeApi,
  signIn,
  signInByCode,
  signOut,
} from '../src/api.js';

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

/** 从独立测试环境的本机模拟收件箱取码，不在浏览器或日志中暴露验证码。 */
function readSmsCode(purpose, phone) {
  const env = { ...process.env };
  if (env.REDIS_PASSWORD) {
    env.REDISCLI_AUTH = env.REDIS_PASSWORD;
  }
  const key = `jianye:local:${purpose}:${phone}`;
  const args = ['-h', '127.0.0.1', '-p', env.REDIS_PORT || '6379', '--raw', 'HGET', key, 'code'];
  const code = execFileSync(env.REDIS_CLI || 'redis-cli', args, {
    env,
    encoding: 'utf8',
    timeout: 3000,
    windowsHide: true,
  }).trim();
  if (!/^[0-9]{6}$/.test(code)) {
    throw new Error('未读到模拟短信验证码，请检查本地 Redis 配置');
  }
  return code;
}

const wrong = (code) => (code === '000000' ? '111111' : '000000');

async function registerTestAccount(phone, password) {
  await requestRegistrationCode(phone);
  const code = readSmsCode('register', phone);
  await assert.rejects(signIn(phone, password, wrong(code)), { status: 422 });
  return signIn(phone, password, code);
}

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
const password = '123456';
const a = await registerTestAccount(phone, password);
assert.equal(a.user.phone, phone);
const initialRecords = await getLoginRecords(a);
assert.equal(initialRecords.length, 1);
assert.ok(initialRecords[0].loginTime > 0 && initialRecords[0].ip && initialRecords[0].device);
assert.ok(initialRecords[0].ipLocation);
assert.deepEqual(await getLoginRecords(a), initialRecords);
const [current] = await getLoginDevices(a);
assert.ok(current.current && current.deviceId);
assert.equal(current.loginTime, initialRecords[0].loginTime);
assert.equal(current.ipLocation, initialRecords[0].ipLocation);
await assert.rejects(logoutDevice(a, current.deviceId), { status: 400 });
await logoutOtherDevices(a);
assert.equal((await getLoginDevices(a))[0].deviceId, current.deviceId);
assert.equal((await getProfile(a)).email, '');
await updateProfile(a, { email: 'contact@example.org', nickname: '  简页测试  ' });
assert.equal((await getProfile(a)).nickname, '简页测试');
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
  assert.equal(state.items.length, 1);
  assert.equal(state.docs.length, 0);
  assert.equal(state.items[0].id, original.id);
  assert.equal(state.items[0].title, '集成测试 📝');
  assert.equal(state.items[0].note, '保存测试');
  assert.equal(state.items[0].trash, trash);
  const full = await other.loadDocument(original.id);
  assert.deepEqual(parseBackup(JSON.stringify(full)).style, original.style);
  assert.equal(full.sections[1].items[0].text, original.sections[1].items[0].text);
  await start(a);
}
await signOut(a);
assert.equal((await getSession()).user, null);
await assert.rejects(resumeApi(a).list(), { status: 401 });

const secondPhone = `138${suffix}`;
const b = await registerTestAccount(secondPhone, password);
assert.equal((await getLoginRecords(b)).length, 1);
await assert.rejects(getLoginRecords(a), { status: 403 });
await assert.rejects(getLoginDevices(a), { status: 403 });
assert.equal((await start(b)).snapshot().docs.length, 0);
await assert.rejects(resumeApi(b).read(original.id), { status: 404 });
await assert.rejects(resumeApi(b).save({ ...original, trash: true }, 3), { status: 404 });
await assert.rejects(resumeApi(b).save(original, 0), { status: 404 });
await assert.rejects(resumeApi(a).list(), { status: 403 });
// 使用第二个测试账号验证改密，完成后恢复测试默认密码。
const next = 'New+Password 123';
const values = { currentPassword: password, newPassword: next, confirmPassword: next };
await assert.rejects(changePassword(b, { ...values, currentPassword: 'wrong' }), { status: 422 });
await assert.rejects(changePassword(b, { ...values, confirmPassword: 'repeat' }), { status: 400 });
await changePassword(b, values);
assert.equal((await getSession()).user.id, b.user.id);
await signOut(b);
await assert.rejects(signIn(secondPhone, password), { status: 401 });
const changed = await signIn(secondPhone, next);
await changePassword(changed, {
  currentPassword: next,
  newPassword: password,
  confirmPassword: password,
});
await signOut(changed);
// 通过登录验证码回到第一个账号，核对简历归属，并验证退出后不能重复使用。
await requestLoginCode(phone);
const loginCode = readSmsCode('login', phone);
await assert.rejects(signInByCode(phone, wrong(loginCode)), { status: 422 });
const returning = await signInByCode(phone, loginCode);
const smsRecords = await getLoginRecords(returning);
const devices = await getLoginDevices(returning);
assert.equal(devices.length, 1);
assert.notEqual(devices[0].deviceId, current.deviceId);
await assert.rejects(logoutDevice(returning, current.deviceId), { status: 404 });
assert.equal(smsRecords.length, 2);
assert.equal(devices[0].ipLocation, smsRecords[0].ipLocation);
assert.deepEqual(smsRecords[1], initialRecords[0]);
assert.equal(returning.user.id, a.user.id);
assert.equal((await getProfile(returning)).email, 'contact@example.org');
const saved = await resumeApi(returning).read(original.id);
assert.equal(saved.document.trash, false);
assert.equal(saved.revision, 3);
await signOut(returning);
await assert.rejects(signInByCode(phone, loginCode), { status: 422 });
const byPassword = await signIn(phone, password);
assert.equal(byPassword.user.id, a.user.id);
// 同一个测试账号换号后仍能读取原简历，原号码不能再登录该账号。
const newPhone = `137${suffix}`;
await assert.rejects(requestPhoneChangeCode(byPassword, secondPhone, 'NEW'), { status: 409 });
await requestPhoneChangeCode(byPassword, newPhone, 'OLD');
await requestPhoneChangeCode(byPassword, newPhone, 'NEW');
const oldCode = readSmsCode('change:old', phone);
const newCode = readSmsCode('change:new', newPhone);
await assert.rejects(changePhone(byPassword, { newPhone, oldCode: wrong(oldCode), newCode }), {
  status: 422,
});
await assert.rejects(changePhone(byPassword, { newPhone, oldCode, newCode: wrong(newCode) }), {
  status: 422,
});
assert.equal((await getSession()).user.phone, phone);
await changePhone(byPassword, { newPhone, oldCode, newCode });
assert.equal((await getSession()).user, null);
await assert.rejects(signIn(phone, password), { status: 401 });
const rebound = await signIn(newPhone, password);
assert.equal((await getLoginRecords(rebound)).length, 4);
assert.equal(rebound.user.id, a.user.id);
assert.equal((await getProfile(rebound)).email, 'contact@example.org');
assert.equal((await getProfile(rebound)).nickname, '简页测试');
assert.deepEqual((await resumeApi(rebound).read(original.id)).document, saved.document);
// 仅显式启用时注销本轮刚注册并核对过标识的测试账号。
if (process.argv.includes('--test-cancellation')) {
  await requestCancellationCode(rebound);
  const code = readSmsCode('cancel', newPhone);
  await assert.rejects(requestCancellationCode(rebound), { status: 429 });
  await assert.rejects(cancelAccount(rebound, { code, confirmed: false }), { status: 400 });
  await assert.rejects(cancelAccount(rebound, { code: wrong(code), confirmed: true }), {
    status: 422,
  });
  assert.equal((await getSession()).user.id, a.user.id);
  await cancelAccount(rebound, { code, confirmed: true });
  assert.equal((await getSession()).user, null);
  await assert.rejects(signIn(newPhone, password), { status: 401 });
  const other = await signIn(secondPhone, password);
  assert.equal(other.user.id, b.user.id);
  await signOut(other);
  process.stdout.write(
    '注销联调通过，已验证发送冷却、主动确认、验证码校验、旧凭据失效和其他账号登录。\n',
  );
} else {
  await signOut(rebound);
}
process.stdout.write(
  '联调通过，已覆盖注册、密码登录、验证码登录与防重用、登录记录、登录设备、昵称和联系邮箱、改密、双码换号、简历读写、回收站和账号隔离。\n',
);
