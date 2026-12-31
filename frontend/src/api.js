import { resumePayload } from './resume-payload.js';

/** @import { AccountProfile, LoginCityAlert, LoginDevice, LoginRecord, Session } from './types' */

const requestTimeoutMs = 10000;

/**
 * 请求时携带当前工作区的账号标识，避免其他标签页切换账号后将草稿写入错误的会话。
 * @param {string} path 相对于服务端 /api 的路径。
 * @param {{
 *   method?: string,
 *   session?: Session,
 *   body?: object,
 *   signal?: AbortSignal
 * }} [options] 请求选项。
 * @returns {Promise<any>} 服务端 JSON 数据，无响应体时返回 undefined。
 */
async function request(path, { method = 'GET', body, session, signal } = {}) {
  /** @type {Record<string, string>} */
  const headers = {};
  if (session?.user) {
    headers['X-Jianye-Account'] = session.user.id;
  }
  if (method !== 'GET') {
    headers['X-CSRF-TOKEN'] = session.csrfToken;
  }
  let payload;
  if (body instanceof URLSearchParams) {
    payload = body;
  } else if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const timeout = AbortSignal.timeout(requestTimeoutMs);
  const response = await fetch(`/api${path}`, {
    method,
    headers,
    body: payload,
    credentials: 'same-origin',
    cache: 'no-store',
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
  });
  if (!response.ok) {
    throw Object.assign(new Error('请求失败'), { status: response.status });
  }
  if (response.status === 204 || response.status === 201) {
    return;
  }
  return response.json();
}

/**
 * @param {AbortSignal} [signal] 离开会话时取消校验。
 * @returns {Promise<Session>} 当前登录状态和防跨站请求令牌。
 */
export const getSession = (signal) => request('/auth/session', { signal });

/** 模拟短信仅允许匿名会话，避免其他标签页登录后仍提交短信请求。 */
async function submitSmsRequest(path, body) {
  const session = await getSession();
  if (session.user) {
    throw Object.assign(new Error('账号已变更'), { status: 403 });
  }
  if (!session.localSmsEnabled) {
    throw Object.assign(new Error('本地模拟短信未启用'), { status: 503 });
  }
  return request(path, { method: 'POST', session, body });
}

/**
 * 申请注册验证码，接口不返回验证码和注册状态。
 * @param {string} phone 待注册手机号。
 * @returns {Promise<void>} 请求已受理。
 */
export const requestRegistrationCode = (phone) =>
  submitSmsRequest('/auth/register/code', { phone });

/**
 * 申请登录验证码，未注册的手机号不会收到短信。
 * @param {string} phone 登录手机号。
 * @returns {Promise<void>} 请求已受理。
 */
export const requestLoginCode = (phone) => submitSmsRequest('/auth/login/code', { phone });

/**
 * 申请找回密码验证码，接口不返回验证码和注册状态。
 * @param {string} phone 登录手机号。
 * @returns {Promise<void>} 请求已受理。
 */
export const requestResetCode = (phone) => submitSmsRequest('/auth/password-reset/code', { phone });

/**
 * 提交验证码和两次输入的新密码。重置成功后仍须登录。
 * @param {object} values 找回密码表单。
 * @param {string} values.phone 登录手机号。
 * @param {string} values.code 六位短信验证码。
 * @param {string} values.newPassword 新密码。
 * @param {string} values.confirmPassword 再次输入的新密码。
 * @returns {Promise<void>} 密码更新完成。
 */
export const resetPassword = (values) => submitSmsRequest('/auth/password-reset', values);

/**
 * 两种登录方式都会轮换会话。核对新会话后，才把本次提醒交给登录页。
 * @param {string} phone 本次提交的手机号。
 * @param {LoginCityAlert | undefined} alert 异地登录成功时返回的提醒。
 * @returns {Promise<Session>} 已确认身份的会话。
 */
async function readLoginSession(phone, alert) {
  const current = await getSession();
  if (current.user?.phone !== phone || (alert && alert.accountId !== current.user.id)) {
    throw Object.assign(new Error('会话无效'), { status: 403 });
  }
  return alert ? { ...current, loginAlert: alert } : current;
}

/**
 * 通过登录验证码进入已有账号，不提交密码或创建账号。
 * @param {string} phone 已去除首尾空格的手机号。
 * @param {string} code 六位登录验证码。
 * @returns {Promise<Session>} 已核实账号归属的会话。
 */
export async function signInByCode(phone, code) {
  const alert = await submitSmsRequest('/auth/login/sms', { phone, code });
  return readLoginSession(phone, alert);
}

/**
 * 注册和登录共用匿名会话令牌，登录成功后重新读取新会话。
 * @param {string} phone 已去除首尾空格的手机号。
 * @param {string} password 用户提交的原始密码。
 * @param {string} [registrationCode] 注册时提交的六位验证码，普通登录不传。
 * @returns {Promise<Session>} 已核实账号归属的会话。
 */
export async function signIn(phone, password, registrationCode) {
  const session = await getSession();
  if (session.user) {
    throw Object.assign(new Error('账号已变更'), { status: 403 });
  }
  if (registrationCode !== undefined) {
    await request('/auth/register', {
      method: 'POST',
      session,
      body: { phone, password, code: registrationCode },
    });
  }
  const alert = await request('/auth/login', {
    method: 'POST',
    session,
    body: new URLSearchParams({ phone, password }),
  });
  return readLoginSession(phone, alert);
}

/**
 * @param {Session} session 当前会话。
 * @param {AbortSignal} [signal] 离开当前工作区时中止加载。
 * @returns {Promise<AccountProfile>} 账号资料，旧账号未设置头像或昵称时使用空字符串。
 */
export async function getProfile(session, signal) {
  const { email, nickname, avatar } = await request('/account/profile', { session, signal });
  return { email, nickname: nickname ?? '', avatar: avatar ?? '' };
}

/**
 * 按需读取当前会话的登录记录，不在浏览器存储中保留来源地址。
 * @param {Session} session 已登录的本人会话。
 * @param {AbortSignal} [signal] 离开登录记录时取消请求。
 * @returns {Promise<LoginRecord[]>} 最近的成功登录，最新一次排在最前面。
 */
export const getLoginRecords = (session, signal) =>
  request('/account/login-records', { session, signal });

/**
 * @param {Session} session 当前登录会话。
 * @param {AbortSignal} [signal] 离开设备管理时取消请求。
 * @returns {Promise<LoginDevice[]>} 当前账号有效的登录设备，当前设备在前。
 */
export const getLoginDevices = (session, signal) =>
  request('/account/devices', { session, signal });

/**
 * @param {Session} session 当前登录会话。
 * @param {string} deviceId 目标设备本次登录的独立标识。
 * @returns {Promise<void>} 指定的其他设备已退出。
 */
export const logoutDevice = (session, deviceId) =>
  request(`/account/devices/${encodeURIComponent(deviceId)}/logout`, { method: 'POST', session });

/**
 * @param {Session} session 需要保留的当前登录会话。
 * @returns {Promise<void>} 本账号的其他设备均已退出。
 */
export const logoutOtherDevices = (session) =>
  request('/account/devices/logout-others', { method: 'POST', session });

/**
 * 未修改的头像无需重复上传。传入空字符串表示主动移除，账号归属由服务端确定。
 * @param {Session} session 当前会话。
 * @param {{email: string, nickname?: string, avatar?: string}} values 个人资料变更。
 * @returns {Promise<void>} 保存成功后完成。
 */
export const updateProfile = (session, values) =>
  request('/account/profile', { method: 'PUT', session, body: values });

/**
 * 修改当前登录账号的密码，保留输入中的首尾空白。
 * @param {Session} session 当前登录会话。
 * @param {{currentPassword: string, newPassword: string, confirmPassword: string}} values 改密表单。
 * @returns {Promise<void>} 密码更新完成。
 */
export const changePassword = (session, values) =>
  request('/account/password', { method: 'PUT', session, body: values });

/**
 * 为本次换号申请验证码。原手机号由服务端读取，浏览器只指定接收方和新号码。
 * @param {Session} session 当前登录会话。
 * @param {string} newPhone 待绑定手机号。
 * @param {'OLD' | 'NEW'} target 接收验证码的一方。
 * @returns {Promise<void>} 模拟短信已受理。
 */
export const requestPhoneChangeCode = (session, newPhone, target) =>
  request('/account/phone/code', { method: 'POST', session, body: { newPhone, target } });

/**
 * 同时提交两侧的验证码，成功后本次会话结束。
 * @param {Session} session 当前登录会话。
 * @param {{newPhone: string, oldCode: string, newCode: string}} values 换号表单。
 * @returns {Promise<void>} 账号已绑定至新手机号。
 */
export const changePhone = (session, values) =>
  request('/account/phone', { method: 'PUT', session, body: values });

/**
 * 为当前会话申请注销验证码，手机号由服务端读取。
 * @param {Session} session 当前登录会话。
 * @returns {Promise<void>} 模拟短信已受理。
 */
export const requestCancellationCode = (session) =>
  request('/account/cancel/code', { method: 'POST', session });

/**
 * @param {Session} session 要注销的登录账号。
 * @param {{code: string, confirmed: boolean}} values 注销验证码和不可恢复操作的确认结果。
 * @returns {Promise<void>} 账号和该账号的简历已删除。
 */
export const cancelAccount = (session, values) =>
  request('/account/cancel', { method: 'POST', session, body: values });

/**
 * @param {Session} session 要退出的会话。
 * @returns {Promise<void>} 服务端注销会话后完成。
 */
export const signOut = (session) => request('/auth/logout', { method: 'POST', session });

/**
 * @param {Session} session 用户主动确认接收旧版简历的会话。
 * @returns {Promise<{count: number}>} 实际迁入的简历数量。
 */
export const claimLegacy = (session) => request('/auth/legacy', { method: 'POST', session });

/**
 * 创建仅供本次登录使用的简历接口，版本号与简历内容分开传递。
 * @param {Session} session 已登录会话。
 * @param {AbortSignal} [signal] 退出账号时中止所有在途请求。
 * @returns {import('./types').ResumeApi} 当前账号的简历读写方法。
 */
export function resumeApi(session, signal) {
  return {
    list: () => request('/resumes?view=summary', { session, signal }),
    read: (id) => request(`/resumes/${id}`, { session, signal }),
    save: (document, baseRevision) =>
      request(`/resumes/${document.id}`, {
        session,
        signal,
        method: 'PUT',
        body: { document: resumePayload(document), baseRevision },
      }),
  };
}
