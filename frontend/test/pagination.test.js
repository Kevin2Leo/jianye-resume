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
