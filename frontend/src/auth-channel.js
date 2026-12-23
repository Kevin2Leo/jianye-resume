// 只广播会话已变更的信号，账号及简历数据由各标签页自行从服务端获取。
export const authChannel =
  typeof window !== 'undefined' && typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('jianye:auth')
    : null;
