import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BriefcaseBusiness, Phone, Mail, MapPin, Globe } from 'lucide-react';
import { BASIC_FIELDS, FONTS } from './data.js';
import { SECTION_ICONS } from './section-icons.js';
import { PAGE_WIDTH, PAGE_HEIGHT, PAGE_MARGIN } from './pagination.js';
import { layoutRows, sameContent } from './preview-layout.js';

/** @import { Resume, SelectSection } from './types' */
/** @import { PageFragment } from './pagination.js' */
/** @import { BlockContent, PaperRow, Layout } from './preview-layout.js' */
const contacts = {
  phone: Phone,
  email: Mail,
  city: MapPin,
  experience: BriefcaseBusiness,
  website: Globe,
};
const wavePaths = Array.from(
  { length: 30 },
  (_, i) =>
    `M ${220 + i * 10} 245 C ${510 + i * 5} ${110 - i * 6} ${550 + i * 4} ${290 - i * 12} 820 ${-60 + i * 6}`,
);

/**
 * 基本信息按表单字段顺序输出，名称与求职意向单独排版。
 * @param {{basic: Resume['basic']}} props 简历顶部的基本信息。
 */
function Header({ basic }) {
  return (
    <div className="banner">
      <svg className="waves" viewBox="0 0 794 200" preserveAspectRatio="none" aria-hidden="true">
        {wavePaths.map((path) => (
          <path key={path} d={path} />
        ))}
      </svg>
      <div className="identity">
        {basic.name && <h1>{basic.name}</h1>}
        {basic.role && <div className="position">求职意向：{basic.role}</div>}
        <div className="contacts">
          {Object.entries(BASIC_FIELDS).map(([key, label]) => {
            if (!basic[key] || key === 'name' || key === 'role') {
              return null;
            }
            const Icon = contacts[key];
            return (
              <span key={key}>
                {Icon ? <Icon size={16} /> : `${label}：`}
                {basic[key]}
                {key === 'experience' && !basic[key].includes('经验') ? '工作经验' : ''}
              </span>
            );
          })}
        </div>
      </div>
      {basic.photo && <img src={basic.photo} alt="简历证件照" />}
    </div>
  );
}

/**
 * 只提取影响当前块显示的字段，避免编辑正文时连同经历标题一起重测。
 * @param {Resume['sections']} sections 按用户设置排序的简历模块。
 * @returns {PaperRow[]} 可见标题、经历和正文。
 */
function sectionRows(sections) {
  /** @type {PaperRow[]} */
  const rows = [];
  for (const section of sections) {
    if (section.hidden) {
      continue;
    }
    const items = section.items.filter(
      (item) => item.title || item.role || item.period || item.text.trim(),
    );
    if (!items.length) {
      continue;
    }
    const { id, type, name } = section;
    const bullet = ['work', 'intern', 'project', 'skills', 'campus'].includes(type);
    rows.push({ id, key: `section:${id}`, keep: true, content: { type, name } });
    items.forEach((item, index) => {
      const { title, role, period } = item;
      if (title || role || period) {
        rows.push({
          id,
          key: `job:${item.id}`,
          keep: Boolean(item.text.trim()),
          content: { title, role, period, next: index > 0 },
        });
      }
      item.text
        .split('\n')
        .filter((line) => line.trim())
        .forEach((line, lineNumber) => {
          rows.push({
            id,
            key: `text:${item.id}:${lineNumber}`,
            paragraph: true,
            group: item.id,
            content: { bullet, text: bullet ? line.replace(/^[•·-]\s*/, '') : line },
          });
        });
    });
  }
  return rows;
}

/**
 * 测量、预览和打印共用同一份内容结构，换行位置只由 A4 版式决定。
 * @param {BlockContent} content 当前块的显示字段。
 * @returns {React.ReactNode} 未裁剪的完整内容。
 */
function renderContent(content) {
  if ('basic' in content) {
    return <Header basic={content.basic} />;
  }
  if ('type' in content) {
    const Icon = SECTION_ICONS[content.type];
    return (
      <div className="section-title">
        <i>
          <Icon size={19} />
        </i>
        {content.name || '未命名模块'}
      </div>
    );
  }
  if ('title' in content) {
    return (
      <div className={content.next ? 'job next' : 'job'}>
        <strong>{content.title}</strong>
        <b>{content.role}</b>
        <time>{content.period}</time>
      </div>
    );
  }
  return <div className={content.bullet ? 'paragraph bullet' : 'paragraph'}>{content.text}</div>;
}

/**
 * 测量层不传片段，纸张层按偏移量裁剪。
 * @param {{row:PaperRow, fragment?:PageFragment, onEdit?:SelectSection | null}} props 内容与定位参数。
 */
function PaperBlock({ row, fragment, onEdit }) {
  const content = renderContent(row.content);
  if (!fragment) {
    return <div>{content}</div>;
  }
  return (
    <div
      style={{ height: fragment.height, overflow: 'hidden' }}
      className={onEdit ? 'editable' : ''}
      onClick={() => onEdit?.(row.id)}
    >
      <div style={{ marginTop: -fragment.offset }}>{content}</div>
    </div>
  );
}

const Block = memo(
  PaperBlock,
  (before, after) =>
    before.fragment?.height === after.fragment?.height &&
    before.fragment?.offset === after.fragment?.offset &&
    before.onEdit === after.onEdit &&
    before.row.id === after.row.id &&
    sameContent(before.row.content, after.row.content),
);

/**
 * 绘制前同步更新版面，直接打印也能拿到最后一次输入。缩放和主题色不改变内容高度。
 * @param {{
 *   doc: Resume,
 *   zoom: number,
 *   onEdit: SelectSection | null,
 *   onCount: (pages: number) => void
 * }} props 预览参数。
 */
function ResumePaper({ doc, zoom, onEdit, onCount }) {
  const measure = useRef(/** @type {HTMLDivElement | null} */ (null));
  const layout = useRef(/** @type {Layout | null} */ (null));
  const [pages, setPages] = useState(/** @type {PageFragment[][]} */ ([[]]));
  const [fontVersion, setFontVersion] = useState(0);
  const { basic, sections } = doc;
  const body = useMemo(() => sectionRows(sections), [sections]);
  const hasHeader = Object.values(basic).some(Boolean);
  const rows = useMemo(
    () => (hasHeader ? [{ id: 'basic', key: 'basic', content: { basic } }, ...body] : body),
    [basic, hasHeader, body],
  );
  const { color, gap, margin, size, font, line, theme } = doc.style;
  const lineHeight = Math.round(line * size);
  const styleKey = [theme, font, fontVersion, size, gap, margin].join(':');
  const style = {
    '--ink': color,
    '--gap': `${gap}px`,
    '--pad': `${margin}px`,
    fontSize: size,
    fontFamily: font ? `${FONTS[font]}, sans-serif` : undefined,
    '--leading': `${lineHeight}px`,
  };

  // 字体加载完成后字宽可能变化，旧字体测得的换行位置不再可靠。
  useEffect(() => {
    const refreshFonts = () => setFontVersion((version) => version + 1);
    document.fonts?.addEventListener('loadingdone', refreshFonts);
    return () => document.fonts?.removeEventListener('loadingdone', refreshFonts);
  }, []);

  useLayoutEffect(() => {
    const previous = layout.current;
    const next = layoutRows(
      rows,
      { styleKey, lineHeight, hasHeader },
      (index) => measure.current.children[index].getBoundingClientRect().height,
      previous,
    );
    layout.current = next;
    if (next.pages !== previous?.pages) {
      setPages(next.pages);
      onCount(next.pages.length);
    }
  }, [rows, styleKey, lineHeight, hasHeader, onCount]);

  return (
    <div className={`pages ${theme}`} style={style}>
      <div className="measure" aria-hidden ref={measure}>
        {rows.map((row) => (
          <Block key={row.key} row={row} />
        ))}
      </div>
      {pages.map((page, pageIndex) => {
        const first = page[0];
        const pageKey = first ? `${first.index}-${first.offset}` : 'empty';
        return (
          <div
            className="frame"
            key={pageKey}
            style={{ width: PAGE_WIDTH * zoom, height: PAGE_HEIGHT * zoom }}
          >
            <article
              className="paper"
              style={{
                transform: `scale(${zoom})`,
                paddingTop: pageIndex === 0 && hasHeader ? 0 : PAGE_MARGIN,
              }}
            >
              {page.map((fragment) => {
                const row = rows[fragment.index];
                return row ? (
                  <Block key={row.key} row={row} fragment={fragment} onEdit={onEdit} />
                ) : null;
              })}
              {!rows.length && <div className="empty">在左侧填写内容，即可生成简历</div>}
            </article>
          </div>
        );
      })}
    </div>
  );
}

export const Paper = memo(ResumePaper);
