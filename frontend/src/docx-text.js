import { readHeading } from './resume-text.js';

/** @typedef {{type:string, value?:string, children?:WordNode[]}} WordNode */

/**
 * 同一行的字段、标题和日期保留为制表符分隔的列。双栏排版表格按整栏读取。
 * @param {WordNode[]} rows Word 表格的行节点。
 * @returns {string} 保留段落和换行的表格内容。
 */
function tableText(rows) {
  const table = rows.map((row) => {
    return (row.children ?? []).map((cell) => docxText(cell).trim());
  });
  const first = table[0];
  if (
    first?.length === 2 &&
    table.every((cells) => cells.length === 2) &&
    first.every((cell) => readHeading(cell.split('\n')[0]))
  ) {
    return [0, 1].map((column) => table.map((cells) => cells[column]).join('\n')).join('\n');
  }
  return table
    .map((cells) => {
      const values = cells.filter(Boolean);
      // 多段文字直接拼在下一列前会把后续标题挂到上一段末尾。
      return values.join(values.some((value) => value.includes('\n')) ? '\n' : '\t');
    })
    .join('\n');
}

/**
 * 从 Mammoth 文档树读取纯文本。不同样式的文字可以在同一段内，只有显式换行才断开。
 * @param {WordNode} node 正文、表格、段落或行内节点。
 * @returns {string} 不含图片、外部资源或 HTML 标记的文字。
 */
export function docxText(node) {
  const children = node.children ?? [];
  switch (node.type) {
    case 'text':
      return node.value ?? '';
    case 'tab':
      return '\t';
    case 'break':
      return '\n';
    case 'table':
      return `${tableText(children)}\n`;
    case 'paragraph':
      return `${children.map(docxText).join('')}\n`;
    default:
      return children.map(docxText).join('');
  }
}
