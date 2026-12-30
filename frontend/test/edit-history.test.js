import test from 'node:test';
import assert from 'node:assert/strict';
import { create } from '../src/data.js';
import { applyEdit, createEdit } from '../src/use-edit-history.js';

test('撤销和重做只还原本次编辑的字段，保留列表中新修改的备注', () => {
  const original = create(true);
  const basic = { ...original.basic, name: '新姓名' };
  const edit = createEdit(original, { basic });
  const changed = applyEdit(original, edit);
  assert.equal(changed.basic.name, '新姓名');

  const undone = applyEdit({ ...changed, note: '撤销前的备注' }, edit, true);
  assert.deepEqual(undone.basic, original.basic);
  assert.equal(undone.note, '撤销前的备注');

  const redone = applyEdit({ ...undone, note: '重做前的备注' }, edit);
  assert.deepEqual(redone.basic, basic);
  assert.equal(redone.note, '重做前的备注');
});

test('副本的编辑记录不能修改原件，也不能将原件加入保存队列', () => {
  const original = create(true);
  const copy = { ...original, id: create().id, title: '冲突副本' };
  const edit = createEdit(copy, { title: '继续编辑', sections: [] });
  const changed = applyEdit(copy, edit);
  assert.equal(changed.title, '继续编辑');
  assert.deepEqual(changed.sections, []);
  const undone = applyEdit(changed, edit, true);
  assert.equal(undone.title, copy.title);
  assert.deepEqual(undone.sections, copy.sections);
  assert.equal(applyEdit(original, edit, true), original);
  assert.equal(applyEdit(original, edit), original);
});
