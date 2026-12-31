import test from 'node:test';
import assert from 'node:assert/strict';
import { paginate } from '../src/pagination.js';

test('空白简历保留一页，无页首时第一面也预留上下边距', () => {
  assert.deepEqual(paginate([], 20, false), [[]]);
  const rows = [{ paragraph: true, height: 1080 }];
  assert.equal(paginate(rows, 20, true).length, 1);
  assert.equal(paginate(rows, 20, false)[0][0].height, 1040);
});

test('连续的模块标题和条目标题随正文前两行换页', () => {
  const rows = [
    { height: 970 },
    { height: 30, keep: true },
    { height: 20, keep: true },
    { height: 60, paragraph: true },
  ];
  const pages = paginate(rows, 20, false);
  assert.deepEqual(
    pages.map((page) => page.map((fragment) => fragment.index)),
    [[0], [1, 2, 3]],
  );
});

test('长段落沿整行跨页且不丢失正文', () => {
  const pages = paginate([{ height: 2480, paragraph: true }], 20, false);
  assert.deepEqual(
    pages.flat().map(({ height, offset }) => [height, offset]),
    [
      [1040, 0],
      [1040, 1040],
      [400, 2080],
    ],
  );
  assert.equal(paginate([{ height: 1050.005 }], 20, false).length, 1);
  assert.throws(() => paginate([{ height: 3000, paragraph: true }], 0, false), RangeError);
});

test('三行短段落与连续标题整体移动，不能给下页只留一行', () => {
  const rows = [
    { height: 960 },
    { height: 30, keep: true },
    { height: 20, keep: true },
    { height: 60, paragraph: true },
  ];
  const pages = paginate(rows, 20, false);
  assert.deepEqual(
    pages.map((page) => page.map(({ index }) => index)),
    [[0], [1, 2, 3]],
  );
  assert.equal(paginate(rows, 20, true).length, 1);
  assert.equal(paginate([{ height: 1010 }, rows[3]], 20, false)[1][0].height, 60);
});

test('长段落跨页后至少保留两行，四行即使能排下三行也均分为两行', () => {
  const paragraph = (height) => ({ height, paragraph: true });
  const pages = paginate([paragraph(2100)], 20, false);
  assert.deepEqual(
    pages.flat().map(({ height, offset }) => [height, offset]),
    [
      [1040, 0],
      [1020, 1040],
      [40, 2060],
    ],
  );
  const pair = paginate([{ height: 990 }, paragraph(80)], 20, false);
  assert.deepEqual(
    pair.flat().map(({ height }) => height),
    [990, 40, 40],
  );
});

test('标题后尽量保留同一条经历的两行要点，不连带下一条经历', () => {
  const point = { height: 20, paragraph: true, group: 'first' };
  const rows = [{ height: 1000 }, { height: 30, keep: true }, point];
  assert.equal(paginate([...rows, point], 20, false)[0].length, 1);
  assert.equal(paginate([...rows, { ...point, group: 'other' }], 20, false)[0].length, 3);
});

test('忽略零高度占位，超高块和浮点误差都不产生空白页', () => {
  assert.deepEqual(paginate([{ height: 0 }], 20, false), [[]]);
  const pages = paginate([{ height: 0 }, { height: 2100.005 }, { height: 0 }], 20, false);
  assert.deepEqual(
    pages.map((page) => page.length),
    [1, 1],
  );
  assert.equal(pages[1][0].offset, 1050);
  for (const height of [Number.NaN, Infinity, -1]) {
    assert.throws(() => paginate([{ height }], 20, false), RangeError);
  }
});

test('不同字号和行高下，跨页偏移连续，页面不溢出且每一行只出现一次', () => {
  for (const lineHeight of [14, 19, 27, 35, 44]) {
    const rows = Array.from({ length: 80 }, (_, index) => {
      if (index % 5 === 0) {
        return { height: 41.125, keep: true };
      }
      return { height: (1 + ((index * 17) % 99)) * lineHeight, paragraph: true };
    });
    const pages = paginate(rows, lineHeight, true);
    let cursor = 0;
    let consumed = 0;
    pages.forEach((page, pageIndex) => {
      assert.ok(page.length > 0);
      let used = 0;
      for (const { index, offset, height } of page) {
        assert.equal(index, cursor);
        assert.equal(offset, consumed);
        assert.ok(height > 0);
        if (rows[index].paragraph) {
          assert.equal(height % lineHeight, 0);
          if (offset || height < rows[index].height) {
            assert.ok(height >= 2 * lineHeight);
          }
        }
        used += height;
        consumed += height;
        if (consumed === rows[index].height) {
          consumed = 0;
          cursor += 1;
        }
      }
      assert.ok(used <= (pageIndex ? 1050 : 1086) + 0.01);
    });
    assert.equal(cursor, rows.length);
  }
});
