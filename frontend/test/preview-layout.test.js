import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutRows } from '../src/preview-layout.js';

const options = { styleKey: 'wave', lineHeight: 20, hasHeader: false };
const paragraph = (key, text = key) => ({
  key,
  id: 'summary',
  paragraph: true,
  content: { text, bullet: false },
});

test('单段等高编辑只测量变化的块，复用分页片段并保留最新正文', () => {
  const rows = Array.from({ length: 300 }, (_, index) => paragraph(String(index)));
  const first = layoutRows(rows, options, () => 20, null);
  const changes = rows.map(({ key }) => paragraph(key));
  changes[42] = paragraph('42', '新的内容');
  const reads = [];
  const next = layoutRows(
    changes,
    options,
    (index) => {
      reads.push(index);
      return 20;
    },
    first,
  );
  assert.deepEqual(reads, [42]);
  assert.equal(next.pages, first.pages);
  assert.equal(next.rows[42].content.text, '新的内容');
  assert.equal(layoutRows(changes, options, assert.fail, next).pages, first.pages);
});

test('段落换行或调整项目符号后更新高度，模块换序、隐藏和重新显示时按键取值', () => {
  const rows = [paragraph('a'), paragraph('b')];
  const first = layoutRows(rows, options, (index) => (index === 0 ? 1000 : 40), null);
  const bullet = { ...rows[1], content: { text: 'b', bullet: true } };
  const next = layoutRows([rows[0], bullet], options, () => 60, first);
  assert.equal(next.pages.length, 2);
  const moved = layoutRows([bullet, rows[0]], options, assert.fail, next);
  assert.equal(moved.pages[0][0].height, 60);
  const hidden = layoutRows([bullet], options, assert.fail, moved);
  assert.equal(hidden.byKey.size, 1);
  const restored = layoutRows(
    [bullet, rows[0]],
    options,
    (index) => {
      assert.equal(index, 1);
      return 20;
    },
    hidden,
  );
  assert.equal(restored.pages[0][1].height, 20);
});

test('开头插入新段落只测量新内容，重复文本不混用有无项目符号的高度', () => {
  const first = layoutRows(
    [paragraph('0', '原文'), paragraph('1', '末段')],
    options,
    () => 20,
    null,
  );
  const rows = [
    paragraph('0', '插入'),
    paragraph('1', '原文'),
    paragraph('2', '末段'),
    { ...paragraph('3'), content: { text: '原文', bullet: true } },
    paragraph('4', '插入'),
  ];
  const reads = [];
  const next = layoutRows(
    rows,
    options,
    (index) => {
      reads.push(index);
      return index === 3 ? 60 : 40;
    },
    first,
  );
  assert.deepEqual(reads, [0, 3]);
  assert.deepEqual(
    next.rows.map(({ height }) => height),
    [40, 20, 20, 60, 40],
  );
});

test('页首和标题跟随规则变化时重排，即使测量高度不变', () => {
  const rows = [
    { key: 'basic', content: { basic: { name: '小林' } } },
    { key: 'title', content: { type: 'work', name: '工作经历' } },
    paragraph('text'),
  ];
  const first = layoutRows(rows, options, (index) => [1000, 30, 40][index], null);
  assert.equal(first.pages[0].length, 2);
  const changed = [rows[0], { ...rows[1], keep: true }, rows[2]];
  const next = layoutRows(changed, options, assert.fail, first);
  assert.equal(next.pages[0].length, 1);
  const header = layoutRows(changed, { ...options, hasHeader: true }, assert.fail, next);
  assert.equal(header.pages.length, 1);
});

test('更换模板、字体或行高后重新测量所有可见块', () => {
  const rows = [paragraph('a'), paragraph('b')];
  const first = layoutRows(rows, options, () => 20, null);
  for (const patch of [{ styleKey: 'center' }, { styleKey: 'wave:宋体' }, { lineHeight: 24 }]) {
    const reads = [];
    const next = layoutRows(
      rows,
      { ...options, ...patch },
      (index) => {
        reads.push(index);
        return 24;
      },
      first,
    );
    assert.deepEqual(reads, [0, 1]);
    assert.notEqual(first.pages, next.pages);
  }
});
