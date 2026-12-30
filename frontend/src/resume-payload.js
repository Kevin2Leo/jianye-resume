/** @import { Resume } from './types' */

// 与 ResumeServiceImpl 的持久化上限一致，按 UTF-8 字节计量，不含请求外层的版本信息。
const maxDocumentBytes = 2_000_000;
const encoder = new TextEncoder();

/**
 * @param {Resume} doc 可能尚未设置回收站标记的本地简历。
 * @returns {Resume} 与接口提交时一致的简历正文。
 */
export function resumePayload(doc) {
  return { ...doc, trash: Boolean(doc.trash) };
}

/**
 * 以重建标识、过滤无关字段后的正文为准，原始文件的字节数不能代表保存大小。
 * @param {Resume} doc 待导入或保存的简历。
 * @returns {boolean} 正文是否超过单份简历的上限。
 */
export function exceedsDocumentLimit(doc) {
  const json = JSON.stringify(resumePayload(doc));
  // 后端行高为 double，整数行高序列化为 2.0，前端 JSON.stringify 则写成 2。
  const decimalBytes = Number.isInteger(doc.style.line) ? 2 : 0;
  return encoder.encode(json).byteLength + decimalBytes > maxDocumentBytes;
}
