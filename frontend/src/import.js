import { parseBackup, parseText } from './data.js';

const maxFileSize = 12 * 1024 * 1024;
const photoWidth = 360;
const photoHeight = 450;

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
 * 保持宽高比居中裁剪证件照，用白色填充透明区域。即使绘制失败也要释放位图。
 * @param {File} file 本地照片。
 * @returns {Promise<string>} 适合嵌入简历的 JPEG 数据地址。
 */
export async function readPhoto(file) {
  if (file.size > maxFileSize) {
    throw new Error('请选择 12 MB 以内的照片');
  }
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = photoWidth;
    canvas.height = photoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('浏览器不支持图片处理');
    }
    context.fillStyle = '#fff';
    context.fillRect(0, 0, photoWidth, photoHeight);
    const ratio = Math.max(photoWidth / image.width, photoHeight / image.height);
    const width = image.width * ratio;
    const height = image.height * ratio;
    context.drawImage(image, (photoWidth - width) / 2, (photoHeight - height) / 2, width, height);
    return canvas.toDataURL('image/jpeg', 0.9);
  } finally {
    image.close();
  }
}
