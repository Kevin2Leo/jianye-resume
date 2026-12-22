import { create, uid } from './data.js'

const storageKey = 'jianye.library.v2'
const legacyKey = 'jianye.library.v1'

async function request(path = '', data) {
  const response = await fetch('/api/resumes' + path, {
    method: data ? 'PUT' : 'GET',
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(8000)
  })
  if (!response.ok) throw Object.assign(new Error('保存服务返回错误'), { status: response.status })
  return response.json()
}

export const api = {
  list: () => request(),
  read: id => request('/' + id),
  save: (document, baseRevision) => request('/' + document.id, {
    document: { ...document, trash: !!document.trash }, baseRevision
  })
}

export function readLibrary(storage) {
  const local = storage.getItem(storageKey)
  if (local) return JSON.parse(local)
  const legacy = storage.getItem(legacyKey)
  if (legacy) {
    const { docs, current, library } = JSON.parse(legacy)
    return { docs, current, library, migration: true, revisions: {}, pending: docs.map(d => d.id) }
  }
  return { docs: [], revisions: {}, pending: [] }
}

// The server index is authoritative for clean documents. Unsaved edits are never
// replaced by a fetch, including edits made while that fetch was in flight.
export function createLibrary(storage, server = api) {
  let state
  let writable = true
  try {
    state = readLibrary(storage)
  } catch {
    // Leave an unreadable snapshot untouched so it can still be recovered.
    writable = false
    state = { docs: [], revisions: {}, pending: [] }
  }
  let running = false
  let connected = false
  let timer
  const listeners = new Set()
  let snapshot = { ...state, status: '正在连接', localSaved: true }

  function publish(status) {
    let localSaved = writable
    if (writable) {
      try { storage.setItem(storageKey, JSON.stringify(state)) } catch { localSaved = false }
    }
    snapshot = { ...state, status, localSaved }
    listeners.forEach(fn => fn())
  }

  function updateDocs(transform) {
    const previous = state.docs
    const docs = transform(previous)
    const dirty = docs.filter(d => !previous.includes(d)).map(d => d.id)
    state = { ...state, docs, pending: [...new Set([...state.pending, ...dirty])] }
    publish(state.migration ? '仅保存在本机' : '正在保存')
    clearTimeout(timer)
    if (!state.migration) timer = setTimeout(sync, 550)
  }

  async function refresh() {
    const index = await server.list()
    const incoming = []
    for (const { id, revision } of index) {
      if (state.revisions[id] !== revision && !state.pending.includes(id)) incoming.push(await server.read(id))
    }
    const docs = new Map(state.docs.map(d => [d.id, d]))
    const revisions = { ...state.revisions }
    const pending = new Set(state.pending)
    for (const { document, revision } of incoming) {
      if (pending.has(document.id)) continue
      docs.set(document.id, document)
      revisions[document.id] = revision
    }
    // A cleared workspace cookie or an empty replacement database can lose the index.
    const ids = new Set(index.map(entry => entry.id))
    for (const id of docs.keys()) {
      if (!ids.has(id)) {
        revisions[id] = 0
        pending.add(id)
      }
    }
    state = { ...state, docs: [...docs.values()], revisions, pending: [...pending] }
    connected = true
  }

  function seed() {
    if (state.docs.length) return
    const sample = create(true)
    state = { ...state, docs: [sample], current: sample.id, pending: [sample.id] }
  }

  async function sync() {
    clearTimeout(timer)
    if (running) return
    if (state.migration) return publish('仅保存在本机')
    running = true
    publish('正在同步')
    try {
      if (!connected) await refresh()
      seed()
      const rejected = new Set()
      while (state.pending.some(id => !rejected.has(id))) {
        const id = state.pending.find(key => !rejected.has(key))
        const doc = state.docs.find(d => d.id === id)
        try {
          const { revision } = await server.save(doc, state.revisions[id] || 0)
          state.revisions = { ...state.revisions, [id]: revision }
          if (state.docs.includes(doc)) state.pending = state.pending.filter(key => key !== id)
        } catch (error) {
          if ([400, 413].includes(error.status)) {
            rejected.add(id)
            continue
          }
          if (error.status !== 409) throw error
          const remote = await server.read(id)
          const latest = state.docs.find(d => d.id === id)
          const copy = { ...latest, id: uid(), title: latest.title.slice(0,90) + '（冲突副本）', trash: false }
          state.docs = [copy, ...state.docs.map(d => d.id === id ? remote.document : d)]
          state.pending = [...state.pending.filter(key => key !== id), copy.id]
          state.revisions = { ...state.revisions, [id]: remote.revision }
          state.conflict = true
        }
        publish('正在同步')
      }
      publish(rejected.size ? '内容异常，未同步' : '已同步')
    } catch {
      connected = false
      seed()
      publish('离线，点击重试')
      clearTimeout(timer)
      timer = setTimeout(sync, 30000)
    } finally {
      running = false
    }
  }

  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    snapshot: () => snapshot,
    updateDocs,
    remember(current, library) {
      state = { ...state, current, library }
      publish(snapshot.status)
    },
    migrate() { state.migration = false; return sync() },
    acknowledge() { state.conflict = false; publish(snapshot.status) },
    sync,
    dispose() { clearTimeout(timer) }
  }
}
