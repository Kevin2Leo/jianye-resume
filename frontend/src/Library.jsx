import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Upload,
  Copy,
  Trash2,
  ArchiveRestore,
  Download,
  Search,
  FileText,
  StickyNote,
  ArrowLeft,
} from 'lucide-react';
import { create, uid, filterResumes } from './data.js';
import { IconButton } from './IconButton.jsx';
import { readFile } from './import.js';

/** @import { Resume, ResumeListItem, LibraryStore, ChooseResume, Notify } from './types' */

/**
 * 生成本地 JSON 备份，给浏览器留出启动下载的时间后释放地址。
 * @param {Resume} doc 待备份的简历。
 */
function backup(doc) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }),
  );
  link.download = `${doc.title}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

/**
 * @param {{
 *   docs: ResumeListItem[],
 *   loadDocument: LibraryStore['loadDocument'],
 *   setDocs: LibraryStore['updateDocs'],
 *   noteId: string,
 *   editNote: LibraryStore['editNote'],
 *   issues: Record<string, string>,
 *   choose: ChooseResume,
 *   notify: Notify
 * }} props 简历列表和操作。
 */
export function Library({ docs, loadDocument, setDocs, noteId, editNote, issues, choose, notify }) {
  const [trash, setTrash] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState('');
  const request = useRef(0);
  const input = useRef(null);
  const list = useMemo(() => filterResumes(docs, trash, query), [docs, trash, query]);

  // 离开列表或发起下一次操作后，迟到的正文只能进入缓存，不能切走当前页面。
  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );

  /**
   * 所有需要正文的操作都走同一个入口，避免把只有搜索字段的摘要保存为完整简历。
   * @param {ResumeListItem} item 被点击的列表项。
   * @param {(doc: Resume) => void} action 成功读取后执行的操作。
   */
  async function withDocument(item, action) {
    if (busy) {
      return;
    }
    const token = ++request.current;
    setLoading(item.id);
    try {
      const doc = await loadDocument(item.id);
      if (request.current !== token) {
        return;
      }
      if (!doc) {
        notify('简历读取失败，请重试');
      } else if (Boolean(doc.trash) !== trash) {
        notify('简历的回收站状态已更新，请重新选择');
      } else {
        action(doc);
      }
    } finally {
      if (request.current === token) {
        setLoading('');
      }
    }
  }

  const handleImport = async (event) => {
    const { target } = event;
    const [file] = target.files;
    target.value = '';
    if (!file || busy) {
      return;
    }
    const token = ++request.current;
    setLoading('');
    setBusy(true);
    try {
      let warning = '';
      const doc = await readFile(file, (message) => {
        warning = message;
      });
      if (request.current !== token) {
        return;
      }
      choose(doc, true);
      const success = file.name.toLowerCase().endsWith('.json')
        ? '已恢复为新简历'
        : '已导入简历，请核对联系方式、经历和日期';
      notify(warning || success);
    } catch (error) {
      if (request.current === token) {
        notify(
          /[一-龥]/.test(error.message) ? error.message : '无法解析文件，请检查格式以及是否加密',
        );
      }
    } finally {
      setBusy(false);
    }
  };
  function patch(doc, values) {
    setDocs((old) => {
      return old.map((item) => {
        if (item.id !== doc.id) {
          return item;
        }
        return { ...item, ...values, updated: Date.now() };
      });
    });
  }
  const emptyMessage = query.trim() ? '没有匹配的简历' : '回收站为空';
  return (
    <main className="library">
      <div className="library-inner">
        <div className="row">
          <h2>{trash ? '回收站' : '我的简历'}</h2>
          <button
            type="button"
            className="outline"
            onClick={() => {
              request.current++;
              setLoading('');
              setTrash(!trash);
              setQuery('');
              editNote('');
            }}
          >
            {trash ? <ArrowLeft /> : <Trash2 />}
            {trash ? '返回列表' : '回收站'}
          </button>
          {!trash && (
            <>
              <button
                type="button"
                className="outline"
                disabled={busy}
                onClick={() => input.current.click()}
              >
                <Upload />
                {busy ? '导入中' : '导入简历'}
              </button>
              <input
                type="file"
                hidden
                ref={input}
                accept=".txt,.json,.docx,.pdf"
                onChange={handleImport}
              />
              <button type="button" className="primary" onClick={() => choose(create(), true)}>
                <Plus />
                新建简历
              </button>
            </>
          )}
        </div>
        <p>
          支持 Word（DOCX）、文字版 PDF 和
          TXT，自动识别联系方式和简历经历。扫描件请先转为文字，完整排版可通过 JSON 备份恢复。
        </p>
        <label className="search">
          <Search size={18} />
          <input
            aria-label="搜索简历"
            placeholder="搜索标题、姓名、手机号、邮箱或备注"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {!list.length && (
          <div className="empty">
            {query.trim() || trash ? (
              emptyMessage
            ) : (
              <>
                <FileText className="doc-icon" size={36} />
                <p>新建一份空白简历，或从示例开始编辑。</p>
                <button
                  type="button"
                  className="outline"
                  onClick={() => choose(create(true), true)}
                >
                  使用示例简历
                </button>
              </>
            )}
          </div>
        )}
        {list.map((resume) => (
          <div className="file" key={resume.id}>
            <div className="row">
              <FileText className="doc-icon" size={24} />
              <div className="file-name">
                <button type="button" disabled={trash} onClick={() => withDocument(resume, choose)}>
                  {resume.title}
                </button>
                {loading === resume.id && <small role="status">正在读取简历…</small>}
                <small>
                  {resume.basic.name || '未填写姓名'} ·{' '}
                  {new Date(resume.updated).toLocaleDateString()} 更新{' '}
                  {resume.note && ` · ${resume.note}`}
                </small>
                {issues[resume.id] && <small className="sync-issue">{issues[resume.id]}</small>}
              </div>
              {trash ? (
                <button
                  type="button"
                  className="outline"
                  onClick={() =>
                    withDocument(resume, (doc) => {
                      patch(doc, { trash: false });
                      notify('已恢复到我的简历');
                    })
                  }
                >
                  <ArchiveRestore />
                  恢复
                </button>
              ) : (
                <>
                  <IconButton
                    icon={StickyNote}
                    label="备注"
                    onClick={() => {
                      if (noteId === resume.id) {
                        editNote('');
                      } else {
                        withDocument(resume, (doc) => editNote(doc.id));
                      }
                    }}
                  />
                  <IconButton
                    icon={Copy}
                    label="复制"
                    onClick={() =>
                      withDocument(resume, (doc) => {
                        choose(
                          {
                            ...doc,
                            id: uid(),
                            title: `${doc.title.slice(0, 95)} - 副本`,
                            updated: Date.now(),
                          },
                          true,
                        );
                      })
                    }
                  />
                  <IconButton
                    icon={Download}
                    label="下载 JSON 备份"
                    onClick={() => withDocument(resume, backup)}
                  />
                  <IconButton
                    icon={Trash2}
                    label="移入回收站"
                    onClick={() =>
                      withDocument(resume, (doc) => {
                        patch(doc, { trash: true });
                        notify('已移入回收站，可随时恢复');
                      })
                    }
                  />
                  <button
                    type="button"
                    className="outline"
                    onClick={() => withDocument(resume, choose)}
                  >
                    编辑
                  </button>
                </>
              )}
            </div>
            {noteId === resume.id && !trash && (
              <input
                autoFocus
                aria-label="添加备注"
                placeholder="添加备注，仅自己可见"
                maxLength={150}
                value={resume.note}
                onChange={(event) => patch(resume, { note: event.target.value })}
                onKeyDown={(event) => {
                  if (!event.nativeEvent.isComposing && event.key === 'Enter') {
                    editNote('');
                  }
                }}
              />
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
