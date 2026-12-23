import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BriefcaseBusiness, Phone, Mail, MapPin, Globe } from 'lucide-react';
import { BASIC_FIELDS, FONTS } from './data.js';
import { SECTION_ICONS } from './section-icons.js';
import { PAGE_WIDTH, PAGE_HEIGHT, PAGE_MARGIN, paginate } from './pagination.js';

/** @import { Resume, SelectSection } from './types' */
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
 * 将模块展开为可测量的内容块，使用相同的 JSX 进行测量与打印。
 * @param {Resume} doc 正在编辑的简历。
 * @returns {{key:string,id:string,content:React.ReactNode,keep?:boolean,paragraph?:boolean}[]} 可见块。
 */
function rowsFor(doc) {
  const rows = [];
  if (Object.values(doc.basic).some(Boolean)) {
    rows.push({ id: 'basic', key: 'basic', content: <Header basic={doc.basic} /> });
  }
  for (const section of doc.sections) {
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
    const Icon = SECTION_ICONS[type];
    const bullet = ['work', 'intern', 'project', 'skills', 'campus'].includes(type);
    rows.push({
      id,
      key: id,
      keep: true,
      content: (
        <div className="section-title">
          <i>
            <Icon size={19} />
          </i>
          {name || '未命名模块'}
        </div>
      ),
    });
    items.forEach((item, index) => {
      if (item.title || item.role || item.period) {
        rows.push({
          id,
          key: item.id,
          keep: Boolean(item.text.trim()),
          content: (
            <div className={index ? 'job next' : 'job'}>
              <strong>{item.title}</strong>
              <b>{item.role}</b>
              <time>{item.period}</time>
            </div>
          ),
        });
      }
      item.text
        .split('\n')
        .filter((line) => line.trim())
        .forEach((line, lineNumber) => {
          rows.push({
            id,
            key: `${item.id}-${lineNumber}`,
            paragraph: true,
            content: (
              <div className={bullet ? 'paragraph bullet' : 'paragraph'}>
                {bullet ? line.replace(/^[•·-]\s*/, '') : line}
              </div>
            ),
          });
        });
    });
  }
  return rows;
}

/**
 * 在浏览器绘制前完成测量和分页。改变缩放比例时复用分页结果，保证预览与打印一致。
 * @param {{
 *   doc: Resume,
 *   zoom: number,
 *   onEdit: SelectSection | null,
 *   onCount: (pages: number) => void
 * }} props 预览参数。
 */
export function Paper({ doc, zoom, onEdit, onCount }) {
  const measure = useRef(/** @type {HTMLDivElement | null} */ (null));
  const [pages, setPages] = useState(/** @type {ReturnType<typeof paginate>} */ ([[]]));
  const rows = useMemo(() => rowsFor(doc), [doc]);
  const hasHeader = rows[0]?.id === 'basic';
  const { color, gap, margin, size, font, line, theme } = doc.style;
  const lineHeight = Math.round(line * size);
  const style = {
    '--ink': color,
    '--gap': `${gap}px`,
    '--pad': `${margin}px`,
    fontSize: size,
    fontFamily: font ? `${FONTS[font]}, sans-serif` : undefined,
    '--leading': `${lineHeight}px`,
  };

  useLayoutEffect(() => {
    const measured = rows.map((row, index) => ({
      ...row,
      height: measure.current.children[index].getBoundingClientRect().height,
    }));
    const nextPages = paginate(measured, lineHeight, hasHeader);
    setPages(nextPages);
    onCount(nextPages.length);
  }, [rows, lineHeight, hasHeader, onCount]);

  return (
    <div className={`pages ${theme}`} style={style}>
      <div className="measure" aria-hidden ref={measure}>
        {rows.map((row) => (
          <div key={row.key}>{row.content}</div>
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
              {page.map(({ index, height, offset }) => {
                const row = rows[index];
                if (!row) {
                  return null;
                }
                return (
                  <div
                    key={row.key}
                    style={{ height, overflow: 'hidden' }}
                    className={onEdit ? 'editable' : ''}
                    onClick={() => onEdit?.(row.id)}
                  >
                    <div style={{ marginTop: -offset }}>{row.content}</div>
                  </div>
                );
              })}
              {!rows.length && <div className="empty">在左侧填写内容，即可生成简历</div>}
            </article>
          </div>
        );
      })}
    </div>
  );
}
