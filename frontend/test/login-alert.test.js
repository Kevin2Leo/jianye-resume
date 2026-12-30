import test from 'node:test';
import assert from 'node:assert/strict';
import { getSession, signIn, signInByCode } from '../src/api.js';

const phone = '13900000001';
const change = {
  accountId: 'owner',
  previousLocation: '浙江省 · 杭州市',
  previousLoginTime: 1000,
  currentLocation: '广东省 · 深圳市',
  currentLoginTime: 2000,
};

/** 模拟匿名会话、登录成功响应和重新核验身份三个步骤。 */
function mockLogin(context, loginPath, result) {
  let signedIn = false;
  context.mock.method(globalThis, 'fetch', async (path) => {
    if (path === '/api/auth/session') {
      return Response.json({
        user: signedIn ? { id: 'owner', phone } : null,
        localSmsEnabled: true,
        csrfToken: 'test',
      });
    }
    assert.equal(path, loginPath);
    signedIn = true;
    return result ? Response.json(result) : new Response(null, { status: 204 });
  });
}

test('密码登录携带本次城市变化，后续会话检查不再携带提醒', async (context) => {
  mockLogin(context, '/api/auth/login', change);
  const session = await signIn(phone, '123456');
  assert.deepEqual(session.loginAlert, change);
  assert.equal((await getSession()).loginAlert, undefined);
});

test('验证码登录也能收到异地提醒', async (context) => {
  mockLogin(context, '/api/auth/login/sms', change);
  const session = await signInByCode(phone, '012345');
  assert.deepEqual(session.loginAlert, change);
});

test('普通登录的空响应不生成异地提醒', async (context) => {
  mockLogin(context, '/api/auth/login', undefined);
  const session = await signIn(phone, '123456');
  assert.equal(session.loginAlert, undefined);
});

test('登录后的账号与提醒归属不一致时拒绝展示', async (context) => {
  mockLogin(context, '/api/auth/login', { ...change, accountId: 'other' });
  await assert.rejects(signIn(phone, '123456'), { status: 403 });
});
