import { uid } from './data.js'

// The server index is authoritative for clean documents. Unsaved edits are never
// replaced by a fetch, including edits made while that fetch was in flight.
export function createLibrary(storage, server, accountId, onUnauthorized) {
  if (!accountId) throw new Error('需要登录')
  const storageKey = 'jianye.drafts.v3.' + accountId
  let state = { docs: [], revisions: {}, pending: [] }
  let writable = true
  try {
    const local = JSON.parse(storage.getItem(storageKey) || 'null')
    if (local?.accountId === accountId) state = local
  } catch {
    // Leave an unreadable snapshot untouched so it can still be recovered.
    writable = false
  }
  let running
  let disposed = false
  let connected = false
  let timer
  const listeners = new Set()
  let snapshot = { ...state, status: '正在连接', localSaved: true }

  function publish(status) {
    if (disposed) return
    let localSaved = writable
    if (writable) {
      // Keep only pending edits in the current tab. Always reload saved documents
      // from the authenticated API, never from the old shared anonymous snapshot.
      const docs = state.docs.filter(d => state.pending.includes(d.id))
      const revisions = Object.fromEntries(docs.map(d => [d.id, state.revisions[d.id] || 0]))
      try {
        storage.setItem(storageKey, JSON.stringify({ ...state, accountId, docs, revisions }))
      } catch { localSaved = false }
    }
    snapshot = { ...state, status, localSaved }
    listeners.forEach(fn => fn())
  }

  function updateDocs(transform) {
    if (disposed) return
    const previous = state.docs
    const docs = transform(previous)
    const dirty = docs.filter(d => !previous.includes(d)).map(d => d.id)
    state = { ...state, docs, pending: [...new Set([...state.pending, ...dirty])] }
    publish('正在保存')
    clearTimeout(timer)
    timer = setTimeout(sync, 550)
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
    state = { ...state, docs: [...docs.values()], revisions, pending: [...pending] }
    connected = true
  }

  function sync() {
    clearTimeout(timer)
    if (disposed) return
    running ??= synchronize().finally(() => { running = null })
    return running
  }

  async function synchronize() {
    publish('正在同步')
    try {
      if (!connected) await refresh()
      if (disposed) return
      const rejected = new Set()
      while (!disposed && state.pending.some(id => !rejected.has(id))) {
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
    } catch (error) {
      if (disposed) return
      if (error.status === 401 || error.status === 403) {
        dispose()
        onUnauthorized?.()
        return
      }
      connected = false
      publish('离线，点击重试')
      clearTimeout(timer)
      timer = setTimeout(sync, 30000)
    }
  }

  function dispose() {
    disposed = true
    clearTimeout(timer)
  }

  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    snapshot: () => snapshot,
    updateDocs,
    remember(current, library) {
      state = { ...state, current, library }
      publish(snapshot.status)
    },
    acknowledge() { state.conflict = false; publish(snapshot.status) },
    sync,
    dispose
  }
}
