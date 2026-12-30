import { useLayoutEffect, useState } from 'react';

/** @import { Resume, LibraryStore, EditResume } from './types' */
const historyLimit = 60;

/**
 * @param {Resume | undefined} doc 当前打开的简历，列表页可能没有选中项。
 * @param {LibraryStore['updateDocs']} setDocs 将新的快照交给同步队列。
 * @returns 编辑方法及撤销、重做按钮的可用状态。
 */
export function useEditHistory(doc, setDocs) {
  const [undo, setUndo] = useState(/** @type {Resume[]} */ ([]));
  const [redo, setRedo] = useState(/** @type {Resume[]} */ ([]));

  // 切换到副本时隔离原件的历史，其他简历的后台冲突不影响当前编辑。
  useLayoutEffect(() => {
    setUndo([]);
    setRedo([]);
  }, [doc?.id]);

  function replace(next) {
    const updated = { ...next, updated: Date.now() };
    setDocs((docs) => docs.map((item) => (item.id === doc.id ? updated : item)));
  }

  /** @type {EditResume} */
  const change = (patch) => {
    if (!doc) {
      return;
    }
    setUndo((previous) => [...previous, doc].slice(-historyLimit));
    setRedo([]);
    replace({ ...doc, ...patch });
  };
  function step(back) {
    const previous = (back ? undo : redo).at(-1);
    if (!doc || !previous) {
      return;
    }
    if (back) {
      setUndo(undo.slice(0, -1));
      setRedo([...redo, doc]);
    } else {
      setRedo(redo.slice(0, -1));
      setUndo([...undo, doc]);
    }
    replace(previous);
  }
  return { canUndo: undo.length > 0, canRedo: redo.length > 0, change, step };
}
