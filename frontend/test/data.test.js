import test from 'node:test'
import assert from 'node:assert/strict'
import {create,parseBackup,parseText,reorder} from '../src/data.js'

test('restore content and styles under new ids',()=>{
  const original=create(true)
  const copy=parseBackup(JSON.stringify(original))
  assert.notEqual(copy.id,original.id)
  assert.notEqual(copy.sections[0].id,original.sections[0].id)
  assert.deepEqual(copy.basic,original.basic)
  assert.deepEqual(copy.style,original.style)
  assert.equal(copy.sections[1].items[1].text,original.sections[1].items[1].text)
})

test('reject external photo URLs and unknown templates',()=>{
  const doc=create()
  doc.basic.photo='https://example.com/pic.jpg'
  assert.throws(()=>parseBackup(JSON.stringify(doc)))
  doc.basic.photo=''
  doc.style.theme='missing'
  assert.throws(()=>parseBackup(JSON.stringify(doc)))
})

test('recognize contacts and headings in plain text',()=>{
  const doc=parseText('姓名：林知夏\nlin@example.com\n教育经历\n某大学\n工作经历\n某公司','简历')
  assert.equal(doc.basic.email,'lin@example.com')
  assert.equal(doc.basic.name,'林知夏')
  assert.equal(doc.sections[1].type,'education')
  assert.equal(doc.sections[2].items[0].text,'某公司')
  assert.throws(()=>parseText('  ','空白简历'))
})

test('moving sections preserves undo state',()=>{
  const a=[1,2,3]
  assert.deepEqual(reorder(a,0,2),[2,3,1])
  assert.deepEqual(a,[1,2,3])
})
