// 注销时附带账号标识以清理各标签页的草稿，不广播手机号、验证码或简历内容。
export const authChannel =
  typeof window !== 'undefined' && typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('jianye:auth')
    : null;
