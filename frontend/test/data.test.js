import test from 'node:test';
import assert from 'node:assert/strict';
import { filterResumes, create, parseBackup, parseText, reorder } from '../src/data.js';

test('恢复备份时保留内容与样式，并生成新的简历和模块标识', () => {
  const original = create(true);
  const copy = parseBackup(JSON.stringify(original));
  assert.notEqual(copy.id, original.id);
  assert.notEqual(copy.sections[0].id, original.sections[0].id);
  assert.deepEqual(copy.basic, original.basic);
  assert.deepEqual(copy.style, original.style);
  assert.equal(copy.sections[1].items[1].text, original.sections[1].items[1].text);
});

test('拒绝带有外部照片地址或未知模板的备份', () => {
  const doc = create();
  doc.basic.photo = 'https://example.com/pic.jpg';
  assert.throws(() => parseBackup(JSON.stringify(doc)));
  doc.basic.photo = '';
  doc.style.theme = 'missing';
  assert.throws(() => parseBackup(JSON.stringify(doc)));
});

test('按恢复后的 UTF-8 正文字节数检查 2 MB 上限，忽略备份空白和多余字段', () => {
  const doc = create();
  doc.style.line = 2;
  const item = doc.sections[0].items[0];
  doc.sections[0].items = Array(12).fill({ ...item, text: '简'.repeat(55000) });
  // 服务端用 double 写入行高，2.0 比 JSON 中的 2 多两个字节。
  const bytes = Buffer.byteLength(JSON.stringify({ ...doc, trash: false })) + 2;
  doc.note = 'x'.repeat(2_000_000 - bytes);
  const raw = JSON.stringify({ ...doc, ignored: '额外字段' }, null, 2);
  assert.ok(Buffer.byteLength(raw) > 2_000_000);
  assert.equal(parseBackup(raw).note, doc.note);
  doc.note += 'x';
  assert.throws(() => parseBackup(JSON.stringify(doc)), /超过 2 MB/);
});

test('从纯文本中识别联系方式和模块标题', () => {
  const doc = parseText(
    '姓名：林知夏\nlin@example.com\n教育经历\n某大学\n工作经历\n某公司',
    '简历',
  );
  assert.equal(doc.basic.email, 'lin@example.com');
  assert.equal(doc.basic.name, '林知夏');
  // 已映射到基本信息的姓名、邮箱不应在预览中再生成一份个人信息模块。
  assert.deepEqual(
    doc.sections.map(({ type }) => type),
    ['education', 'work'],
  );
  assert.equal(doc.sections[0].items[0].text, '某大学');
  assert.equal(doc.sections[1].items[0].text, '某公司');
  assert.throws(() => parseText('  ', '空白简历'));
});

test('重排模块保留撤销所需的原数组', () => {
  const a = [1, 2, 3];
  assert.deepEqual(reorder(a, 0, 2), [2, 3, 1]);
  assert.deepEqual(a, [1, 2, 3]);
});

test('关键词忽略大小写和首尾空格，并按最近修改时间筛选当前列表', () => {
  const first = { ...create(true), updated: 1 };
  const second = { ...create(true), updated: 2 };
  const removed = { ...create(true), trash: true };
  const docs = [first, second, removed];
  assert.deepEqual(filterResumes(docs, false, '  LinZX@  '), [second, first]);
  assert.deepEqual(filterResumes(docs, true, '林知夏'), [removed]);
  assert.deepEqual(docs, [first, second, removed]);
});

test('损坏、空标题或超出后端范围的备份在导入前给出提示', () => {
  const doc = create();
  for (const raw of [
    'null',
    '{',
    JSON.stringify({ ...doc, title: '  ' }),
    JSON.stringify({ ...doc, sections: [null] }),
    JSON.stringify({ ...doc, style: { ...doc.style, size: 14.5 } }),
    JSON.stringify({ ...doc, sections: Array(201).fill(doc.sections[0]) }),
  ]) {
    assert.throws(() => parseBackup(raw), /备份格式不正确/);
  }
});
