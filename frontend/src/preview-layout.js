import { paginate } from './pagination.js';

/** @import { Resume } from './types' */
/** @import { MeasuredRow, PageFragment } from './pagination.js' */
/**
 * @typedef {{title:string, role:string, period:string, next:boolean}} JobContent
 * @typedef {{type:string, name:string} | {text:string, bullet:boolean}} SectionContent
 * @typedef {{basic:Resume['basic']} | JobContent | SectionContent} BlockContent
 * @typedef {Omit<MeasuredRow,'height'> & {id:string, key:string, content:BlockContent}} PaperRow
 * @typedef {PaperRow & MeasuredRow} CachedRow
 * @typedef {object} Layout
 * @property {string} styleKey 模板、字体及间距组合。
 * @property {number} lineHeight 正文的实际行高。
 * @property {boolean} hasHeader 首页是否有通栏页首。
 * @property {CachedRow[]} rows 上一次分页时的块顺序。
 * @property {Map<string,CachedRow>} byKey 按内容或块标识查找可复用的测量值。
 * @property {PageFragment[][]} pages 每页需要显示的片段。
 */

/**
 * 内容字段只包含渲染所需的标量和不可变的基本信息对象。行号或条目标识相同并不代表内容相同。
 * @param {BlockContent} before 上次渲染的内容。
 * @param {BlockContent} after 本次渲染的内容。
 * @returns {boolean} 是否可以复用原来的渲染和高度。
 */
export function sameContent(before, after) {
  if (before === after) {
    return true;
  }
  const keys = Object.keys(after);
  return (
    keys.length === Object.keys(before).length && keys.every((key) => before[key] === after[key])
  );
}

/**
 * 按内容复用高度，按显示顺序检查分页条件。换序后仍可复用高度，片段下标必须对应新顺序。
 * @param {PaperRow[]} rows 当前可见内容块。
 * @param {{styleKey:string, lineHeight:number, hasHeader:boolean}} options 影响版面的样式与页首。
 * @param {(index:number) => number} readHeight 读取未缩放的 A4 测量层。
 * @param {Layout | null} previous 上次绘制的结果，只保留当前简历的一份快照。
 * @returns {Layout} 本次测量结果及分页片段。
 */
export function layoutRows(rows, { styleKey, lineHeight, hasHeader }, readHeight, previous) {
  const reusable = previous && previous.styleKey === styleKey && previous.lineHeight === lineHeight;
  let unchanged =
    reusable && previous.hasHeader === hasHeader && previous.rows.length === rows.length;
  const byKey = new Map();
  const measured = rows.map((row, index) => {
    // 正文不依赖段落序号。开头插入一个换行时，后面各段仍能命中原来的高度。
    const { content } = row;
    const key =
      'text' in content ? `${content.bullet ? 'bullet' : 'paragraph'}:${content.text}` : row.key;
    const cached = byKey.get(key) ?? (reusable && previous.byKey.get(key));
    const height =
      cached && sameContent(cached.content, row.content) ? cached.height : readHeight(index);
    const old = previous?.rows[index];
    if (
      unchanged &&
      (old.height !== height ||
        old.keep !== row.keep ||
        old.paragraph !== row.paragraph ||
        old.group !== row.group)
    ) {
      unchanged = false;
    }
    const result = { ...row, height };
    byKey.set(key, result);
    return result;
  });
  const pages = unchanged ? previous.pages : paginate(measured, lineHeight, hasHeader);
  return { styleKey, lineHeight, hasHeader, rows: measured, byKey, pages };
}
