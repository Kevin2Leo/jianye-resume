import React, { useCallback, useState, useRef, useEffect, useSyncExternalStore } from 'react';
import {
  FolderOpen,
  ChevronRight,
  PenLine,
  CloudCheck,
  Undo2,
  Redo2,
  Eye,
  Download,
  FilePenLine,
  LayoutTemplate,
  Palette,
  CircleHelp,
  ArrowLeft,
  HardDrive,
} from 'lucide-react';
import { Content } from './Editor.jsx';
import { Templates, Styles } from './Appearance.jsx';
import { Library } from './Library.jsx';
import { ResumeCanvas } from './ResumeCanvas.jsx';
import { AccountMenu } from './AccountMenu.jsx';
import { Dialog } from './Dialog.jsx';
import { IconButton } from './IconButton.jsx';
import { useEditHistory } from './use-edit-history.js';

/** @import { WorkspaceProps, Notify, ChooseResume, SelectSection } from './types' */

const panels = [
  { label: '内容', icon: FilePenLine },
  { label: '模板', icon: LayoutTemplate },
  { label: '样式', icon: Palette },
];

/**
 * 工作区只维护当前视图。简历和同步状态统一从本次登录对应的存储实例读取。
 * @param {WorkspaceProps} props 会话、简历存储和退出回调。
 */
export function App({ store, session, endSession }) {
  const workspace = useSyncExternalStore(store.subscribe, store.snapshot);
  const {
    docs,
    current,
    library: showLibrary,
    noteId,
    historyVersion,
    issues,
    status,
    localSaved,
    conflict,
  } = workspace;
  const setDocs = store.updateDocs;
  const doc = docs.find((item) => item.id === current && !item.trash);
  const library = !doc || Boolean(showLibrary);
  const canReturn = library && workspace.items.some((item) => item.id === current && !item.trash);
  const setLibrary = (visible) => store.remember(current, visible);
  const [mode, setMode] = useState('内容');
  const [open, setOpen] = useState('basic');
  const [preview, setPreview] = useState(false);
  const [rename, setRename] = useState(false);
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState('');

  const timer = useRef(/** @type {number | undefined} */ (undefined));
  const { canUndo, canRedo, change, step } = useEditHistory(doc, setDocs, historyVersion);

  /** @type {Notify} */
  const notify = (text) => {
    setToast(text);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 3500);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  /** @type {ChooseResume} */
  const choose = (next, add = false) => {
    if (add) {
      setDocs((old) => [next, ...old]);
    }
    store.remember(next.id, false);
    setMode('内容');
    setOpen('basic');
    setPreview(false);
  };

  // 输入框和中文输入法有自己的撤销栈。仅在焦点位于输入框之外时处理简历快捷键。
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.isComposing || document.querySelector('dialog[open]')) {
        return;
      }
      if (event.key === 'Escape') {
        setPreview(false);
      }
      if (
        !doc ||
        library ||
        (!event.ctrlKey && !event.metaKey) ||
        ['INPUT', 'TEXTAREA'].includes(event.target.tagName)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        step(key === 'z' && !event.shiftKey);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [doc, library, step]);

  /** @type {SelectSection} */
  const select = useCallback((id) => {
    setMode('内容');
    setOpen(id);

    // 从模板或样式面板跳回内容面板时，等表单挂载再定位。
    if (id) {
      requestAnimationFrame(() => {
        document
          .getElementById(`edit-${id}`)
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }
  }, []);
  const handlePrint = () => {
    const { title } = document;
    try {
      document.title = doc.title;
      window.print();
    } finally {
      document.title = title;
    }
  };
  const update = (patch) => change({ style: { ...doc.style, ...patch } });
  const issue = !library && issues[current];
  const syncStatus = (
    <div className={status === '已同步' ? 'sync-status synced' : 'sync-status'} role="status">
      <button
        type="button"
        title={issue || '保存本地修改并检查其他设备的更新'}
        disabled={status === '正在同步' || status === '正在保存'}
        onClick={store.sync}
      >
        {status === '已同步' ? <CloudCheck size={15} /> : <HardDrive size={15} />}
        {issue || status}
      </button>
    </div>
  );
  return (
    <>
      <header className="top">
        <button type="button" className="logo" onClick={() => setLibrary(true)}>
          <img src="/logo.svg" alt="" />
          简页
        </button>
        <span className="divider" />
        <button type="button" className="library-link" onClick={() => setLibrary(true)}>
          <FolderOpen size={17} />
          我的简历
        </button>
        {!library && doc && (
          <>
            <ChevronRight size={15} className="crumb" />
            {rename ? (
              <input
                className="rename"
                aria-label="简历标题"
                autoFocus
                maxLength={100}
                defaultValue={doc.title}
                onFocus={(event) => event.target.select()}
                onBlur={(event) => {
                  setRename(false);
                  const title = event.target.value.trim();
                  if (title && title !== doc.title) {
                    change({ title });
                  }
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) {
                    return;
                  }
                  if (event.key === 'Enter') {
                    event.currentTarget.blur();
                  }
                  if (event.key === 'Escape') {
                    setRename(false);
                  }
                }}
              />
            ) : (
              <button type="button" className="doc-title" onClick={() => setRename(true)}>
                <strong>{doc.title}</strong>
                <PenLine size={15} />
              </button>
            )}
            <span className="space" />
            {syncStatus}
            <div className="history">
              <IconButton
                label="撤销"
                icon={Undo2}
                size={18}
                disabled={!canUndo}
                onClick={() => step(true)}
              />
              <IconButton
                label="重做"
                icon={Redo2}
                size={18}
                disabled={!canRedo}
                onClick={() => step(false)}
              />
            </div>
            <span className="divider" />
            <button type="button" className="outline" onClick={() => setPreview(!preview)}>
              {preview ? (
                <>
                  <ArrowLeft />
                  返回编辑
                </>
              ) : (
                <>
                  <Eye />
                  预览
                </>
              )}
            </button>
            <button
              type="button"
              className="primary"
              onClick={handlePrint}
              title="打开打印窗口，选择另存为 PDF"
            >
              <Download />
              导出 PDF
            </button>
          </>
        )}
        {library && (
          <>
            <span className="space" />
            {syncStatus}
          </>
        )}
        {canReturn && (
          <button
            type="button"
            className="outline"
            onClick={async () => {
              const loaded = await store.loadDocument(current);
              if (!loaded || loaded.trash) {
                notify('简历暂时无法打开，请刷新列表后重试');
              } else if (store.snapshot().current === current) {
                setLibrary(false);
              }
            }}
          >
            返回编辑
          </button>
        )}
        <AccountMenu session={session} store={store} endSession={endSession} notify={notify} />
      </header>
      {!localSaved && (
        <div className="warning">浏览器无法保存离线副本，请检查存储空间并下载 JSON 备份。</div>
      )}
      {conflict && (
        <div className="toast">
          其他窗口已修改简历，本次编辑已保留为冲突副本。
          <button
            type="button"
            onClick={() => {
              store.acknowledge();
              setLibrary(true);
            }}
          >
            查看简历
          </button>
        </div>
      )}
      {library ? (
        <Library
          docs={workspace.items}
          loadDocument={store.loadDocument}
          setDocs={setDocs}
          noteId={noteId}
          editNote={store.editNote}
          issues={issues}
          choose={choose}
          notify={notify}
        />
      ) : (
        <main className={preview ? 'workspace preview' : 'workspace'}>
          {!preview && (
            <>
              <nav>
                {panels.map(({ label, icon: Icon }) => (
                  <button
                    type="button"
                    className={mode === label ? 'selected' : ''}
                    key={label}
                    onClick={() => setMode(label)}
                  >
                    <Icon size={22} />
                    {label}
                  </button>
                ))}
                <button type="button" className="help" onClick={() => setHelp(true)}>
                  <CircleHelp size={20} />
                  帮助
                </button>
              </nav>
              <aside key={mode}>
                {mode === '内容' && (
                  <Content doc={doc} change={change} open={open} select={select} notify={notify} />
                )}
                {mode === '模板' && <Templates style={doc.style} update={update} />}
                {mode === '样式' && <Styles style={doc.style} update={update} />}
              </aside>
            </>
          )}

          <ResumeCanvas
            key={preview ? 'preview' : 'edit'}
            doc={doc}
            preview={preview}
            onEdit={select}
          />
        </main>
      )}
      {help && (
        <Dialog title="使用帮助" onDismiss={() => setHelp(false)}>
          <h3>编辑与排版</h3>
          <p>
            从「我的简历」新建空白简历，或直接改写示例。点击预览中的段落可定位表单。拖动六点手柄调整模块顺序，点击眼睛隐藏模块。空模块自动略过。
          </p>
          <h3>导出 PDF</h3>
          <p>
            点击「导出 PDF」，在打印窗口选择「另存为 PDF」，纸张选 A4，缩放选
            100%，关闭页眉页脚。若颜色缺失，请开启背景图形。
          </p>
          <h3>
            <HardDrive size={16} /> 保存与备份
          </h3>
          <p>
            简历自动保存到当前账号。切回页面会检查其他设备的更新，点击同步状态也可以手动检查。
            未同步的修改仅暂存在此标签页，请在关闭前确认已同步。可在「我的简历」中下载 JSON 备份。
          </p>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
