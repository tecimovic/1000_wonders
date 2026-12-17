// The local fake database: one JSON tree in a SharedWorker, shared by all tabs
// of this browser, so their writes can't overwrite each other (localStorage
// can't promise that across tabs). Lives in memory: gone when all tabs close.
import { getAt, setAt } from './tree.js'

const tree = {}
const ports = new Set()

function broadcast() {
  for (const p of ports) p.postMessage({ op: 'tree', tree })
}

self.onconnect = (e) => {
  const port = e.ports[0]
  ports.add(port)
  port.onmessage = ({ data: m }) => {
    if (m.op === 'update') {
      for (const [path, value] of Object.entries(m.updates)) setAt(tree, path, value)
      broadcast()
      port.postMessage({ id: m.id })
    } else if (m.op === 'get') {
      port.postMessage({ id: m.id, value: getAt(tree, m.path) })
    } else if (m.op === 'cas') {
      // Compare-and-set: write only if nobody changed the value meanwhile.
      const ok = JSON.stringify(getAt(tree, m.path)) === m.expected
      if (ok) {
        setAt(tree, m.path, m.value)
        broadcast()
      }
      port.postMessage({ id: m.id, ok })
    } else if (m.op === 'bye') {
      ports.delete(port)
    }
  }
  port.start()
  port.postMessage({ op: 'tree', tree })
}
