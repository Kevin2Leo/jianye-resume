import { useLayoutEffect, useState } from 'react';

/** @import { Resume, ResumePatch, LibraryStore, EditResume } from './types' */
/** @typedef {{id: string, before: ResumePatch, after: ResumePatch}} Edit */
const historyLimit = 60;

/**
 * 只记录本次编辑涉及的字段，撤销时保留列表中后来修改的备注等信息。
 * @param {Resume} doc 编辑前的简历。
 * @param {ResumePatch} patch 本次修改。
 * @returns {Edit} 同一操作在撤销和重做时使用的字段值。
 */
export function createEdit(doc, patch) {
  const before = Object.fromEntries(Object.keys(patch).map((key) => [key, doc[key]]));
  return { id: doc.id, before, after: patch };
}

/**
 * @param {Resume} doc 同步队列中的最新简历。
 * @param {Edit} edit 仅属于目标简历的编辑记录。
 * @param {boolean} back 是否撤销本次操作。
 * @returns {Resume} 未命中的简历保留引用，避免触发额外同步。
 */
export function applyEdit(doc, edit, back = false) {
  if (doc.id !== edit.id) {
    return doc;
  }
  return { ...doc, ...(back ? edit.before : edit.after), updated: Date.now() };
}

/**
 * @param {Resume | undefined} doc 当前打开的简历，列表页可能没有选中项。
 * @param {LibraryStore['updateDocs']} setDocs 将改动交给同步队列。
 * @param {number} historyVersion 其他设备替换当前正文时递增，本地保存不影响历史。
 * @returns 编辑方法及撤销、重做按钮的可用状态。
 */
export function useEditHistory(doc, setDocs, historyVersion) {
  const [undo, setUndo] = useState(/** @type {Edit[]} */ ([]));
  const [redo, setRedo] = useState(/** @type {Edit[]} */ ([]));

  // 切换到副本时隔离原件的历史，其他简历的后台冲突不影响当前编辑。
  useLayoutEffect(() => {
    setUndo([]);
    setRedo([]);
  }, [doc?.id, historyVersion]);

  function apply(edit, back = false) {
    setDocs((docs) => docs.map((item) => applyEdit(item, edit, back)));
  }

  /** @type {EditResume} */
  const change = (patch) => {
    if (!doc) {
      return;
    }
    const edit = createEdit(doc, patch);
    setUndo((previous) => [...previous, edit].slice(-historyLimit));
    setRedo([]);
    apply(edit);
  };
  function step(back) {
    const edit = (back ? undo : redo).at(-1);
    if (!edit || edit.id !== doc?.id) {
      return;
    }
    if (back) {
      setUndo(undo.slice(0, -1));
      setRedo([...redo, edit]);
    } else {
      setRedo(redo.slice(0, -1));
      setUndo([...undo, edit]);
    }
    apply(edit, back);
  }
  return { canUndo: undo.length > 0, canRedo: redo.length > 0, change, step };
}
