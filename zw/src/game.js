// Zigbee Wars game logic, on top of the db interface (net/firebaseDb.js or
// net/localDb.js). Players call a game an "ether" (each one is its own
// universe); the code and the database still say "game".
//
// Data layout. Each part is written separately, so that the database rules
// (zw/database.rules.json) can check who may write what:
//
//   games/<id>/meta     { visibility: 'public'|'private', name, host: uid, hostName,
//                       createdAt, keep }   written once, by the creator. name: "Ether N"
//                       (ETHER_NAME_PATTERN) unless an admin writes it; only an admin
//                       may rename an ether later (meta/name + lobby/<id>/name). keep: true =
//                       "keep it around forever" (until an admin deletes it); otherwise
//                       the ether is deleted when the last player still online leaves
//                       or disconnects (players who closed their tab don't count)
//   games/<id>/state    { status: 'playing'|'over', winner: uid }
//                       'over' = the last one standing is waiting for challengers:
//                       anyone joining or respawning reopens the battle
//   games/<id>/players/<uid>  { name, joinedAt, alive, online, seat }   only you write
//                       yours (dead players may respawn); players who went offline
//                       ("ghosts", e.g. closed their tab) are cleared out by whoever
//                       joins next, so they don't hold seats forever
//   games/<id>/seats/<1..32>  uid   to join you claim a free seat (with your player
//                       entry, in one write): only 32 seats, so the cap holds
//   games/<id>/kills/<key>    { by, byName, victim, victimName, slot, at }
//                       only the victim records it; pruned after KILL_FEED_KEEP_MS
//   missiles/<id>/<key> { by: uid, slot, at }   in flight; `by` must be you, `at`
//                       the server's time
//   mag/<id>/<uid>      { n, t, k }  your magazine after your last shot (missile k)
//                       at server time t: the rules check it against the refill
//                       rate, and allow exactly one missile per write
//   lobby/<id>          { name, hostName, host, createdAt, count, status, keep }
//                       name: always the ether's meta/name (rules check it)
//   ships/<id>/<uid>    slot number             only its owner can read it
//   online/<uid>        { name }                 who is on the site now ("Player N")
//   zigbeeWarsAdmin/stats/<ethers|kills|missiles>  { n, g, k }   etherverse statistics:
//                       n goes up by exactly 1, in the same write as the event it
//                       counts, and g (ether) / k (missile or kill key) point at that
//                       event: the rules check it's real and being written right now.
//                       Only an admin may reset n to 0. Survives a wipe.
//
// From 1 to MAX_PLAYERS players. The battle is on from the moment the ether is
// created: the creator can sit there alone, and others join whenever they
// like. No turns: everybody moves and fires at any
// time. A missile is fired on the shooter's own current channel and goes to
// ALL other players. Each ship has a magazine of MAX_MISSILE missiles that can
// be fired as fast as you like and reloads one every MISSILE_RELOAD_RATE ms.
//
// Every target resolves each missile itself, because only it knows where its
// own ship is (nobody can peek at other ships): it shows the missile for
// MISSILE_WARNING_MS before it strikes, which is the chance to move out of the way. A
// hit player is out; the last one alive wins. Before the first kill, players
// just come and go; after it, the last one alive also wins when everyone else
// leaves or goes offline.

// All the numbers (magazine, reload rate, missile timing, player cap, ...)
// live in config.js, which the database rules are generated from too.
// Re-exported here, so the components get everything game-related from one
// module.
import { isProfane } from './profanity.js'
import {
  MISSILE_HIDDEN_MS, MISSILE_WARNING_MS, MAX_PLAYERS, FIRST_CHANNEL, LAST_CHANNEL, KILL_FEED_KEEP_MS
} from './config.js'
export * from './config.js'

export const CONGESTION = 'Maximum ether congestion reached, no more nodes can join the network.'

// The shooter deletes its missile this long after firing.
export const MISSILE_TTL_MS = MISSILE_HIDDEN_MS + MISSILE_WARNING_MS + 3000

export const SLOTS = Array.from({ length: LAST_CHANNEL - FIRST_CHANNEL + 1 }, (_, i) => i + FIRST_CHANNEL)

// Ether ids are database keys we made: letters, digits, '-' and '_'. Anything
// else in ?ether= is refused, so a link can't point into other paths.
export const isEtherId = (id) => typeof id === 'string' && /^[-\w]{1,40}$/.test(id)

export const isSlot = (s) => Number.isInteger(s) && s >= SLOTS[0] && s <= SLOTS[SLOTS.length - 1]

// "<prefix> N" with the smallest N not in `names` (numbers get reused).
function firstFree(prefix, names) {
  const used = new Set(names)
  let n = 1
  while (used.has(`${prefix} ${n}`)) n++
  return `${prefix} ${n}`
}

// Default name of a public ether: "Ether N", N not used in the lobby now.
export const defaultRoomName = (lobby) =>
  firstFree('Ether', Object.values(lobby || {}).map((g) => g.name))

// A name as shown on screen: a rude one that got past the menu's filter (an
// old record, the console) shows up as REDACTED instead.
export const REDACTED = 'Redacted node'
export const shownName = (name, fallback = 'Someone') => (!name ? fallback : isProfane(name) ? REDACTED : name)

// Default player name: "Player N", N not used by anyone online right now.
export const defaultPlayerName = (online) =>
  firstFree('Player', Object.values(online || {}).map((p) => p.name))

// The game as the UI sees it: meta and state flattened in, plus players etc.
export function flatten(raw) {
  if (!raw?.meta) return null
  return {
    ...raw.meta,
    status: raw.state?.status || 'playing',
    winner: raw.state?.winner || null,
    count: Object.keys(raw.players || {}).length,
    seats: raw.seats || {},
    players: raw.players || {},
    kills: raw.kills || {}
  }
}

// The statistics counter bump that goes with an event (see the layout above).
const bump = (db, name, proof) => ({ [`zigbeeWarsAdmin/stats/${name}`]: { n: db.INCREMENT, ...proof } })

// Has anyone been blown up yet? Until then, leaving doesn't decide anything.
export const firstBlood = (g) => Object.keys(g?.kills || {}).length > 0

// Everything an ether is made of (outside zigbeeWarsAdmin), for deleting it.
// The ether itself goes last: on disconnect the paths are deleted one by one.
export const etherRemoval = (id) =>
  Object.fromEntries(['missiles', 'mag', 'ships', 'lobby', 'games'].map((p) => [`${p}/${id}`, null]))

// Would `uid` leaving (or disconnecting) delete this ether? Yes for an
// auto-delete ether when everybody else in it is offline (or gone).
export const lastOneOut = (g, uid) =>
  Boolean(g) && !g.keep && Object.entries(g.players || {}).every(([u, p]) => u === uid || p.online === false)

// Players in joining order: [{ uid, name, joinedAt, alive, online }].
export const playerList = (game) =>
  Object.entries(game?.players || {})
    .map(([uid, p]) => ({ uid, ...p }))
    .sort((a, b) => a.joinedAt - b.joinedAt)

// The lobby entry that matches the (flattened) game: listed while public and
// joinable (a kept-forever ether stays listed even when empty).
function lobbyUpdate(id, g, count) {
  if (!g || g.visibility !== 'public' || count >= MAX_PLAYERS || (count <= 0 && !g.keep)) {
    return { [`lobby/${id}`]: null }
  }
  const entry = { name: g.name, hostName: g.hostName, host: g.host, createdAt: g.createdAt, count, status: g.status }
  if (g.keep) entry.keep = true
  return { [`lobby/${id}`]: entry }
}

export async function createGame(db, visibility, name, playerName, keep = false) {
  const id = db.newKey('games')
  const now = Date.now()
  const meta = { visibility, host: db.uid, hostName: playerName, createdAt: now, keep: Boolean(keep) }
  if (visibility === 'public') meta.name = name
  await db.update({
    [`games/${id}/meta`]: meta,
    [`games/${id}/state`]: { status: 'playing' },
    [`games/${id}/players/${db.uid}`]: { name: playerName, joinedAt: now, alive: true, online: true, seat: 1 },
    [`games/${id}/seats/1`]: db.uid,
    ...lobbyUpdate(id, { ...meta, status: 'playing' }, 1),
    ...bump(db, 'ethers', { g: id })
  })
  return id
}

// Joins the game if needed, under `playerName`. Returns nothing, or throws a
// message (including CONGESTION when it's full).
export async function enterGame(db, id, playerName) {
  if (!isEtherId(id)) throw new Error('That is not a valid ether link.')
  let g = flatten(await db.get(`games/${id}`))
  // An empty auto-delete ether is gone (deleted, or about to be).
  if (!g || (!g.count && !g.keep)) throw new Error('This ether does not exist (any more).')
  if (g.players[db.uid]) {
    if (g.players[db.uid].name !== playerName) {
      await db.update({ [`games/${id}/players/${db.uid}/name`]: playerName })
    }
    return
  }
  // Claim a free seat together with the player entry. Only MAX_PLAYERS seats
  // exist, and the rules refuse a taken one, so two can't squeeze into the
  // last. Ghosts (players who went offline) are cleared out in the same
  // write, and their seats count as free.
  for (let attempt = 0; ; attempt++) {
    const ghosts = playerList(g).filter((p) => p.online === false)
    const ghostSeats = new Set(ghosts.map((p) => p.seat))
    const free = (s) => !g.seats[s] || ghostSeats.has(s)
    const seat = Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1).find(free)
    if (!seat) throw new Error(CONGESTION)
    try {
      if (db.mode === 'local' && (await db.get(`games/${id}/seats/${seat}`)) && !ghostSeats.has(seat)) throw new Error('taken')
      await db.update({
        ...Object.assign({}, ...ghosts.map((p) => evict(id, p))),
        [`games/${id}/players/${db.uid}`]: { name: playerName, joinedAt: Date.now(), alive: true, online: true, seat },
        [`games/${id}/seats/${seat}`]: db.uid
      })
      break
    } catch (e) {
      if (attempt >= 5) throw e
      g = flatten(await db.get(`games/${id}`)) // someone took it: look again
      if (!g) throw new Error('This ether does not exist (any more).')
    }
  }
  await reopen(db, id)
}

// Removes a player who went offline (a ghost): entry, seat, ship, magazine.
const evict = (id, p) => ({
  [`games/${id}/players/${p.uid}`]: null,
  [`games/${id}/seats/${p.seat}`]: null,
  [`ships/${id}/${p.uid}`]: null,
  [`mag/${id}/${p.uid}`]: null
})

// A finished battle (the winner waiting for challengers) is on again as soon
// as someone joins or respawns. Also brings the lobby entry up to date.
async function reopen(db, id) {
  await db.transaction(`games/${id}/state`, (s) => {
    if (!s) return s
    if (s.status !== 'over') return
    return { status: 'playing' }
  })
  const g = flatten(await db.get(`games/${id}`))
  if (g) await db.update(lobbyUpdate(id, g, g.count))
}

// A dead player flies again: back to life, battle on.
export async function respawn(db, id) {
  await db.update({ [`games/${id}/players/${db.uid}/alive`]: true })
  await reopen(db, id)
}

// Ends the battle if at most one player is left alive (the winner, or nobody).
async function settle(db, id) {
  const g = flatten(await db.get(`games/${id}`))
  if (!g || g.status !== 'playing') return
  const alive = playerList(g).filter((p) => p.alive)
  if (alive.length > 1) return
  const { committed } = await db.transaction(`games/${id}/state`, (s) => {
    if (!s) return s
    if (s.status !== 'playing') return
    return alive.length ? { status: 'over', winner: alive[0].uid } : { status: 'over' }
  })
  if (committed) await db.update(lobbyUpdate(id, { ...g, status: 'over' }, g.count))
}

// Leaving frees your seat. After the first kill, if only one player is left
// alive, they win. The last one out of an auto-delete ether deletes it.
export async function leaveGame(db, id) {
  const g = flatten(await db.get(`games/${id}`))
  const me = g?.players[db.uid]
  if (!me) return
  if (lastOneOut(g, db.uid)) {
    await db.update(etherRemoval(id))
    return
  }
  const rest = playerList(g).filter((p) => p.uid !== db.uid)
  if (g.status === 'playing' && firstBlood(g)) {
    const alive = rest.filter((p) => p.alive)
    if (alive.length <= 1) {
      await db.update({
        [`games/${id}/state`]: alive.length ? { status: 'over', winner: alive[0].uid } : { status: 'over' }
      })
      g.status = 'over'
    }
  }
  await db.update({
    ...lobbyUpdate(id, g, rest.length),
    [`games/${id}/players/${db.uid}`]: null,
    [`games/${id}/seats/${me.seat}`]: null,
    [`ships/${id}/${db.uid}`]: null,
    [`mag/${id}/${db.uid}`]: null
  })
}

// This player's ship slot in the game; placed at random the first time.
export async function ensureShip(db, id) {
  const path = `ships/${id}/${db.uid}`
  let slot = await db.get(path)
  if (!isSlot(slot)) {
    slot = SLOTS[Math.floor(Math.random() * SLOTS.length)]
    await db.update({ [path]: slot })
  }
  return slot
}

export async function moveShip(db, id, slot) {
  await db.update({ [`ships/${id}/${db.uid}`]: slot })
}

// Fires on `slot`, with `left` rounds left in the magazine afterwards. The
// rules check that against the refill rate (server time), so a cheater can't
// fire faster than the magazine allows. The shooter deletes the missile once
// every target has had time to resolve it.
export async function fire(db, id, slot, left) {
  const key = db.newKey(`missiles/${id}`)
  const path = `missiles/${id}/${key}`
  await db.update({
    [path]: { by: db.uid, slot, at: db.TIMESTAMP },
    [`mag/${id}/${db.uid}`]: { n: left, t: db.TIMESTAMP, k: key },
    ...bump(db, 'missiles', { g: id, k: key })
  })
  setTimeout(() => {
    try {
      db.update({ [path]: null }).catch(() => {})
    } catch {
      /* the connection is gone already */
    }
  }, MISSILE_TTL_MS)
}

// Called by a player whose ship was hit by `killer`'s missile on `slot`.
export async function die(db, id, killer, killerName, myName, slot) {
  const k = db.newKey(`games/${id}/kills`)
  await db.update({
    ...bump(db, 'kills', { g: id, k }),
    [`games/${id}/players/${db.uid}/alive`]: false,
    [`games/${id}/kills/${k}`]: {
      by: killer,
      byName: killerName,
      victim: db.uid,
      victimName: myName,
      slot,
      at: db.TIMESTAMP
    }
  })
  await settle(db, id)
  await pruneKills(db, id)
}

// Kills older than KILL_FEED_KEEP_MS go (the feed shows the latest few), so
// an ether that lives forever doesn't grow forever. A separate write, with a
// minute of margin for clock differences: if the rules disagree, nothing lost.
async function pruneKills(db, id) {
  const kills = (await db.get(`games/${id}/kills`)) || {}
  const cutoff = Date.now() - KILL_FEED_KEEP_MS - 60000
  const old = Object.keys(kills).filter((key) => kills[key]?.at < cutoff)
  if (old.length) await db.update(Object.fromEntries(old.map((key) => [`games/${id}/kills/${key}`, null]))).catch(() => {})
}

// After the first kill, everybody else still alive has been offline for
// ABANDON_MS: we win.
export async function claimVictory(db, id) {
  const g = flatten(await db.get(`games/${id}`))
  if (!g || g.status !== 'playing' || !g.players[db.uid]?.alive || !firstBlood(g)) return
  const others = playerList(g).filter((p) => p.uid !== db.uid && p.alive)
  if (!others.length || others.some((p) => p.online)) return
  await db.transaction(`games/${id}/state`, (s) => {
    if (!s) return s
    if (s.status !== 'playing') return
    return { status: 'over', winner: db.uid }
  })
}
