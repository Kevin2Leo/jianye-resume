import { readHeading } from './resume-text.js';

/**
 * @typedef {{x:number,y:number,width:number,height:number,text:string}} Fragment
 * @typedef {{y:number,height:number,parts:Fragment[]}} Row
 * @typedef {{text:string, x:number, right:number}} Cell
 * @typedef {{y:number,height:number,cells:Cell[]}} Line
 */

/**
 * PDF 的绘制顺序可能先画全部标题再画正文。先按基线聚行，再按水平位置还原每行。
 * @param {Fragment[]} fragments 已转换为页面左上角坐标的文字片段。
 * @returns {Line[]} 有明显间距的相邻单元格保留列边界。
 */
function groupLines(fragments) {
  /** @type {Row[]} */
  const rows = [];
  for (const part of [...fragments].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && part.y - row.y <= Math.max(1, Math.min(part.height, row.height) * 0.35)) {
      row.parts.push(part);
    } else {
      rows.push({ y: part.y, height: part.height, parts: [part] });
    }
  }
  return rows.map(({ y, height: rowHeight, parts }) => {
    /** @type {Cell[]} */
    const cells = [];
    for (const { x, width, height, text } of parts.sort((a, b) => a.x - b.x)) {
      const last = cells.at(-1);
      const gap = last ? x - last.right : Infinity;
      if (!last || gap >= height * 0.8) {
        cells.push({ text, x, right: x + width });
      } else {
        const space = gap > height * 0.15 && !/\s$/.test(last.text) && !/^\s/.test(text);
        last.text += (space ? ' ' : '') + text;
        last.right = Math.max(last.right, x + width);
      }
    }
    return { y, height: rowHeight, cells };
  });
}

const join = (cells) => cells.map((cell) => cell.text.trim()).join('\t');

/**
 * 只合并接近右边距且下一行紧邻、左对齐的自动折行。独立短句、要点和日期行保留换行。
 * @param {Line[]} lines 单栏文字。
 * @param {number} width 页面宽度。
 * @returns {string[]} 段落与独立标题。
 */
function paragraphs(lines, width) {
  const result = [];
  let previous;
  for (const line of lines) {
    const text = join(line.cells);
    const first = line.cells[0];
    const last = previous?.cells[0];
    if (
      previous?.cells.length === 1 &&
      line.cells.length === 1 &&
      last.right > width * 0.87 &&
      last.right - last.x > width * 0.65 &&
      Math.abs(first.x - last.x) < line.height * 0.5 &&
      Math.abs(previous.height - line.height) < 1 &&
      line.y - previous.y < line.height * 2.4 &&
      !/[。！？；.!?;：:]$/.test(last.text.trim()) &&
      !/^(?:[•·◆▪●-]|\d+[.、)])/.test(text) &&
      !readHeading(text)
    ) {
      const space = /[a-z0-9]$/i.test(last.text.trim()) && /^[a-z0-9]/i.test(text);
      result[result.length - 1] += (space ? ' ' : '') + text;
    } else {
      result.push(text);
    }
    previous = line;
  }
  return result;
}

/**
 * 仅当两侧都有独立模块，且右侧存在连续左对齐的内容时启用双栏。
 * 右对齐的日期和居中的模块标题均不足以判断整页分栏。
 * @param {Line[]} lines 从上到下的物理行。
 * @param {number} width 页面宽度。
 * @returns {string[]} 先左栏后右栏，通栏内容保持原位。
 */
function readingOrder(lines, width) {
  const cells = lines.flatMap((line) => line.cells);
  const titles = cells.filter((cell) => readHeading(cell.text));
  const anchor = titles.find(
    (cell) =>
      cell.x > width * 0.22 && cell.x < width * 0.72 && readHeading(cell.text).type !== 'basic',
  );
  const cut = anchor?.x - width * 0.018;
  if (
    !anchor ||
    !cells.some(
      (cell) => cell.right < cut && (readHeading(cell.text) || /电话|邮箱|@/.test(cell.text)),
    ) ||
    cells.filter((cell) => Math.abs(cell.x - anchor.x) < width * 0.018).length < 2
  ) {
    return paragraphs(lines, width);
  }

  const start = lines.findIndex((line) => line.cells.includes(anchor));
  const result = lines.slice(0, start).map((line) => join(line.cells));
  let right = [];
  for (const line of lines.slice(start)) {
    if (line.cells.some((cell) => cell.x < cut && cell.right > cut)) {
      result.push(...right, join(line.cells));
      right = [];
      continue;
    }
    const leftText = join(line.cells.filter((cell) => cell.x < cut));
    const rightText = join(line.cells.filter((cell) => cell.x >= cut));
    if (leftText) {
      result.push(leftText);
    }
    if (rightText) {
      right.push(rightText);
    }
  }
  return result.concat(right);
}

const pageNumber =
  /^(?:[-—]?\d{1,3}[-—]?|(?:page)?\d+(?:\/|of)\d+|page\d+|第\d+页(?:\/?共\d+页)?)$/i;

/**
 * 先剔除页边的页码，重复页眉、页脚保留首次出现的原文，正文中重复的行不去重。
 * @param {Fragment[]} fragments 单页可读文字。
 * @param {{width:number,height:number}} viewport PDF 页面的实际宽高。
 * @param {Set<string>} margins 当前文件之前各页的边缘文字。
 * @returns {string} 按阅读顺序排列的单页内容。
 */
export function pdfPageText(fragments, { width, height }, margins) {
  const lines = groupLines(fragments).filter(({ y, cells }) => {
    if (y > height * 0.06 && y < height * 0.94) {
      return true;
    }
    const value = join(cells).replace(/\s/g, '');
    if (pageNumber.test(value)) {
      return false;
    }
    const key = (y > height / 2 ? 'bottom:' : 'top:') + value;
    if (margins.has(key)) {
      return false;
    }
    margins.add(key);
    return true;
  });
  return readingOrder(lines, width).join('\n');
}
