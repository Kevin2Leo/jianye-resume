import React, { useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton.jsx';

/**
 * 通过原生模态框限制键盘焦点范围。关闭、点击遮罩和按 Escape 都走取消流程。
 * @param {{title: string, children: React.ReactNode, onDismiss: () => void,
 *   busy?: boolean}} props 对话框内容和取消回调，提交期间可暂时禁止关闭。
 */
export function Dialog({ title, children, onDismiss, busy = false }) {
  const dialogRef = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const handleBackdropClick = (event) => {
    const { currentTarget, target, clientX, clientY } = event;
    if (busy || currentTarget !== target) {
      return;
    }
    const { left, top, right, bottom } = currentTarget.getBoundingClientRect();
    if (clientX < left || clientX > right || clientY < top || clientY > bottom) {
      onDismiss();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        // 按 Escape 只关闭最上层确认框，保留下层正在编辑的个人资料。
        event.stopPropagation();
        if (!busy) {
          onDismiss();
        }
      }}
      onClick={handleBackdropClick}
    >
      <div className="row">
        <h2 id={titleId}>{title}</h2>
        <IconButton icon={X} label="关闭" disabled={busy} onClick={onDismiss} />
      </div>
      {children}
    </dialog>
  );
}
