async function request(path, { method = 'GET', body, session, signal } = {}) {
  const headers = {}
  if (session?.user) headers['X-Jianye-Account'] = session.user.id
  if (method !== 'GET') headers['X-CSRF-TOKEN'] = session.csrfToken
  if (body && !(body instanceof URLSearchParams)) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(body)
  }
  const timeout = AbortSignal.timeout(10000)
  const response = await fetch('/api' + path, {
    method, headers, body, credentials: 'same-origin', cache: 'no-store',
    signal: signal ? AbortSignal.any([timeout, signal]) : timeout
  })
  if (!response.ok) throw Object.assign(new Error('请求失败'), { status: response.status })
  if (response.status === 204 || response.status === 201) return
  return response.json()
}

export const getSession = () => request('/auth/session')

export async function signIn(email, password, register = false) {
  const session = await getSession()
  if (session.user) throw Object.assign(new Error('账号已变更'), { status: 403 })
  if (register) {
    await request('/auth/register', { method: 'POST', session, body: { email, password } })
  }
  await request('/auth/login', { method: 'POST', session, body: new URLSearchParams({ email, password }) })
  const current = await getSession()
  if (current.user?.email !== email.toLowerCase()) throw Object.assign(new Error('会话无效'), { status: 403 })
  return current
}

export const signOut = session => request('/auth/logout', { method: 'POST', session })
export const claimLegacy = session => request('/auth/legacy', { method: 'POST', session })

export function resumeApi(session, signal) {
  return {
    list: () => request('/resumes', { session, signal }),
    read: id => request('/resumes/' + id, { session, signal }),
    save: (document, baseRevision) => request('/resumes/' + document.id, {
      session, signal, method: 'PUT', body: { document: { ...document, trash: !!document.trash }, baseRevision }
    })
  }
}
