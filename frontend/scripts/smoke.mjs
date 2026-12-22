import assert from 'node:assert/strict'
import { createLibrary } from '../src/resumes.js'
import { parseBackup } from '../src/data.js'

// Only run against a disposable development database. No existing browser cookies are used.
const origin = new URL(process.argv[2] || 'http://127.0.0.1:5173')
assert.ok(['localhost', '127.0.0.1'].includes(origin.hostname))
let cookie
const send = globalThis.fetch
globalThis.fetch = async (path, options) => {
  const headers = new Headers(options?.headers)
  if (cookie) headers.set('cookie', cookie)
  const response = await send(new URL(path, origin), { ...options, headers })
  if (!response.ok) console.error(response.status, await response.clone().text())
  const next = response.headers.get('set-cookie')
  if (next) cookie = next.split(';')[0]
  return response
}

function start() {
  return createLibrary({ getItem: () => null, setItem: () => {} })
}
const first = start()
await first.sync()
assert.equal(first.snapshot().status, '已同步')
assert.ok(cookie)
const original = first.snapshot().docs[0]
assert.equal(original.basic.name, '林知夏')
for (const trash of [true, false]) {
  first.updateDocs(([doc]) => [{...doc, title:'集成测试 📝', note:'保存测试', trash}])
  await first.sync()
  const other = start()
  await other.sync()
  const state = other.snapshot()
  assert.equal(state.status, '已同步')
  assert.equal(state.docs.length, 1)
  assert.equal(state.docs[0].id, original.id)
  assert.equal(state.docs[0].title, '集成测试 📝')
  assert.equal(state.docs[0].trash, trash)
  assert.deepEqual(parseBackup(JSON.stringify(state.docs[0])).style, original.style)
  assert.equal(state.docs[0].sections[1].items[0].text, original.sections[1].items[0].text)
  await start().sync()
}
const isolated = start()
cookie = undefined
await isolated.sync()
assert.equal(isolated.snapshot().status, '已同步')
assert.notEqual(isolated.snapshot().docs[0].id, original.id)
console.log('PASS: create, update, trash, restore, refresh, export compatibility and isolation')
