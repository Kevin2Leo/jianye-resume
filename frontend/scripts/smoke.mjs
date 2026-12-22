import assert from 'node:assert/strict'
import { createLibrary } from '../src/resumes.js'
import { create, parseBackup } from '../src/data.js'
import { getSession, resumeApi, signIn, signOut } from '../src/api.js'

// Two throwaway users on an isolated development server. Never use browser cookies.
const origin = new URL(process.argv[2] || 'http://127.0.0.1:5173')
assert.ok(['localhost', '127.0.0.1'].includes(origin.hostname))
const send = globalThis.fetch
let cookie
globalThis.fetch = async (path, options) => {
  const headers = new Headers(options?.headers)
  if (cookie) headers.set('cookie', cookie)
  const response = await send(new URL(path, origin), { ...options, headers })
  const next = response.headers.get('set-cookie')
  if (next) cookie = next.split(';')[0]
  return response
}

async function start(session) {
  const lib = createLibrary({getItem:()=>null, setItem:()=>{}}, resumeApi(session), session.user.id)
  await lib.sync()
  assert.equal(lib.snapshot().status, '已同步')
  return lib
}

const email = crypto.randomUUID() + '@example.org'
const password = crypto.randomUUID()
const a = await signIn(email, password, true)
assert.equal(a.user.email, email)
const first = await start(a)
assert.equal(first.snapshot().docs.length, 0)
const original = create(true)
first.updateDocs(()=>[original])
await first.sync()
for (const trash of [true, false]) {
  first.updateDocs(([doc]) => [{...doc, title:'集成测试 📝', note:'保存测试', trash}])
  await first.sync()
  const other = await start(a)
  const state = other.snapshot()
  assert.equal(state.docs.length, 1)
  assert.equal(state.docs[0].id, original.id)
  assert.equal(state.docs[0].title, '集成测试 📝')
  assert.equal(state.docs[0].trash, trash)
  assert.deepEqual(parseBackup(JSON.stringify(state.docs[0])).style, original.style)
  assert.equal(state.docs[0].sections[1].items[0].text, original.sections[1].items[0].text)
  await start(a)
}
await signOut(a)
assert.equal((await getSession()).user, null)
await assert.rejects(resumeApi(a).list(), {status:401})

const b = await signIn('other-' + email, crypto.randomUUID(), true)
assert.equal((await start(b)).snapshot().docs.length, 0)
await assert.rejects(resumeApi(b).read(original.id), {status:404})
await assert.rejects(resumeApi(b).save({...original, trash:true}, 3), {status:404})
await assert.rejects(resumeApi(b).save(original, 0), {status:404})
await assert.rejects(resumeApi(a).list(), {status:403})
await signOut(b)
const returning = await signIn(email, password)
const saved = await resumeApi(returning).read(original.id)
assert.equal(saved.document.trash, false)
assert.equal(saved.revision, 3)
await signOut(returning)
console.log('PASS: registration, sign-in, save, trash, restore, isolation, logout and sign-in again')
