/** @import { LibraryState, ResumeApi, ResumeListItem, ResumeSummary } from './types' */
/** @typedef {Awaited<ReturnType<ResumeApi['read']>>} RemoteResume */

const maxConcurrentReads = 4;

/**
 * 列表优先显示本地待保存或已确认更新的内容，不将远端摘要写入草稿和撤销栈。
 * @param {LibraryState} state 当前标签页的正文和版本。
 * @param {Map<string, ResumeSummary>} summaries 服务端摘要。
 * @returns {ResumeListItem[]} 可用于展示和搜索的列表。
 */
export function listItems(state, summaries) {
  const pending = new Set(state.pending);
  const items = new Map();
  for (const row of summaries.values()) {
    const { id, title, note, name, phone, email, updated, trash } = row;
    items.set(id, { id, title, note, basic: { name, phone, email }, updated, trash });
  }
  for (const doc of state.docs) {
    const row = summaries.get(doc.id);
    if (!row || pending.has(doc.id) || state.revisions[doc.id] >= row.revision) {
      items.set(doc.id, doc);
    }
  }
  return [...items.values()];
}

/**
 * 拉取版本有变化的正文。单份读取失败不丢弃其他结果，账号失效则终止整个任务。
 * @param {Pick<ResumeApi, 'list' | 'read'>} server 当前账号的简历查询接口。
 * @param {() => LibraryState} getState 请求开始前再次核对最新的待上传列表。
 * @param {() => boolean} isDisposed 页面是否已退出当前账号。
 * @param {(id: string) => boolean} needsBody 正在编辑备注或需要重试的正文。
 * @returns 成功的正文按服务端索引排序，失败的标识下次仍会参与版本比对。
 */
export async function readChanges(server, getState, isDisposed, needsBody) {
  const index = await server.list();
  /** @type {Map<string, ResumeSummary>} */
  const summaries = new Map();
  for (const row of index) {
    if ('title' in row) {
      summaries.set(row.id, row);
    }
  }
  /** @type {Map<string, RemoteResume>} */
  const loaded = new Map();
  /** @type {Map<string, number>} */
  const failed = new Map();
  const queue = index.values();

  async function readNext() {
    for (const { id, revision } of queue) {
      if (isDisposed()) {
        return;
      }
      const { pending, revisions, current, library } = getState();
      // 新接口仅刷新当前编辑的正文。连接旧服务时沿用原来的限并发读取流程。
      const row = summaries.get(id);
      const editing = !library && id === current && (!row?.trash || revisions[id] !== undefined);
      if (row && !editing && !needsBody(id)) {
        continue;
      }
      if (pending.includes(id) || revisions[id] >= revision) {
        continue;
      }
      try {
        const remote = await server.read(id);
        if (
          remote.document.id !== id ||
          !Number.isSafeInteger(remote.revision) ||
          remote.revision < revision
        ) {
          failed.set(id, revision);
          continue;
        }
        loaded.set(id, remote);
      } catch (error) {
        if (error.status === 401 || error.status === 403) {
          throw error;
        }
        failed.set(id, revision);
      }
    }
  }

  // 每个请求完成后直接领取下一份，避免某个慢请求挡住后续所有简历。
  await Promise.all(Array.from({ length: Math.min(maxConcurrentReads, index.length) }, readNext));
  const incoming = index.filter(({ id }) => loaded.has(id)).map(({ id }) => loaded.get(id));
  return { incoming, failed, summaries };
}

/**
 * 拉取与自动保存可同时进行。只允许更新无本地改动且版本较旧的简历。
 * @param {LibraryState} state 合并时的最新状态。
 * @param {RemoteResume[]} incoming 已成功读取的远端正文。
 * @returns {LibraryState} 保留未变化正文的引用，避免重新排版。
 */
export function mergeChanges(state, incoming) {
  const pending = new Set(state.pending);
  const changes = incoming.filter(({ document, revision }) => {
    return !pending.has(document.id) && revision > (state.revisions[document.id] ?? 0);
  });
  if (!changes.length) {
    return state;
  }
  const docs = new Map(state.docs.map((doc) => [doc.id, doc]));
  const revisions = { ...state.revisions };
  for (const { document, revision } of changes) {
    docs.set(document.id, document);
    revisions[document.id] = revision;
  }
  const list = [...docs.values()];
  return {
    ...state,
    docs: list,
    revisions,
  };
}
