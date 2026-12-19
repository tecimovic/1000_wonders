// A fake of firebaseDb.js for development without Firebase. The data lives in
// a SharedWorker (localWorker.js) shared by all tabs of this browser; each tab
// is a different player. Same interface as firebaseDb.js.
import { clone, getAt } from './tree.js'

export function connectLocal() {
  if (typeof SharedWorker === 'undefined') {
    throw new Error('local demo mode needs a desktop browser (SharedWorker), or configure Firebase.')
  }
  let uid = sessionStorage.getItem('zw-local-uid')
  if (!uid) {
    uid = 'local-' + Math.random().toString(36).slice(2, 10)
    sessionStorage.setItem('zw-local-uid', uid)
  }

  const port = new SharedWorker(new URL('./localWorker.js', import.meta.url), {
    type: 'module',
    name: 'zw-localdb'
  }).port
  let tree = {} // latest copy, pushed by the worker after every write
  const watchers = new Set()
  const pending = new Map()
  const onLeave = new Map() // path -> offValue, applied when the tab closes
  let seq = 0

  function notify() {
    for (const w of watchers) {
      const v = getAt(tree, w.path)
      const s = JSON.stringify(v)
      if (s !== w.last) {
        w.last = s
        w.cb(clone(v))
      }
    }
  }
  port.onmessage = ({ data }) => {
    if (data.op === 'tree') {
      tree = data.tree
      notify()
    } else {
      pending.get(data.id)?.(data)
      pending.delete(data.id)
    }
  }
  port.start()
  const call = (msg) =>
    new Promise((resolve) => {
      const id = ++seq
      pending.set(id, resolve)
      port.postMessage({ ...msg, id })
    })

  window.addEventListener('pagehide', () => {
    if (onLeave.size) port.postMessage({ op: 'update', updates: Object.fromEntries(onLeave) })
    port.postMessage({ op: 'bye' })
  })

  return {
    mode: 'local',
    uid,
    // Placeholder for "the server's clock", filled in by localWorker.js.
    TIMESTAMP: { '.sv': 'timestamp' },
    INCREMENT: { '.sv': { increment: 1 } },
    async get(path) {
      return (await call({ op: 'get', path })).value
    },
    async update(updates) {
      await call({ op: 'update', updates })
    },
    // Like Firebase: compute from the current value, retry if it changed.
    async transaction(path, fn) {
      for (;;) {
        const { value } = await call({ op: 'get', path })
        const next = fn(clone(value))
        if (next === undefined) return { committed: false, value }
        const { ok } = await call({ op: 'cas', path, expected: JSON.stringify(value), value: next })
        if (ok) return { committed: true, value: clone(next) }
      }
    },
    watch(path, cb) {
      const w = { path, cb, last: undefined }
      watchers.add(w)
      queueMicrotask(notify)
      return () => watchers.delete(w)
    },
    newKey() {
      return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
    },
    // No rules here, so the caller only arms it while it should run.
    onDisconnectUpdate(updates) {
      for (const [path, value] of Object.entries(updates)) onLeave.set(path, value)
      return () => Object.keys(updates).forEach((path) => onLeave.delete(path))
    },
    whileConnected(path, value, offValue = null) {
      call({ op: 'update', updates: { [path]: value } })
      onLeave.set(path, offValue)
      return () => onLeave.delete(path)
    }
  }
}
