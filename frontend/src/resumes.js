import { uid } from './data.js';
import { listItems, mergeChanges, readChanges } from './resume-refresh.js';
import { exceedsDocumentLimit } from './resume-payload.js';

/** @import { Resume, ResumeApi, LibraryState, ResumeSummary } from './types' */

const saveDelayMs = 550;
const retryDelayMs = 30000;
const draftKey = (accountId) => `jianye.drafts.v3.${accountId}`;

const invalidContent = '内容格式异常，请修改后再保存';
const tooLarge = '内容超过 2 MB，请精简文字或压缩照片';
const uploadFailed = '保存失败，稍后自动重试';
const readFailed = '正文读取失败，请重试';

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
  // 摘要的远端版本不能替代已加载正文的基准版本，否则旧正文可能覆盖更新。
  /** @type {Map<string, ResumeSummary>} */
  let summaries = new Map();
  /** @type {Map<string, ReturnType<ResumeApi['read']>>} */
  const reads = new Map();
  const saveTimers = new Map();
  /** @type {Map<string, Promise<void>>} */
  const uploads = new Map();
  /** @type {Map<string, string>} */
  const saveErrors = new Map();
  let readErrors = new Set();
  let indexFailed = false;
  let refreshTimer;
  let syncCount = 0;
  let historyVersion = 0;
  // 备注输入框只在本次浏览列表时保持打开，不随草稿恢复。
  let noteId = '';

  /** @type {Promise<void> | null} */
  let refreshing = null;
  const listeners = new Set();
  let snapshot = createSnapshot('正在连接', writable);
  let persisted;

  /** 固定本次视图对应的正文和摘要，只有列表真正读取时才合并，避免输入每个字都遍历全部简历。 */
  function createSnapshot(status, localSaved) {
    const data = state;
    const rows = summaries;
    const issues = Object.fromEntries(saveErrors);
    for (const id of readErrors) {
      issues[id] = readFailed;
    }
    /** @type {ReturnType<typeof listItems> | undefined} */
    let items;
    return {
      ...data,
      noteId,
      historyVersion,
      issues,
      status,
      localSaved,
      get items() {
        items ??= listItems(data, rows);
        return items;
      },
    };
  }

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

  /** 一份简历成功时不能掩盖其他简历尚未处理的失败。 */
  function syncStatus() {
    if (syncCount) {
      return '正在同步';
    }
    if (state.pending.some((id) => !saveErrors.has(id))) {
      return '正在保存';
    }
    if (indexFailed) {
      return '离线，点击重试';
    }
    if (readErrors.size) {
      return '部分加载失败，点击重试';
    }
    if ([...saveErrors.values()].includes(uploadFailed)) {
      return '保存失败，点击重试';
    }
    return saveErrors.size ? '内容异常，未同步' : '已同步';
  }

  function publish(status = syncStatus()) {
    if (disposed) {
      return;
    }
    const localSaved = persisted === state || saveDrafts();
    persisted = localSaved ? state : undefined;
    snapshot = createSnapshot(status, localSaved);
    listeners.forEach((listener) => listener());
  }

  function scheduleUpload(id, delay) {
    clearTimeout(saveTimers.get(id));
    saveTimers.set(
      id,
      setTimeout(() => upload(id), delay),
    );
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
    for (const id of dirty) {
      saveErrors.delete(id);
      readErrors.delete(id);
      scheduleUpload(id, saveDelayMs);
    }
    publish();
  }

  /** 账号失效时只通知一次，取消本账号的全部计时器。 */
  function shouldStop(error) {
    if (!disposed && (error.status === 401 || error.status === 403)) {
      dispose();
      onUnauthorized?.();
    }
    return disposed;
  }

  /** 详情按钮连点或前台刷新与打开操作碰在一起时，共用同一份读取请求。 */
  function readOnce(id) {
    if (!reads.has(id)) {
      const task = server.read(id).finally(() => reads.delete(id));
      reads.set(id, task);
    }
    return reads.get(id);
  }

  function mergeBodies(incoming) {
    const previous = state;
    state = mergeChanges(state, incoming);
    const { current } = previous;
    if (current && previous.revisions[current] !== state.revisions[current]) {
      // 远端替换正文时，旧撤销栈即使简历标识相同也不能再使用。
      historyVersion++;
    }
  }

  /**
   * 编辑、复制、下载和修改列表字段前必须取得完整正文。读取期间的本地草稿优先。
   * @param {string} id 简历标识。
   * @returns {Promise<Resume | undefined>} 读取失败或账号已切换时不执行后续操作。
   */
  async function loadDocument(id) {
    if (disposed) {
      return;
    }
    const cached = state.docs.find((doc) => doc.id === id);
    const revision = summaries.get(id)?.revision ?? 0;
    if (cached && (state.pending.includes(id) || state.revisions[id] >= revision)) {
      return cached;
    }
    try {
      const remote = await readOnce(id);
      if (disposed) {
        return;
      }
      if (
        remote.document.id !== id ||
        !Number.isSafeInteger(remote.revision) ||
        remote.revision < (summaries.get(id)?.revision ?? revision)
      ) {
        throw new Error('未取得当前版本的简历');
      }
      mergeBodies([remote]);
      readErrors.delete(id);
      publish();
      return state.docs.find((doc) => doc.id === id);
    } catch (error) {
      if (!shouldStop(error)) {
        readErrors.add(id);
        publish();
      }
    }
  }

  async function pullChanges() {
    try {
      const {
        incoming,
        failed,
        summaries: nextSummaries,
      } = await readChanges(
        { list: () => server.list(), read: readOnce },
        () => state,
        () => disposed,
        (id) => noteId === id || readErrors.has(id),
      );
      if (disposed) {
        return;
      }
      const hadFailures = indexFailed || readErrors.size > 0;
      const previous = state;
      const listChanged =
        summaries.size !== nextSummaries.size ||
        [...nextSummaries].some(([id, row]) => summaries.get(id)?.revision !== row.revision);
      summaries = nextSummaries;
      mergeBodies(incoming);
      if (!summaries.size && !state.current && incoming.length) {
        state = { ...state, current: state.docs.find((doc) => !doc.trash)?.id };
      }
      indexFailed = false;
      readErrors = new Set();
      for (const [id, revision] of failed) {
        if (!state.pending.includes(id) && revision > (state.revisions[id] ?? 0)) {
          readErrors.add(id);
        }
      }
      if (listChanged || previous !== state || hadFailures || readErrors.size) {
        publish();
      }
    } catch (error) {
      if (shouldStop(error)) {
        return;
      }
      indexFailed = true;
      publish();
    }
    if (!disposed && (indexFailed || readErrors.size)) {
      refreshTimer = setTimeout(refresh, retryDelayMs);
    }
  }

  /** 聚合同时到达的前台刷新请求，后台检查不打断草稿上传的防抖计时。 */
  function refresh() {
    if (disposed) {
      return Promise.resolve();
    }
    if (!refreshing) {
      clearTimeout(refreshTimer);
      refreshing = pullChanges().finally(() => {
        refreshing = null;
      });
    }
    return refreshing;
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
    if (remote.document.id !== id || remote.revision <= (state.revisions[id] ?? 0)) {
      throw new Error('未读取到冲突简历的最新版本');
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
    return copy.id;
  }

  /** 请求期间若又发生编辑，只推进基准版本，继续保存较新的草稿。 */
  async function submit(doc) {
    const { id } = doc;
    try {
      const { revision } = await server.save(doc, state.revisions[id] ?? 0);
      if (disposed) {
        return;
      }
      const pending = state.docs.includes(doc)
        ? state.pending.filter((key) => key !== id)
        : state.pending;
      state = { ...state, pending, revisions: { ...state.revisions, [id]: revision } };
    } catch (error) {
      if (!disposed && error.status === 409) {
        return resolveConflict(id);
      }
      throw error;
    }
  }

  /** 网络故障只重试当前草稿，格式或容量异常则等用户修改后再发。 */
  async function saveDocument(id) {
    while (!disposed && state.pending.includes(id)) {
      const doc = state.docs.find((item) => item.id === id);
      clearTimeout(saveTimers.get(id));
      saveTimers.delete(id);
      saveErrors.delete(id);
      try {
        if (exceedsDocumentLimit(doc)) {
          saveErrors.set(id, tooLarge);
          return;
        }
        const copyId = await submit(doc);
        if (copyId) {
          return copyId;
        }
      } catch (error) {
        if (shouldStop(error)) {
          return;
        }
        if ([400, 413].includes(error.status)) {
          if (!state.docs.includes(doc)) {
            continue;
          }
          saveErrors.set(id, error.status === 413 ? tooLarge : invalidContent);
          return;
        }
        saveErrors.set(id, uploadFailed);
        scheduleUpload(id, retryDelayMs);
        return;
      }
      if (state.pending.includes(id)) {
        publish();
      }
    }
  }

  /** 同一份简历同时只允许一个写请求，其他简历不需要等待它重试。 */
  function upload(id) {
    if (
      disposed ||
      !state.pending.includes(id) ||
      (saveErrors.has(id) && saveErrors.get(id) !== uploadFailed)
    ) {
      return Promise.resolve();
    }
    if (!uploads.has(id)) {
      const task = saveDocument(id).then((copyId) => {
        uploads.delete(id);
        publish();
        // 副本也可能遇到慢请求，先释放原件的上传任务，允许用户重新打开原件编辑。
        if (copyId) {
          return upload(copyId);
        }
      });
      uploads.set(id, task);
    }
    return uploads.get(id);
  }

  /** 手动保存和离开工作区时立即提交未完成的草稿。 */
  async function flush() {
    await Promise.all(state.pending.map(upload));
  }

  /** 网络恢复或用户主动同步时，同时拉取版本和提交本地草稿。 */
  async function sync() {
    if (disposed) {
      return;
    }
    syncCount++;
    publish();
    try {
      await Promise.all([refresh(), flush()]);
    } finally {
      syncCount--;
      publish();
    }
  }

  function dispose() {
    disposed = true;
    clearTimeout(refreshTimer);
    saveTimers.forEach((timer) => clearTimeout(timer));
    saveTimers.clear();
    listeners.clear();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => snapshot,
    loadDocument,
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
    refresh,
    flush,
    dispose,
  };
}
