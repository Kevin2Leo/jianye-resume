/** @import { Session } from './types' */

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

/**
 * 注册和登录共用匿名会话令牌，登录成功后重新读取新会话。
 * @param {string} phone 已去除首尾空格的手机号。
 * @param {string} password 用户提交的原始密码。
 * @param {boolean} [register] 是否先创建账号。
 * @returns {Promise<Session>} 已核实账号归属的会话。
 */
export async function signIn(phone, password, register = false) {
  const session = await getSession();
  if (session.user) {
    throw Object.assign(new Error('账号已变更'), { status: 403 });
  }
  if (register) {
    await request('/auth/register', { method: 'POST', session, body: { phone, password } });
  }
  await request('/auth/login', {
    method: 'POST',
    session,
    body: new URLSearchParams({ phone, password }),
  });
  const current = await getSession();
  if (current.user?.phone !== phone) {
    throw Object.assign(new Error('会话无效'), { status: 403 });
  }
  return current;
}

/**
 * @param {Session} session 当前会话。
 * @returns {Promise<{email: string}>} 个人信息中的联系邮箱，未填写时为空字符串。
 */
export const getProfile = (session) => request('/account/profile', { session });

/**
 * 更新个人信息时只提交联系邮箱，账号归属由服务端确定。
 * @param {Session} session 当前会话。
 * @param {string} email 选填的联系邮箱。
 * @returns {Promise<void>} 保存成功后完成。
 */
export const updateProfile = (session, email) =>
  request('/account/profile', { method: 'PUT', session, body: { email } });

/**
 * 修改当前登录账号的密码，保留输入中的首尾空白。
 * @param {Session} session 当前登录会话。
 * @param {{currentPassword: string, newPassword: string, confirmPassword: string}} values 改密表单。
 * @returns {Promise<void>} 密码更新完成。
 */
export const changePassword = (session, values) =>
  request('/account/password', { method: 'PUT', session, body: values });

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
    list: () => request('/resumes', { session, signal }),
    read: (id) => request(`/resumes/${id}`, { session, signal }),
    save: (document, baseRevision) =>
      request(`/resumes/${document.id}`, {
        session,
        signal,
        method: 'PUT',
        body: { document: { ...document, trash: !!document.trash }, baseRevision },
      }),
  };
}
