// The fire pit's data and actions, on the db interface of net/ (Firebase or
// the local fake). Data layout (the rules in fp/rules/ enforce it):
//
//   men/<uid> = {
//     name:  1..NAME_MAX characters,
//     look:  { face, skin, hair, pattern, shirt, pants, hat }  (looks.js)
//     x, z:  where he stands, in meters, inside the world bounds (config.js)
//     seen:  server time of his last heartbeat (written === now)
//     carry: 'box' or 'water' while he carries a cardboard box or a bucket (optional)
//     greet: { to, g, at }  his last greeting: to whom (a uid; his own =
//            talking to himself), which line (an index into GREETINGS), when
//     cigar: server time when he lit his cigar (optional; it burns CIGAR_MS,
//            and the rules refuse a second one while the first still burns)
//   }
//   fire/throws/<key> = { at, by, water? }  one cardboard box (or, with
//                                    water: true, a bucket of water) thrown
//                                    in: server time, and the man who threw it
//   fire/last/<uid>   = at           his last throw (for the cooldown)
//   fire/started      = at           when the fire was last lit (went from 0
//                                    to above 0), written with that throw
//   booze/drinks/<key> = { at, by, d } one drink: server time, the drinker,
//                                    and what (an index into DRINKS)
//   booze/last/<uid>   = at          his last drink (for the cooldown)
//   stats/<name>       = { n, k? }   counters that only grow, by exactly 1, in
//                                    the same write as what they count (bump):
//                                    joins, boxes, buckets, drinks, cigars; k is
//                                    the counted throw's / drink's key
//
// The general drunkenness is computed from the drinks (drunkLevel), like the
// fire's level: +DRUNK_STEP each, capped at DRUNK_MAX, minus DRUNK_MAX per
// DRUNK_DECAY_MS; drinks older than DRUNK_KEEP_MS may be deleted by anyone.
//
// The fire's level is computed from the throws (fireState), never stored:
// +FIRE_STEP per box, -FIRE_STEP per bucket, between 0 and FIRE_MAX, minus FIRE_MAX per FIRE_DECAY_MS,
// starting from "no fire" FIRE_KEEP_MS ago. Older throws (and fire/last
// entries just as old) may be deleted by anyone. fire/started is what keeps
// the start of a fire that has burned longer than that.
//
// Only a man writes his own entry. It disappears when his connection drops
// (onDisconnect); if that never happens, he's a ghost after STALE_MS without
// a heartbeat, and anyone at the fire may remove him.
import {
  X_MAX, Z_MIN, Z_MAX, PIT_RADIUS, NAME_MAX, MOVE_SEND_MS, HEARTBEAT_MS, STALE_MS, MAX_SHOWN,
  FIRE_MAX, FIRE_STEP, FIRE_DECAY_MS, FIRE_KEEP_MS, CIGAR_MS, CIGAR_STEPS, DRUNK_MAX, DRUNK_STEP, DRUNK_DECAY_MS, DRUNK_KEEP_MS
} from './config.js'
import { FACES, isLook } from './looks.js'
import { DRINKS } from './drinks.js'
import { isProfane } from './profanity.js'

export * from './config.js'
export { DRINKS } from './drinks.js'

export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
const round = (v) => Math.round(v * 100) / 100
const inBounds = (x, z) =>
  Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= X_MAX && z >= Z_MIN && z <= Z_MAX

export function isMan(m) {
  return Boolean(m) && typeof m === 'object' && typeof m.name === 'string' &&
    m.name.length >= 1 && m.name.length <= NAME_MAX && isLook(m.look) && inBounds(m.x, m.z) &&
    (m.carry === undefined || m.carry === 'box' || m.carry === 'water') &&
    (m.cigar === undefined || Number.isFinite(m.cigar))
}

// How much of a cigar lit at server time `at` is left at `now`, in steps:
// CIGAR_STEPS just lit, down to 1 in its last minute, 0 when it's gone (or
// there's no cigar).
export function cigarLeft(at, now) {
  if (!Number.isFinite(at)) return 0
  const gone = Math.floor((Math.max(0, now - at) / CIGAR_MS) * CIGAR_STEPS)
  return Math.max(0, CIGAR_STEPS - gone)
}

export const isStale = (db, m) => typeof m.seen === 'number' && db.serverNow() - m.seen > STALE_MS

// Calls cb(Map uid → man) with every live, well-formed man.
export function watchMen(db, cb) {
  return db.watch('men', (all) => {
    const men = new Map()
    for (const [uid, m] of Object.entries(all || {})) {
      if (men.size >= MAX_SHOWN) break
      // A name that got past the join card's filter (an old record, the
      // console) is shown as his face's name.
      if (isMan(m) && !isStale(db, m)) men.set(uid, isProfane(m.name) ? { ...m, name: FACES[m.look.face].name } : m)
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

// ── The fire ───────────────────────────────────────────────────────────────

// Well-formed throws, oldest first: [{ key, at, by }].
export function throwList(throws) {
  const list = []
  for (const [key, t] of Object.entries(throws || {})) {
    if (t && Number.isFinite(t.at) && typeof t.by === 'string') list.push({ key, at: t.at, by: t.by, water: t.water === true })
  }
  return list.sort((a, b) => a.at - b.at)
}

// The fire at server time `now`, from the throws (oldest first) and the
// stored fire/started: { level, since } (since: when it was lit, or null
// while it's out).
export function fireState(list, now, started = null) {
  const rate = FIRE_MAX / FIRE_DECAY_MS
  const from = now - FIRE_KEEP_MS
  let level = 0
  let t = from
  let since = null
  let relit = false // lit again after going out, inside the window: exact
  for (const t0 of list) {
    if (t0.at < from) continue // too old: the fold starts from "no fire"
    const at = Math.min(t0.at, now) // clocks never agree to the millisecond
    const before = Math.max(0, level - (at - t) * rate)
    t = at
    if (t0.water) {
      level = Math.max(0, before - FIRE_STEP)
      continue
    }
    if (before === 0) {
      relit = since !== null
      since = at
    }
    level = Math.min(FIRE_MAX, before + FIRE_STEP)
  }
  level = Math.max(0, level - (now - t) * rate)
  if (level === 0) return { level: 0, since: null }
  // Lit by the window's first throw: maybe it was burning before that, and
  // the stored start (written when it was lit) knows.
  if (!relit && Number.isFinite(started) && started <= since) since = started
  return { level, since }
}

export const fireLevel = (list, now) => fireState(list, now).level

export function watchFire(db, cb) {
  return db.watch('fire', (fire) => cb(fire || {}))
}

// Throws a cardboard box ('box') or a bucket of water ('water') on the fire
// (you must be at the fire). The rules refuse it within THROW_COOLDOWN_MS of
// your last throw. `lighting`: the fire is out, so this box starts it (and
// records when).
export function throwOnFire(db, what = 'box', lighting = false) {
  const key = db.newKey('fire/throws')
  const water = what === 'water'
  return db.update({
    [`fire/throws/${key}`]: water ? { at: db.TIMESTAMP, by: db.uid, water: true } : { at: db.TIMESTAMP, by: db.uid },
    [`fire/last/${db.uid}`]: db.TIMESTAMP,
    ...(lighting && !water ? { 'fire/started': db.TIMESTAMP } : {}),
    ...bump(db, water ? 'buckets' : 'boxes', key)
  })
}

// ── Statistics ─────────────────────────────────────────────────────────────

export const STATS = ['joins', 'boxes', 'buckets', 'drinks', 'cigars']

// The writes that count one more `name` (to go in the same update as the
// event; `key`: the throw's or drink's key, which the rules check).
export function bump(db, name, key) {
  return { [`stats/${name}/n`]: db.INCREMENT, ...(key ? { [`stats/${name}/k`]: key } : {}) }
}

// Calls cb({ joins, boxes, buckets, drinks, cigars }) with the counts.
export function watchStats(db, cb) {
  return db.watch('stats', (stats) => {
    const out = {}
    for (const name of STATS) {
      const n = stats?.[name]?.n
      out[name] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
    }
    cb(out)
  })
}

// Removes throws (and cooldown stamps) too old to matter. Errors don't matter.
export function sweepFire(db, fire) {
  sweepOld(db, 'fire', 'throws', fire, FIRE_KEEP_MS)
}

function sweepOld(db, root, events, data, keepMs) {
  const old = db.serverNow() - keepMs - 60 * 1000
  const updates = {}
  for (const [key, t] of Object.entries(data?.[events] || {})) if (t && t.at < old) updates[`${root}/${events}/${key}`] = null
  for (const [uid, at] of Object.entries(data?.last || {})) if (typeof at === 'number' && at < old) updates[`${root}/last/${uid}`] = null
  if (Object.keys(updates).length) db.update(updates).catch(() => {})
}

// ── Drinks ─────────────────────────────────────────────────────────────────

// Well-formed drinks, oldest first: [{ key, at, by, d }].
export function drinkList(drinks) {
  const list = []
  for (const [key, t] of Object.entries(drinks || {})) {
    if (t && Number.isFinite(t.at) && typeof t.by === 'string' && Number.isInteger(t.d) && t.d >= 0 && t.d < DRINKS.length)
      list.push({ key, at: t.at, by: t.by, d: t.d })
  }
  return list.sort((a, b) => a.at - b.at)
}

// The general drunkenness at server time `now`, from the drinks.
export function drunkLevel(list, now) {
  const rate = DRUNK_MAX / DRUNK_DECAY_MS
  let level = 0
  let t = now - DRUNK_KEEP_MS
  for (const t0 of list) {
    if (t0.at < t) continue
    const at = Math.min(t0.at, now)
    level = Math.min(DRUNK_MAX, Math.max(0, level - (at - t) * rate) + DRUNK_STEP)
    t = at
  }
  return Math.max(0, level - (now - t) * rate)
}

export function watchBooze(db, cb) {
  return db.watch('booze', (booze) => cb(booze || {}))
}

// Has a drink (you must be at the fire): d is what, an index into DRINKS.
// The rules refuse it within DRINK_COOLDOWN_MS of your last one.
export function drink(db, d = Math.floor(Math.random() * DRINKS.length)) {
  const key = db.newKey('booze/drinks')
  return db.update({
    [`booze/drinks/${key}`]: { at: db.TIMESTAMP, by: db.uid, d },
    [`booze/last/${db.uid}`]: db.TIMESTAMP,
    ...bump(db, 'drinks', key)
  })
}

export function sweepBooze(db, booze) {
  sweepOld(db, 'booze', 'drinks', booze, DRUNK_KEEP_MS)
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
  // (A burnt-out cigar is left out: the rules refuse one.)
  const record = () => {
    const r = { ...state, look: { ...state.look }, seen: db.TIMESTAMP }
    if (!cigarLeft(r.cigar, db.serverNow())) delete r.cigar
    return r
  }
  let cigarTimer = null
  // A new man counts as a join (the rules only count one who wasn't there:
  // if his old record is still around, e.g. after a reload, he just rejoins).
  try {
    await db.update({ [path]: record(), ...bump(db, 'joins') })
  } catch {
    await db.update({ [path]: record() })
  }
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
    // Shows (or stops showing) what he carries over his head, for everyone:
    // 'box', 'water' (a bucket), or nothing (null).
    carry(what) {
      if (what) state.carry = what
      else delete state.carry
      return db.update({ [`${path}/carry`]: what || null }).catch(() => {})
    },
    // Greets another man (uid `to`, line `g` of GREETINGS), or, with your
    // own uid, has a thought. Everyone sees it.
    greet(to, g = 0) {
      return db.update({ [`${path}/greet`]: { to, g, at: db.TIMESTAMP } }).catch(() => {})
    },
    // Lights a cigar (for everyone to see). Rejects with code 'two-cigars'
    // while the last one still burns: the rules would refuse it anyway.
    async light() {
      if (cigarLeft(state.cigar, db.serverNow())) throw Object.assign(new Error('One cigar at a time'), { code: 'two-cigars' })
      await db.update({ [`${path}/cigar`]: db.TIMESTAMP, ...bump(db, 'cigars') })
      state.cigar = await db.get(`${path}/cigar`)
      clearTimeout(cigarTimer)
      // Burnt out: take the stub away.
      cigarTimer = setTimeout(() => {
        delete state.cigar
        db.update({ [`${path}/cigar`]: null }).catch(() => {})
      }, Math.max(0, state.cigar + CIGAR_MS - db.serverNow()) + 1000)
    },
    move(x, z) {
      if (!inBounds(x, z)) return
      state.x = round(x)
      state.z = round(z)
      if (!timer) timer = setTimeout(flush, Math.max(0, MOVE_SEND_MS - (Date.now() - lastSent)))
    },
    async leave() {
      clearInterval(beat)
      clearTimeout(timer)
      clearTimeout(cigarTimer)
      await stopPresence()
    }
  }
}
