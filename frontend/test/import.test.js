import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBackup, parseText } from '../src/data.js';
import { docxText } from '../src/docx-text.js';
import { readFile } from '../src/import.js';
import { pdfPageText } from '../src/pdf-text.js';

const word = (type, ...children) => ({ type, children });
const text = (value) => ({ type: 'text', value });
const row = (...values) =>
  word(
    'tableRow',
    ...values.map((value) => {
      return word('tableCell', word('paragraph', text(value)));
    }),
  );
const viewport = { width: 600, height: 840 };
const part = (x, y, value, width = value.length * 12) => ({ x, y, text: value, height: 12, width });

test('Word 保留表格的字段配对、行内样式、手动换行和制表符，忽略图片', () => {
  const tree = word(
    'document',
    word(
      'table',
      row('姓名', '陈雨晴', '手机', '139 1234 5678'),
      row('城市', '杭州', '微信', 'yu_qing'),
    ),
    word(
      'paragraph',
      word('run', text('求职')),
      word('run', text('意向：Java 工程师')),
      word('break'),
      text('工作年限：5年'),
      word('image'),
    ),
    word('paragraph', text('一、工作经历')),
    word('table', row('2023.06 - 至今', '云帆科技有限公司', '开发工程师')),
    word('paragraph', text('开发'), word('break'), text('测试')),
    word(
      'paragraph',
      text('2021.03 - 2023.05'),
      word('tab'),
      text('青云网络'),
      word('tab'),
      text('助理'),
    ),
  );
  const doc = parseText(docxText(tree), '简历');
  assert.equal(doc.basic.name, '陈雨晴');
  assert.equal(doc.basic.city, '杭州');
  assert.equal(doc.basic.wechat, 'yu_qing');
  assert.equal(doc.basic.role, 'Java 工程师');
  assert.equal(doc.basic.experience, '5年');
  assert.equal(doc.basic.phone, '139 1234 5678');
  assert.deepEqual(
    doc.sections[0].items.map(({ title, role, period, text: body }) => {
      return [title, role, period, body];
    }),
    [
      ['云帆科技有限公司', '开发工程师', '2023.06 - 至今', '开发\n测试'],
      ['青云网络', '助理', '2021.03 - 2023.05', ''],
    ],
  );
});

test('Word 双栏表格逐栏读取，多行单元格不粘连', () => {
  const columns = word(
    'table',
    row('专业技能', '自我评价'),
    row('Java', '细致'),
    row('MySQL', '耐心'),
  );
  assert.equal(docxText(columns), '专业技能\nJava\nMySQL\n自我评价\n细致\n耐心\n');
  const multiline = word('table', row('荣誉奖项', '一等奖\n二等奖'));
  assert.equal(docxText(multiline), '荣誉奖项\n一等奖\n二等奖\n');
});

test('PDF 在绘制顺序混乱、基线轻微偏移时按行拼接，保留邮件和右侧日期', () => {
  const raw = pdfPageText(
    [
      part(485, 200, '2022 - 至今'),
      part(60, 90, '知夏'),
      part(40, 90.8, '林', 17),
      part(35, 150, '工作经历'),
      part(105, 112, '@example.com'),
      part(40, 112, 'lin.cv', 65),
      part(40, 201, '某公司'),
      part(240, 200, '开发工程师'),
    ],
    viewport,
    new Set(),
  );
  const doc = parseText(raw, 'PDF');
  assert.equal(doc.basic.name, '林知夏');
  assert.equal(doc.basic.email, 'lin.cv@example.com');
  const [job] = doc.sections[0].items;
  assert.equal(job.title, '某公司');
  assert.equal(job.role, '开发工程师');
  assert.equal(job.period, '2022 - 至今');
});

test('PDF 双栏按阅读顺序分段，页眉只保留一次，正文重复和数字不丢失', () => {
  const margins = new Set();
  const first = pdfPageText(
    [
      part(30, 20, '个人简历'),
      part(30, 80, '专业技能'),
      part(230, 80, '教育背景'),
      part(30, 110, 'Java'),
      part(230, 110, '某大学'),
      part(30, 140, 'SQL'),
      part(230, 140, '工作经历'),
      part(230, 170, '开发'),
      part(200, 820, '第 1 页 / 共 2 页'),
    ],
    viewport,
    margins,
  );
  const second = pdfPageText(
    [
      part(30, 20, '个人简历'),
      part(30, 70, '开发'),
      part(30, 110, '123'),
      part(200, 810, 'Page 2 of 2'),
    ],
    viewport,
    margins,
  );
  assert.equal(first, '个人简历\n专业技能\nJava\nSQL\n教育背景\n某大学\n工作经历\n开发');
  assert.equal(second, '开发\n123');
});

test('PDF 自动折行合并，独立列表项和标题仍然分开', () => {
  const raw = pdfPageText(
    [
      part(36, 60, '负责核心系统', 514),
      part(36, 80, '的优化工作', 515),
      part(36, 100, '• 完成上线', 520),
      part(36, 120, '自我评价'),
    ],
    viewport,
    new Set(),
  );
  assert.equal(raw, '负责核心系统的优化工作\n• 完成上线\n自我评价');
});

test('识别中英文模块和多字段同行，未匹配的资料、重复联系方式留在正文', () => {
  const doc = parseText(
    [
      '姓 名：李 明 手机：138-0000-1234 邮箱：li+job@example.com',
      '期望职位：前端工程师 | 学历：本科 | 现居地：武汉',
      '手机：13900000000',
      '到岗时间待定',
      '【教 育 经 历】',
      '2016.09—2020.06  东南大学  软件工程 / 本科',
      'Work Experience',
      '测试科技有限公司  产品经理',
      '2020年7月 至 2023年5月',
      '负责2020-2022年历史数据清洗',
      '2023/06 ~ Present | 示例集团 | 总监',
      '负责海外业务',
      '02 项目经验',
      '2020.01 - 2020.04',
      '数据平台 | 负责人',
      'Skills: Java、TypeScript',
    ].join('\r\n'),
    '求职',
  );
  assert.equal(doc.basic.name, '李明');
  assert.equal(doc.basic.role, '前端工程师');
  assert.equal(doc.basic.phone, '138-0000-1234');
  assert.equal(doc.basic.email, 'li+job@example.com');
  assert.equal(doc.basic.school, '本科');
  assert.equal(doc.basic.city, '武汉');
  assert.deepEqual(
    doc.sections.map(({ type }) => type),
    ['custom', 'education', 'work', 'project', 'skills'],
  );
  assert.equal(doc.sections[0].items[0].text, '手机：13900000000\n到岗时间待定');
  assert.equal(doc.sections[1].items[0].title, '东南大学');
  const { items } = doc.sections[2];
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '测试科技有限公司');
  assert.equal(items[0].text, '负责2020-2022年历史数据清洗');
  assert.equal(items[1].period, '2023/06 ~ Present');
  assert.equal(doc.sections[3].items[0].role, '负责人');
  assert.equal(doc.sections[4].items[0].text, 'Java、TypeScript');
  assert.doesNotThrow(() => parseBackup(JSON.stringify(doc)));
});

test('分行标签和紧邻字段可独立识别，保留有标点的未匹配原文', () => {
  const doc = parseText(
    '姓名：\n李明远\n求职意向：开发工程师手机：13812345678电子邮箱：dev@example.com\n期望薪资\n面议\n补充说明；',
    '简历',
  );
  assert.equal(doc.basic.name, '李明远');
  assert.equal(doc.basic.role, '开发工程师');
  assert.equal(doc.basic.phone, '13812345678');
  assert.equal(doc.basic.email, 'dev@example.com');
  assert.equal(doc.basic.salary, '面议');
  assert.equal(doc.sections[0].items[0].text, '补充说明；');
});

test('未标注信息不会覆盖姓名、电话，不把正文中的年份、工作经验当成新条目', () => {
  const doc = parseText(
    '工作经验：5年\n工作经历\n具备工作经验\n2023年度交付 60 个版本\n联系人：13800000000',
    '简历',
  );
  assert.equal(doc.basic.name, '');
  assert.equal(doc.basic.phone, '');
  assert.equal(doc.basic.experience, '5年');
  assert.equal(doc.sections[0].items.length, 1);
  assert.match(doc.sections[0].items[0].text, /联系人：13800000000/);
});

test('导入校验文件类型、容量、文字层、模块和条目数量，不截掉超限内容', async () => {
  await assert.rejects(readFile(new File(['abc'], '旧版.doc')), /另存为 DOCX/);
  await assert.rejects(readFile(new File(['损坏'], '简历.docx')), /无法读取 Word/);
  await assert.rejects(readFile({ size: 12 * 1024 * 1024 + 1 }), /12 MB/);
  assert.throws(() => parseText('\u200b', '扫描件'), /未提取到文字/);
  assert.throws(() => parseText('字'.repeat(60001), '过长'), /6 万字/);
  assert.throws(
    () => parseText(`工作经历\n${'2022-2023 | 任职\n'.repeat(201)}`, '过多'),
    /200 条经历/,
  );
  assert.throws(() => parseText('工作经历\n工作\n技能\nJava\n'.repeat(101), '过多'), /200 个/);
});
