// Zigbee Wars game logic, on top of the db interface (net/firebaseDb.js or
// net/localDb.js). Players call a game an "ether" (each one is its own
// universe); the code and the database still say "game".
//
// Data layout. Each part is written separately, so that the database rules
// (zw/database.rules.json) can check who may write what:
//
//   games/<id>/meta     { visibility: 'public'|'private', name, host: uid, hostName,
//                       createdAt, keep }   written once, by the creator. keep: true =
//                       "keep it around forever" (until an admin deletes it); otherwise
//                       the ether is deleted when the last player still online leaves
//                       or disconnects (players who closed their tab don't count)
//   games/<id>/state    { status: 'playing'|'over', winner: uid }
//                       status only moves forward
//   games/<id>/players/<uid>  { name, joinedAt, alive, online, seat }   only you write
//                       yours; once dead, you stay dead
//   games/<id>/seats/<1..32>  uid   to join you claim a free seat (with your player
//                       entry, in one write): only 32 seats, so the cap holds
//   games/<id>/kills/<key>    { by, byName, victim, victimName, slot, at }
//                       only the victim records it
//   missiles/<id>/<key> { by: uid, slot, at }   in flight; `by` must be you, `at`
//                       the server's time
//   mag/<id>/<uid>      { n, t, k }  your magazine after your last shot (missile k)
//                       at server time t: the rules check it against the refill
//                       rate, and allow exactly one missile per write
//   lobby/<id>          { name, hostName, host, createdAt, count, status, keep }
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
// ALL other players. Each ship has a magazine of MAG_SIZE missiles that can be
// fired as fast as you like and refills one every REFILL_MS.
//
// Every target resolves each missile itself, because only it knows where its
// own ship is (nobody can peek at other ships): it shows the missile for
// WARNING_MS before it strikes, which is the chance to move out of the way. A
// hit player is out; the last one alive wins. Before the first kill, players
// just come and go; after it, the last one alive also wins when everyone else
// leaves or goes offline.

// A missile flies unseen for HIDDEN_MS, then is visible on the target's
// channel for WARNING_MS, then strikes.
export const HIDDEN_MS = 1000
export const WARNING_MS = 500

export const MAG_SIZE = 5
export const REFILL_MS = 1000

// THE player cap of one ether: the next one to try to join gets CONGESTION.
// Everything (UI, lobby, joining, the database rules) uses 32; if you change
// it, change "32" in zw/database.rules.json too.
export const MAX_PLAYERS = 32
export const CONGESTION = 'Maximum ether congestion reached, no more nodes can join the network.'

// If every other living player is offline this long, the last one online wins.
export const ABANDON_MS = 10000

// The shooter deletes its missile this long after firing.
export const MISSILE_TTL_MS = HIDDEN_MS + WARNING_MS + 3000

export const SLOTS = Array.from({ length: 16 }, (_, i) => i + 11) // 11..26

export const NAME_MAX = 40 // ether names
export const PLAYER_NAME_MAX = 24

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
  if (!g || g.visibility !== 'public' || g.status === 'over' || count >= MAX_PLAYERS || (count <= 0 && !g.keep)) {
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
  if (g.status === 'over') throw new Error('The battle in this ether is already over.')
  if (g.count >= MAX_PLAYERS) throw new Error(CONGESTION)

  // Claim a free seat together with the player entry. Only 32 seats exist,
  // and the rules refuse a taken one, so two can't squeeze into the last.
  for (let attempt = 0; ; attempt++) {
    const seat = Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1).find((s) => !g.seats[s])
    if (!seat) throw new Error(CONGESTION)
    try {
      if (db.mode === 'local' && (await db.get(`games/${id}/seats/${seat}`))) throw new Error('taken')
      await db.update({
        [`games/${id}/players/${db.uid}`]: { name: playerName, joinedAt: Date.now(), alive: true, online: true, seat },
        [`games/${id}/seats/${seat}`]: db.uid
      })
      break
    } catch (e) {
      if (attempt >= 5) throw e
      g = flatten(await db.get(`games/${id}`)) // someone took it: look again
      if (g.status === 'over') throw new Error('The battle in this ether is already over.')
    }
  }
  const count = flatten(await db.get(`games/${id}`)).count
  await db.update(lobbyUpdate(id, g, count))
}

// Ends the battle if at most one player is left alive (the winner, or nobody).
async function settle(db, id) {
  const g = flatten(await db.get(`games/${id}`))
  if (!g || g.status !== 'playing') return
  const alive = playerList(g).filter((p) => p.alive)
  if (alive.length > 1) return
  await db.transaction(`games/${id}/state`, (s) => {
    if (!s) return s
    if (s.status !== 'playing') return
    return alive.length ? { status: 'over', winner: alive[0].uid } : { status: 'over' }
  })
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
