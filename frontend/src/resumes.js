import { uid } from './data.js';

/** @import { Resume, ResumeApi, LibraryState } from './types' */

const saveDelayMs = 550;
const retryDelayMs = 30000;
const draftKey = (accountId) => `jianye.drafts.v3.${accountId}`;

/**
 * 服务端确认注销后仅清除对应账号在本标签页中的草稿。
 * @param {string} accountId 已注销的账号标识。
 */
export function clearAccountDrafts(accountId) {
  try {
    sessionStorage.removeItem(draftKey(accountId));
  } catch {
    // 浏览器禁用存储时，仍需正常返回登录页。
  }
}

/**
 * 恢复当前标签页的未同步草稿。旧版匿名快照及其他账号的数据都不参与恢复。
 * @param {string | null} raw 本地快照原文。
 * @param {string} accountId 当前账号标识。
 * @returns {LibraryState} 与当前账号匹配的草稿和版本信息。
 */
function restoreDrafts(raw, accountId) {
  const empty = { docs: [], revisions: {}, pending: [] };
  const local = JSON.parse(raw || 'null');
  if (local?.accountId !== accountId) {
    return empty;
  }
  if (
    !Array.isArray(local.docs) ||
    !Array.isArray(local.pending) ||
    !local.revisions ||
    local.pending.some((id) => !local.docs.some((doc) => doc?.id === id))
  ) {
    throw new Error('本地草稿结构不完整');
  }
  return local;
}

/**
 * 每次登录创建独立的同步队列。只将未保存的内容留在当前标签页，其余简历从服务端加载。
 * @param {Pick<Storage, 'getItem' | 'setItem'>} storage 当前标签页的草稿存储。
 * @param {ResumeApi} server 已绑定会话的简历接口。
 * @param {string} accountId 当前账号标识。
 * @param {() => void} [onUnauthorized] 会话失效时返回登录页。
 * @returns 当前账号的状态订阅、编辑与同步方法。
 */
export function createLibrary(storage, server, accountId, onUnauthorized) {
  if (!accountId) {
    throw new Error('需要登录');
  }
  const storageKey = draftKey(accountId);

  /** @type {LibraryState} */
  let state = { docs: [], revisions: {}, pending: [] };
  let writable = true;
  try {
    state = restoreDrafts(storage.getItem(storageKey), accountId);
  } catch {
    // 保留无法解析的原始快照，避免下次写入覆盖仍有机会找回的草稿。
    writable = false;
  }

  let disposed = false;
  let connected = false;
  let timer;
  // 备注输入框只在本次浏览列表时保持打开，不随草稿恢复。
  let noteId = '';

  /** @type {Promise<void> | null} */
  let running = null;
  const listeners = new Set();
  let snapshot = { ...state, noteId, status: '正在连接', localSaved: writable };

  function saveDrafts() {
    if (!writable) {
      return false;
    }
    const pending = new Set(state.pending);
    const docs = state.docs.filter((doc) => pending.has(doc.id));
    const revisions = Object.fromEntries(docs.map((doc) => [doc.id, state.revisions[doc.id] ?? 0]));
    try {
      storage.setItem(storageKey, JSON.stringify({ ...state, accountId, docs, revisions }));
      return true;
    } catch {
      // 存储空间不足时继续尝试在线同步，并提醒用户另存备份。
      return false;
    }
  }

  function publish(status) {
    if (disposed) {
      return;
    }
    snapshot = { ...state, noteId, status, localSaved: saveDrafts() };
    listeners.forEach((listener) => listener());
  }

  /**
   * 编辑时只替换被修改的简历，依靠对象引用区分新旧快照。
   * @param {(previous: Resume[]) => Resume[]} transform 不修改原数组的编辑操作。
   */
  function updateDocs(transform) {
    if (disposed) {
      return;
    }
    const previous = new Set(state.docs);
    const docs = transform(state.docs);
    const dirty = docs.filter((doc) => !previous.has(doc)).map((doc) => doc.id);
    if (!dirty.length) {
      return;
    }
    state = { ...state, docs, pending: [...new Set([...state.pending, ...dirty])] };
    publish('正在保存');
    clearTimeout(timer);
    timer = setTimeout(sync, saveDelayMs);
  }

  /** 加载变更的正文。请求期间仍可能发生编辑，合并时必须再次核对待保存列表。 */
  async function refresh() {
    const index = await server.list();
    const incoming = [];
    for (const { id, revision } of index) {
      if (disposed) {
        return;
      }
      if (state.revisions[id] !== revision && !state.pending.includes(id)) {
        incoming.push(await server.read(id));
      }
    }
    if (disposed) {
      return;
    }
    const docs = new Map(state.docs.map((doc) => [doc.id, doc]));
    const revisions = { ...state.revisions };
    const pending = new Set(state.pending);
    for (const { document, revision } of incoming) {
      if (pending.has(document.id)) {
        continue;
      }
      docs.set(document.id, document);
      revisions[document.id] = revision;
    }
    const list = [...docs.values()];
    state = {
      ...state,
      docs: list,
      revisions,
      current: state.current ?? list.find((doc) => !doc.trash)?.id,
    };
    connected = true;
  }

  /**
   * 冲突时保留服务器原件，另存最新的本地编辑。读取远端期间产生的修改也要保留。
   * @param {string} id 发生冲突的简历标识。
   */
  async function resolveConflict(id) {
    const remote = await server.read(id);
    if (disposed) {
      return;
    }
    const latest = state.docs.find((doc) => doc.id === id);
    const copy = {
      ...latest,
      id: uid(),
      title: `${latest.title.slice(0, 90)}（冲突副本）`,
      trash: false,
    };
    // 取回原件后再判断用户正在编辑哪一份，避免切走后被后台冲突拉回。
    if (noteId === id) {
      noteId = copy.id;
    }
    state = {
      ...state,
      conflict: true,
      current: state.current === id ? copy.id : state.current,
      docs: [copy, ...state.docs.map((doc) => (doc.id === id ? remote.document : doc))],
      pending: [...state.pending.filter((key) => key !== id), copy.id],
      revisions: { ...state.revisions, [id]: remote.revision },
    };
  }

  /** 逐份提交草稿。被拒绝的简历留待用户修改，其余简历继续保存。 */
  async function savePending() {
    const rejected = new Set();
    while (!disposed) {
      const id = state.pending.find((key) => !rejected.has(key));
      if (!id) {
        break;
      }
      const doc = state.docs.find((item) => item.id === id);
      try {
        const { revision } = await server.save(doc, state.revisions[id] ?? 0);
        if (disposed) {
          return;
        }

        // 请求发出后若又发生编辑，只更新版本号，保留较新的草稿继续入队。
        const pending = state.docs.includes(doc)
          ? state.pending.filter((key) => key !== id)
          : state.pending;
        state = { ...state, pending, revisions: { ...state.revisions, [id]: revision } };
      } catch (error) {
        if (disposed) {
          return;
        }
        if ([400, 413].includes(error.status)) {
          rejected.add(id);
          continue;
        }
        if (error.status !== 409) {
          throw error;
        }
        await resolveConflict(id);
      }
      publish('正在同步');
    }
    publish(rejected.size ? '内容异常，未同步' : '已同步');
  }

  function dispose() {
    disposed = true;
    clearTimeout(timer);
    listeners.clear();
  }

  function scheduleRetry() {
    connected = false;
    publish('离线，点击重试');
    clearTimeout(timer);
    timer = setTimeout(sync, retryDelayMs);
  }

  async function synchronize() {
    publish('正在同步');
    try {
      if (!connected) {
        await refresh();
      }
      if (!disposed) {
        await savePending();
      }
    } catch (error) {
      if (disposed) {
        return;
      }
      if (error.status === 401 || error.status === 403) {
        dispose();
        onUnauthorized?.();
        return;
      }
      scheduleRetry();
    }
  }

  /** 手动重试、自动保存和网络恢复复用同一个同步任务，避免重复提交同一版本。 */
  function sync() {
    clearTimeout(timer);
    if (disposed) {
      return Promise.resolve();
    }
    running ??= synchronize().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => snapshot,
    updateDocs,
    remember(current, library) {
      noteId = '';
      state = { ...state, current, library };
      publish(snapshot.status);
    },
    editNote(id) {
      noteId = id;
      publish(snapshot.status);
    },
    acknowledge() {
      state = { ...state, conflict: false };
      publish(snapshot.status);
    },
    sync,
    dispose,
  };
}
