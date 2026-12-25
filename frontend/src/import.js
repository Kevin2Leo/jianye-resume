import { parseBackup, parseText } from './data.js';

const maxFileSize = 12 * 1024 * 1024;
const photoWidth = 360;
const photoHeight = 450;
const avatarSide = 256;
const maxAvatarSize = 5 * 1024 * 1024;

/**
 * 仅在导入时加载 PDF 解析器，逐页按原顺序提取文字，避免多页同时占用内存。
 * @param {File} file 用户选择的 PDF。
 * @returns {Promise<string>} 保留换行的纯文本。
 */
async function pdfText(file) {
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = (
    await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  ).default;
  const options = { data: await file.arrayBuffer(), isEvalSupported: false, useSystemFonts: true };
  const job = pdf.getDocument(options);
  try {
    const doc = await job.promise;
    const lines = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      for (const part of content.items) {
        if ('str' in part) {
          lines.push(part.str, part.hasEOL ? '\n' : '');
        }
      }
      lines.push('\n');
      page.cleanup();
    }
    return lines.join('');
  } finally {
    await job.destroy();
  }
}

/**
 * 根据文件类型选择解析器。只有 JSON 备份包含原简历的排版信息。
 * @param {File} file 本地文件。
 * @returns {Promise<import('./types').Resume>} 创建的新简历。
 */
export async function readFile(file) {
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
    text = await pdfText(file);
  } else if (extension === 'docx') {
    const mammoth = (await import('mammoth/mammoth.browser')).default;
    text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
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
