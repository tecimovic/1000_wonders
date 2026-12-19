// Path helpers for the local fake database (a JSON tree, Firebase-style paths).
const split = (path) => path.split('/').filter(Boolean)

export const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)))

export function getAt(tree, path) {
  let node = tree
  for (const k of split(path)) {
    if (node == null || typeof node !== 'object' || !Object.hasOwn(node, k)) return null
    node = node[k]
  }
  return node ?? null
}

// Firebase's server-value placeholders: { '.sv': 'timestamp' } becomes the
// current time (the local fake's "server" is the SharedWorker), and
// { '.sv': { increment: n } } the old value plus n.
function stamp(v, now, old) {
  if (v && typeof v === 'object') {
    if (v['.sv'] === 'timestamp') return now
    if (typeof v['.sv']?.increment === 'number') return (typeof old === 'number' ? old : 0) + v['.sv'].increment
    for (const k of Object.keys(v)) v[k] = stamp(v[k], now, old && typeof old === 'object' ? old[k] : undefined)
  }
  return v
}

export function setAt(tree, path, value) {
  value = stamp(clone(value), Date.now(), getAt(tree, path))
  const keys = split(path)
  let node = tree
  if (keys.some((k) => k === '__proto__' || k === 'constructor' || k === 'prototype')) return
  for (const k of keys.slice(0, -1)) {
    if (!Object.hasOwn(node, k) || node[k] == null || typeof node[k] !== 'object') node[k] = {}
    node = node[k]
  }
  const last = keys[keys.length - 1]
  if (value == null) delete node[last]
  else node[last] = clone(value)
}
