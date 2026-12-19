// The fire pit's data and actions, on the db interface of net/ (Firebase or
// the local fake). Data layout (the rules in fp/rules/ enforce it):
//
//   men/<uid> = {
//     name:  1..NAME_MAX characters,
//     look:  { face, skin, hair, pattern, shirt, pants, hat }  (looks.js)
//     x, z:  where he stands, in meters, inside the world bounds (config.js)
//     seen:  server time of his last heartbeat (written === now)
//   }
//
// Only a man writes his own entry. It disappears when his connection drops
// (onDisconnect); if that never happens, he's a ghost after STALE_MS without
// a heartbeat, and anyone at the fire may remove him.
import { X_MAX, Z_MIN, Z_MAX, PIT_RADIUS, NAME_MAX, MOVE_SEND_MS, HEARTBEAT_MS, STALE_MS, MAX_SHOWN } from './config.js'
import { FACES, isLook } from './looks.js'

export * from './config.js'

export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
const round = (v) => Math.round(v * 100) / 100
const inBounds = (x, z) =>
  Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= X_MAX && z >= Z_MIN && z <= Z_MAX

export function isMan(m) {
  return Boolean(m) && typeof m === 'object' && typeof m.name === 'string' &&
    m.name.length >= 1 && m.name.length <= NAME_MAX && isLook(m.look) && inBounds(m.x, m.z)
}

export const isStale = (db, m) => typeof m.seen === 'number' && db.serverNow() - m.seen > STALE_MS

// Calls cb(Map uid → man) with every live, well-formed man.
export function watchMen(db, cb) {
  return db.watch('men', (all) => {
    const men = new Map()
    for (const [uid, m] of Object.entries(all || {})) {
      if (men.size >= MAX_SHOWN) break
      if (isMan(m) && !isStale(db, m)) men.set(uid, m)
    }
    cb(men, all || {})
  })
}

// Removes ghosts (men whose heartbeat stopped). Errors don't matter.
export function sweepGhosts(db, all) {
  for (const [uid, m] of Object.entries(all || {})) {
    if (uid !== db.uid && m && isStale(db, m)) db.update({ [`men/${uid}`]: null }).catch(() => {})
  }
}

// A spot on a ring around the fire, inside the bounds, as far from the
// other men (a Map uid → man) as a few random tries can find.
export function spawnPoint(others = new Map(), rng = Math.random) {
  let best = null
  for (let i = 0; i < 12; i++) {
    const a = rng() * Math.PI * 2
    const r = PIT_RADIUS + 1.4 + rng() * 1.5
    const x = round(Math.max(-X_MAX, Math.min(X_MAX, Math.cos(a) * r)))
    const z = round(Math.max(Z_MIN, Math.min(Z_MAX, Math.sin(a) * r)))
    let room = Infinity
    for (const m of others.values()) room = Math.min(room, Math.hypot(m.x - x, m.z - z))
    if (!best || room > best.room) best = { x, z, room }
  }
  return { x: best.x, z: best.z }
}

// Joins the fire. Returns a handle: { state, move(x, z), leave() }.
export async function join(db, { name, look }, at = spawnPoint()) {
  const path = `men/${db.uid}`
  const state = { name: cleanName(name) || FACES[look.face].name, look: { ...look }, x: at.x, z: at.z }
  const record = () => ({ ...state, look: { ...state.look }, seen: db.TIMESTAMP })
  await db.update({ [path]: record() })
  const stopPresence = db.presence(path, record)
  const beat = setInterval(() => db.update({ [`${path}/seen`]: db.TIMESTAMP }).catch(() => {}), HEARTBEAT_MS)

  // Position writes, at most one per MOVE_SEND_MS (the last one always goes).
  let timer = null
  let lastSent = 0
  let sent = { x: state.x, z: state.z }
  function flush() {
    timer = null
    lastSent = Date.now()
    if (state.x === sent.x && state.z === sent.z) return
    sent = { x: state.x, z: state.z }
    db.update({ [`${path}/x`]: state.x, [`${path}/z`]: state.z }).catch((e) => console.warn('fire pit: move failed', e))
  }

  return {
    state,
    move(x, z) {
      if (!inBounds(x, z)) return
      state.x = round(x)
      state.z = round(z)
      if (!timer) timer = setTimeout(flush, Math.max(0, MOVE_SEND_MS - (Date.now() - lastSent)))
    },
    async leave() {
      clearInterval(beat)
      clearTimeout(timer)
      await stopPresence()
    }
  }
}
