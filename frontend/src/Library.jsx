import React, { useMemo, useRef, useState } from 'react';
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

/** @import { Resume, LibraryStore, ChooseResume, Notify } from './types' */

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
 *   docs: Resume[],
 *   setDocs: LibraryStore['updateDocs'],
 *   noteId: string,
 *   editNote: LibraryStore['editNote'],
 *   issues: Record<string, string>,
 *   choose: ChooseResume,
 *   notify: Notify
 * }} props 简历列表和操作。
 */
export function Library({ docs, setDocs, noteId, editNote, issues, choose, notify }) {
  const [trash, setTrash] = useState(false);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const list = useMemo(() => filterResumes(docs, trash, query), [docs, trash, query]);

  const handleImport = async (event) => {
    const { target } = event;
    const [file] = target.files;
    target.value = '';
    if (!file) {
      return;
    }
    setBusy(true);
    try {
      const doc = await readFile(file);
      choose(doc, true);
      notify(
        file.name.toLowerCase().endsWith('.json')
          ? '已恢复为新简历'
          : '已提取文字，请核对分段和联系方式',
      );
    } catch (error) {
      notify(
        /[一-龥]/.test(error.message) ? error.message : '无法解析文件，请检查格式以及是否加密',
      );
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
        <p>简历保存到当前账号。可导入 PDF、DOCX、TXT 文字，或使用 JSON 备份恢复完整排版。</p>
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
                <button type="button" disabled={trash} onClick={() => choose(resume)}>
                  {resume.title}
                </button>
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
                  onClick={() => {
                    patch(resume, { trash: false });
                    notify('已恢复到我的简历');
                  }}
                >
                  <ArchiveRestore />
                  恢复
                </button>
              ) : (
                <>
                  <IconButton
                    icon={StickyNote}
                    label="备注"
                    onClick={() => editNote(noteId === resume.id ? '' : resume.id)}
                  />
                  <IconButton
                    icon={Copy}
                    label="复制"
                    onClick={() =>
                      choose(
                        {
                          ...resume,
                          id: uid(),
                          title: `${resume.title.slice(0, 95)} - 副本`,
                          updated: Date.now(),
                        },
                        true,
                      )
                    }
                  />
                  <IconButton
                    icon={Download}
                    label="下载 JSON 备份"
                    onClick={() => backup(resume)}
                  />
                  <IconButton
                    icon={Trash2}
                    label="移入回收站"
                    onClick={() => {
                      patch(resume, { trash: true });
                      notify('已移入回收站，可随时恢复');
                    }}
                  />
                  <button type="button" className="outline" onClick={() => choose(resume)}>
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
