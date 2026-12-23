// A4 在 96 DPI 下的像素尺寸，与 paper.css 的纸张和测量层保持一致。
export const PAGE_WIDTH = 794;
export const PAGE_HEIGHT = 1122;
export const PAGE_MARGIN = 36;
const epsilon = 0.01;
const contentHeight = PAGE_HEIGHT - 2 * PAGE_MARGIN;

/**
 * @typedef {{height:number, keep?:boolean, paragraph?:boolean}} MeasuredRow
 * @typedef {{index:number, height:number, offset:number}} PageFragment
 */

/**
 * 计算标题需要连带保留的高度，连续标题后至少跟随两行正文，短段落则整体保留。
 * @param {MeasuredRow[]} rows 已测量的内容块。
 * @param {number} index 起始块下标。
 * @param {number} lineHeight 正文行高，单位为像素。
 * @returns {number} 尽量避免在此范围内分页。
 */
function requiredHeight(rows, index, lineHeight) {
  let total = rows[index].height;
  for (let cursor = index; rows[cursor].keep && rows[cursor + 1]; cursor += 1) {
    const next = rows[cursor + 1];
    total += next.paragraph ? Math.min(next.height, lineHeight * 2) : next.height;
  }
  return total;
}

/**
 * 将实测内容切成分页片段。只有带页首的第一页能用到上边距，正文只在整行之间断开。
 * @param {MeasuredRow[]} rows 按显示顺序排列的内容块。
 * @param {number} lineHeight 正文行高，单位为像素。
 * @param {boolean} hasHeader 首块是否为通栏的基本信息。
 * @returns {PageFragment[][]} 每页的片段及其在原始内容块内的偏移量。
 */
export function paginate(rows, lineHeight, hasHeader) {
  if (!Number.isFinite(lineHeight) || lineHeight <= 0 || lineHeight > contentHeight) {
    throw new RangeError('行高超出可用页面高度');
  }

  /** @type {PageFragment[][]} */
  const pages = [[]];
  let remaining = hasHeader ? PAGE_HEIGHT - PAGE_MARGIN : contentHeight;

  function startPage() {
    pages.push([]);
    remaining = contentHeight;
  }
  function append(index, height, offset) {
    pages.at(-1).push({ index, height, offset });
    remaining -= height;
  }

  rows.forEach((row, index) => {
    const fits = requiredHeight(rows, index, lineHeight) <= remaining + epsilon;
    if (!fits && pages.at(-1).length && (!row.paragraph || remaining + epsilon < lineHeight * 2)) {
      startPage();
    }
    let offset = 0;
    let { height } = row;
    while (height > remaining + epsilon) {
      // 布局引擎会返回小数像素，预留浮点误差以免恰好放下的行被挤到下一页。
      const part = row.paragraph
        ? Math.floor((remaining + epsilon) / lineHeight) * lineHeight
        : remaining;
      if (part > 0) {
        append(index, part, offset);
        offset += part;
        height -= part;
      }
      startPage();
    }
    append(index, height, offset);
  });
  return pages;
}
