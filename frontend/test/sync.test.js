import test from 'node:test'
import assert from 'node:assert/strict'
import { create } from '../src/data.js'
import { createLibrary } from '../src/resumes.js'

function memory(initial = {}) {
  const values = new Map(Object.entries(initial))
  return { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }
}

function mockServer() {
  const rows = new Map()
  return {
    rows,
    list: async () => Array.from(rows, ([id, row]) => ({ id, revision: row.revision })),
    read: async id => rows.get(id),
    async save(document, baseRevision) {
      const current = rows.get(document.id)?.revision ?? 0
      if (current !== baseRevision) throw Object.assign(new Error(), {status: 409})
      rows.set(document.id, { document, revision: current + 1 })
      return {revision: current + 1}
    }
  }
}

async function withDocument(storage, server) {
  const lib = createLibrary(storage, server, 'first')
  await lib.sync()
  lib.updateDocs(() => [create(true)])
  await lib.sync()
  return lib
}

test('signed-in accounts cannot inherit anonymous snapshots', async () => {
  const old = JSON.stringify({ docs: [create(true)] })
  const storage = memory({'jianye.library.v1': old, 'jianye.library.v2': old})
  const server = mockServer()
  const lib = createLibrary(storage, server, 'first')
  await lib.sync()
  assert.equal(server.rows.size, 0)
  assert.equal(lib.snapshot().docs.length, 0)
  assert.equal(storage.getItem('jianye.library.v1'), old)
  assert.equal(storage.getItem('jianye.library.v2'), old)
})

test('only pending drafts are kept and they cannot switch accounts', async () => {
  const storage = memory()
  const a = await withDocument(storage, mockServer())
  assert.equal(JSON.parse(storage.getItem('jianye.drafts.v3.first')).docs.length, 0)
  a.updateDocs(([doc])=>[{...doc, title:'私有草稿'}])
  a.dispose()
  const b = createLibrary(storage, mockServer(), 'second')
  await b.sync()
  assert.equal(b.snapshot().docs.length, 0)
  assert.equal(createLibrary(storage, mockServer(), 'first').snapshot().docs[0].title,'私有草稿')
})

test('a rejected session stops queued writes instead of treating it as offline', async () => {
  const server = mockServer()
  let expired = 0
  let attempts = 0
  const lib = createLibrary(memory(), server, 'user', ()=>expired++)
  server.save = async () => {
    attempts++
    throw Object.assign(new Error(), {status:403})
  }
  lib.updateDocs(()=>[create()])
  await lib.sync()
  await lib.sync()
  assert.equal(expired, 1)
  assert.equal(attempts, 1)
})

test('offline changes including trash are retried on restart', async () => {
  const storage = memory()
  const server = mockServer()
  const lib = await withDocument(storage, server)
  lib.updateDocs(([doc]) => [{ ...doc, trash: true }])
  const save = server.save
  server.save = async () => { throw new Error('offline') }
  await lib.sync()
  assert.equal(lib.snapshot().pending.length, 1)
  lib.dispose()
  server.save = save
  const fresh = createLibrary(storage, server, 'first')
  await fresh.sync()
  const [row] = server.rows.values()
  assert.equal(row.document.trash, true)
  assert.equal(row.revision, 2)
})

test('editing during a save queues the latest revision', async () => {
  const server = mockServer()
  const lib = await withDocument(memory(), server)
  const save = server.save
  server.save = (doc, rev) => {
    if (rev === 1) lib.updateDocs(([d]) => [{...d, title:'最后修改'}])
    return save(doc, rev)
  }
  lib.updateDocs(([d]) => [{...d, title:'第一次修改'}])
  await lib.sync()
  lib.dispose()
  assert.equal([...server.rows.values()][0].document.title, '最后修改')
  assert.equal(lib.snapshot().pending.length, 0)
})

test('a stale writer creates a separate copy, preserving both revisions', async () => {
  const server = mockServer()
  const lib = await withDocument(memory(), server)
  const [local] = lib.snapshot().docs
  await server.save({...local, note:'远端'}, 1)
  lib.updateDocs(() => [{...local, note:'本地'}])
  await lib.sync()
  assert.equal(server.rows.size, 2)
  assert.equal(server.rows.get(local.id).document.note, '远端')
  assert.equal(lib.snapshot().docs[0].note, '本地')
  assert.equal(lib.snapshot().conflict, true)
})

test('an invalid document cannot block later saves', async () => {
  const server = mockServer()
  const lib = await withDocument(memory(), server)
  const save = server.save
  server.save = (doc, rev) => {
    if (doc.note === 'oversized') throw Object.assign(new Error(), {status: 413})
    return save(doc, rev)
  }
  const valid = create()
  lib.updateDocs(([first]) => [{ ...first, note: 'oversized' }, valid])
  await lib.sync()
  assert.equal(lib.snapshot().pending.length, 1)
  assert.ok(server.rows.has(valid.id))
  assert.equal(lib.snapshot().status, '内容异常，未同步')
})
