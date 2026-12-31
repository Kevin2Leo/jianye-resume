import { parseBackup, parseText } from './data.js';
import { docxText } from './docx-text.js';
import { pdfPageText } from './pdf-text.js';

const maxFileSize = 12 * 1024 * 1024;
const photoWidth = 360;
const photoHeight = 450;
const avatarSide = 256;
const maxAvatarSize = 5 * 1024 * 1024;

/**
 * 逐页提取 PDF 文字，控制累计容量，解析异常时也要释放当前页和工作线程。
 * @param {File} file 用户选择的 PDF。
 * @param {(message:string) => void} [warn] 部分页面无法提取文字时提示用户核对。
 * @returns {Promise<string>} 保留阅读顺序和列间隔的文字。
 */
async function pdfText(file, warn) {
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = (
    await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  ).default;
  const options = { data: await file.arrayBuffer(), isEvalSupported: false, useSystemFonts: true };
  const job = pdf.getDocument(options);
  try {
    const doc = await job.promise;
    const pages = [];
    const margins = new Set();
    let length = 0;
    let empty = 0;
    for (let number = 1; number <= doc.numPages; number += 1) {
      const page = await doc.getPage(number);
      try {
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();
        const fragments = [];
        for (const part of content.items) {
          if ('str' in part && part.str.trim()) {
            const [x, y] = viewport.convertToViewportPoint(part.transform[4], part.transform[5]);
            fragments.push({ x, y, width: part.width, height: part.height || 1, text: part.str });
          }
        }
        const text = pdfPageText(fragments, viewport, margins);
        if (text.trim()) {
          length += text.length;
          if (length > 60000) {
            throw new Error('简历文字超过 6 万字，请精简后导入');
          }
          pages.push(text);
        } else {
          empty += 1;
        }
      } finally {
        page.cleanup();
      }
    }
    if (empty && pages.length) {
      warn?.(`已导入可读文字，另有 ${empty} 页未提取到文字，请核对原文件`);
    }
    return pages.join('\n');
  } catch (error) {
    if (error.name === 'PasswordException') {
      throw new Error('PDF 已加密，请先解除密码保护再导入');
    }
    if (error.name === 'InvalidPDFException') {
      throw new Error('无法读取 PDF，请检查文件是否损坏或重新导出');
    }
    throw error;
  } finally {
    await job.destroy();
  }
}

/**
 * 只读取 Word 的文档树，不生成可执行的 HTML，也不解析或下载图片。
 * @param {File} file 本地 DOCX。
 * @returns {Promise<string>} 按段落、表格行和手动换行整理的内容。
 */
async function wordText(file) {
  const mammoth = (await import('mammoth/mammoth.browser.js')).default;
  let text = '';
  try {
    await mammoth.convertToHtml(
      { arrayBuffer: await file.arrayBuffer() },
      {
        externalFileAccess: false,
        includeEmbeddedStyleMap: false,
        transformDocument(document) {
          text = docxText(document);
          return { ...document, children: [] };
        },
      },
    );
  } catch {
    throw new Error('无法读取 Word 文件，请检查是否加密或损坏，并另存为 DOCX 后重试');
  }
  return text;
}

/**
 * 根据文件类型选择解析器。只有 JSON 备份包含原简历的排版信息。
 * @param {File} file 本地文件。
 * @param {(message:string) => void} [warn] 传递不影响其他页面导入的提示。
 * @returns {Promise<import('./types').Resume>} 创建的新简历。
 */
export async function readFile(file, warn) {
  if (file.size > maxFileSize) {
    throw new Error('请选择 12 MB 以内的文件');
  }
  const extension = file.name.split('.').pop().toLowerCase();
  if (extension === 'json') {
    return parseBackup(await file.text());
  }
  let text;
  if (extension === 'txt') {
    text = await file.text();
  } else if (extension === 'pdf') {
    text = await pdfText(file, warn);
  } else if (extension === 'docx') {
    text = await wordText(file);
  } else if (extension === 'doc') {
    throw new Error('旧版 Word 文件请先另存为 DOCX 再导入');
  } else {
    throw new Error('请选择 PDF、DOCX、TXT 或简页 JSON 备份');
  }
  return parseText(text, file.name.replace(/\.[^.]+$/, ''));
}

/**
 * 将证件照裁为简历所需的纵向比例。
 * @param {File} file 本地照片。
 * @returns {Promise<string>} 适合嵌入简历的 JPEG 数据地址。
 */
export async function readPhoto(file) {
  if (file.size > maxFileSize) {
    throw new Error('请选择 12 MB 以内的照片');
  }
  return cropPhoto(file, photoWidth, photoHeight);
}

/**
 * 账号头像只上传缩略图，原始照片保留在用户设备上。
 * @param {File} file 用户选择的照片。
 * @returns {Promise<string>} 居中裁剪后的正方形 JPEG 数据地址。
 */
export async function readAvatar(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('请选择 JPG、PNG 或 WebP 图片');
  }
  if (file.size > maxAvatarSize) {
    throw new Error('请选择 5 MB 以内的头像');
  }
  try {
    return await cropPhoto(file, avatarSide, avatarSide);
  } catch {
    throw new Error('无法读取这张图片，请换一张试试');
  }
}

/**
 * 按目标比例居中裁剪、白底填充透明区域，并在完成或失败后释放位图。
 * @param {File} file 本地图片。
 * @param {number} targetWidth 输出宽度。
 * @param {number} targetHeight 输出高度。
 * @returns {Promise<string>} JPEG 数据地址。
 */
async function cropPhoto(file, targetWidth, targetHeight) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('浏览器不支持图片处理');
    }
    context.fillStyle = '#fff';
    context.fillRect(0, 0, targetWidth, targetHeight);
    const ratio = Math.max(targetWidth / image.width, targetHeight / image.height);
    const width = image.width * ratio;
    const height = image.height * ratio;
    context.drawImage(image, (targetWidth - width) / 2, (targetHeight - height) / 2, width, height);
    return canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    image.close();
  }
}
