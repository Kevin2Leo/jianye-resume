// A4 在 96 DPI 下的像素尺寸，与 paper.css 的纸张和测量层保持一致。
export const PAGE_WIDTH = 794;
export const PAGE_HEIGHT = 1122;
export const PAGE_MARGIN = 36;
const epsilon = 0.01;
const contentHeight = PAGE_HEIGHT - 2 * PAGE_MARGIN;

/**
 * @typedef {{height:number, keep?:boolean, paragraph?:boolean, group?:string}} MeasuredRow
 * @typedef {{index:number, height:number, offset:number}} PageFragment
 */

/**
 * 从后向前累计连续标题和首段的最小可用高度，每个块只处理一次。
 * 三行以内的段落整体移动，避免拆成两行加一行。更长的段落允许从两行处断开。
 * @param {MeasuredRow[]} rows 已测量的内容块。
 * @param {number} lineHeight 正文行高，单位为像素。
 * @returns {number[]} 每个块开始排版时应保留的高度。
 */
function minimumHeights(rows, lineHeight) {
  const minimums = new Array(rows.length);
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const { height, paragraph, keep } = rows[index];
    if (!Number.isFinite(height) || height < 0) {
      throw new RangeError('内容块高度必须为非负有限数');
    }
    let minimum = paragraph && height > 3 * lineHeight + epsilon ? 2 * lineHeight : height;
    if (keep && rows[index + 1]) {
      minimum += minimums[index + 1];
      // 同一条经历可能按换行拆成多条要点，标题后也尽量保留两行。
      const first = rows[index + 1];
      if (
        first.group &&
        first.height <= lineHeight + epsilon &&
        first.group === rows[index + 2]?.group
      ) {
        minimum += minimums[index + 2];
      }
    }
    minimums[index] = minimum;
  }
  return minimums;
}

/**
 * 将实测内容切成分页片段。只有带页首的第一页能用到上边距，正文只在整行之间断开。
 * @param {MeasuredRow[]} rows 按显示顺序排列的内容块。
 * @param {number} lineHeight 正文行高，单位为像素。
 * @param {boolean} hasHeader 首块是否为通栏的基本信息。
 * @returns {PageFragment[][]} 每页的片段及其在原始内容块内的偏移量。
 * @throws {RangeError} 行高超出可用范围或块高度无效。
 */
export function paginate(rows, lineHeight, hasHeader) {
  if (!Number.isFinite(lineHeight) || lineHeight <= 0 || lineHeight > contentHeight) {
    throw new RangeError('行高超出可用页面高度');
  }

  const minimums = minimumHeights(rows, lineHeight);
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
    if (row.height === 0) {
      return;
    }
    // 标题组合过高时优先保留当前块，避免为无法满足的约束反复换页。
    const minimum = minimums[index] > contentHeight + epsilon ? row.height : minimums[index];
    if (pages.at(-1).length && minimum > remaining + epsilon) {
      startPage();
    }
    let offset = 0;
    let { height } = row;
    while (height > remaining + epsilon) {
      // 布局引擎会返回小数像素，预留浮点误差以免恰好放下的行被挤到下一页。
      let part = row.paragraph
        ? Math.floor((remaining + epsilon) / lineHeight) * lineHeight
        : remaining;
      // 末页只剩一行时，从本页匀出一行，两侧各至少保留两行。
      if (row.paragraph && part >= 3 * lineHeight && height - part < 2 * lineHeight - epsilon) {
        part -= lineHeight;
      }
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
