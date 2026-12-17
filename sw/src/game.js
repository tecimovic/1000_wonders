// Zigbee Wars game logic, on top of the db interface (net/firebaseDb.js or
// net/localDb.js). Players call a game an "ether" (each one is its own
// universe); the code and the database still say "game". Data layout:
//
//   games/<id>     { visibility: 'public'|'private', name (public only),
//                    host: uid, hostName, createdAt,
//                    status: 'waiting'|'playing'|'over', winner: uid,
//                    players: { <uid>: { name, joinedAt, alive, online } },
//                    kills: { <key>: { by, byName, victim, victimName, slot, at } } }
//   missiles/<id>/<key>  { by: uid, slot, at }   // in flight (kept apart from
//                    the game so heavy fire doesn't slow down its transactions)
//   lobby/<id>     { name, hostName, host, createdAt, count, status }  // joinable public games
//   ships/<id>/<uid>   slot number             // private: only its owner can read it
//   online/<uid>   { name }                    // who is on the site now (for "Player N")
//
// Any number of players from 2 to MAX_PLAYERS. A game starts when the second
// one joins, and more can join while it's on. No turns: everybody moves and
// fires at any time. A missile is fired on the shooter's own current channel
// and goes to ALL other players. Each ship has a magazine of MAG_SIZE missiles
// that can be fired as fast as you like and refills by one every REFILL_MS
// (counted in the shooter's browser).
//
// Every target resolves each missile itself, because only it knows where its
// own ship is (nobody can peek at other ships): its browser shows the missile
// for WARNING_MS before it strikes, which is the chance to move out of the
// way. A hit player is out; the last one alive wins.

// A missile flies unseen for HIDDEN_MS, then is visible on the target's
// channel for WARNING_MS, then strikes.
export const HIDDEN_MS = 1000
export const WARNING_MS = 500

export const MAG_SIZE = 5
export const REFILL_MS = 1000

// THE player cap of one ether: the next one to try to join gets CONGESTION.
// Everything (UI, lobby, joining) reads it from here.
export const MAX_PLAYERS = 32
export const CONGESTION = 'Maximum ether congestion reached, no more nodes can join the network.'

// If every other living player is offline this long, the last one online wins.
export const ABANDON_MS = 10000

export const SLOTS = Array.from({ length: 16 }, (_, i) => i + 11) // 11..26

export const NAME_MAX = 40 // game names
export const PLAYER_NAME_MAX = 24

// "<prefix> N" with the smallest N not in `names` (numbers get reused).
function firstFree(prefix, names) {
  const used = new Set(names)
  let n = 1
  while (used.has(`${prefix} ${n}`)) n++
  return `${prefix} ${n}`
}

// Default name of a public ether (game): "Ether N", N not used in the lobby now.
export const defaultRoomName = (lobby) =>
  firstFree('Ether', Object.values(lobby || {}).map((g) => g.name))

// Default player name: "Player N", N not used by anyone online right now.
export const defaultPlayerName = (online) =>
  firstFree('Player', Object.values(online || {}).map((p) => p.name))

// Players in joining order: [{ uid, name, joinedAt, alive, online }].
export const playerList = (game) =>
  Object.entries(game?.players || {})
    .map(([uid, p]) => ({ uid, ...p }))
    .sort((a, b) => a.joinedAt - b.joinedAt)

const countOf = (game) => Object.keys(game?.players || {}).length

// The lobby entry that matches the game: listed while public and joinable.
function lobbyUpdate(id, g) {
  if (!g || g.visibility !== 'public' || g.status === 'over' || countOf(g) === 0 || countOf(g) >= MAX_PLAYERS) {
    return { [`lobby/${id}`]: null }
  }
  return {
    [`lobby/${id}`]: {
      name: g.name,
      hostName: g.hostName,
      host: g.host,
      createdAt: g.createdAt,
      count: countOf(g),
      status: g.status
    }
  }
}

export async function createGame(db, visibility, name, playerName) {
  const id = db.newKey('games')
  const now = Date.now()
  const game = {
    visibility,
    name: visibility === 'public' ? name : null,
    host: db.uid,
    hostName: playerName,
    createdAt: now,
    status: 'waiting',
    players: { [db.uid]: { name: playerName, joinedAt: now, alive: true } }
  }
  await db.update({ [`games/${id}`]: game, ...lobbyUpdate(id, game) })
  return id
}

// Joins the game if needed, under `playerName`. Returns the game, or throws
// a message (including CONGESTION when it's full).
export async function enterGame(db, id, playerName) {
  const game = await db.get(`games/${id}`)
  if (!game) throw new Error('This ether does not exist (any more).')
  if (game.players?.[db.uid]) {
    if (game.players[db.uid].name !== playerName) {
      await db.update({ [`games/${id}/players/${db.uid}/name`]: playerName })
    }
    return game
  }
  if (game.status === 'over') throw new Error('The battle in this ether is already over.')
  if (countOf(game) >= MAX_PLAYERS) throw new Error(CONGESTION)

  const res = await db.transaction(`games/${id}`, (g) => {
    if (!g) return g // Firebase may call this first with a stale null
    if (g.players?.[db.uid] || g.status === 'over' || countOf(g) >= MAX_PLAYERS) return
    g.players = { ...g.players, [db.uid]: { name: playerName, joinedAt: Date.now(), alive: true } }
    if (g.status === 'waiting' && countOf(g) >= 2) g.status = 'playing'
    return g
  })
  const g = res.value
  if (!g) throw new Error('This ether does not exist (any more).')
  if (!g.players?.[db.uid]) {
    throw new Error(g.status === 'over' ? 'The battle in this ether is already over.' : CONGESTION)
  }
  await db.update(lobbyUpdate(id, g))
  return g
}

// Leaving frees your slot. The last player out deletes the game; if only one
// player is left in a battle, they win.
export async function leaveGame(db, id) {
  const res = await db.transaction(`games/${id}`, (g) => {
    if (!g) return g
    if (!g.players?.[db.uid]) return
    delete g.players[db.uid]
    const rest = playerList(g)
    if (!rest.length) return null
    if (g.status === 'playing') {
      const alive = rest.filter((p) => p.alive)
      if (alive.length <= 1) {
        g.status = 'over'
        g.winner = alive[0]?.uid || null
      }
    }
    return g
  })
  const g = res.value
  await db.update({
    [`ships/${id}/${db.uid}`]: null,
    ...(g ? lobbyUpdate(id, g) : { [`lobby/${id}`]: null, [`missiles/${id}`]: null })
  })
}

// This player's ship slot in the game; placed at random the first time.
export async function ensureShip(db, id) {
  const path = `ships/${id}/${db.uid}`
  let slot = await db.get(path)
  if (slot == null) {
    slot = SLOTS[Math.floor(Math.random() * SLOTS.length)]
    await db.update({ [path]: slot })
  }
  return slot
}

export async function moveShip(db, id, slot) {
  await db.update({ [`ships/${id}/${db.uid}`]: slot })
}

// Fires on `slot`. The shooter removes the missile once every target has
// had time to resolve it.
export async function fire(db, id, slot) {
  const path = `missiles/${id}/${db.newKey(`missiles/${id}`)}`
  await db.update({ [path]: { by: db.uid, slot, at: Date.now() } })
  setTimeout(() => db.update({ [path]: null }).catch(() => {}), HIDDEN_MS + WARNING_MS + 3000)
}

// Called by a player whose ship was hit by `killer`'s missile on `slot`.
export async function die(db, id, killer, slot) {
  await db.transaction(`games/${id}`, (g) => {
    if (!g) return g
    const me = g.players?.[db.uid]
    if (!me?.alive || g.status !== 'playing') return
    me.alive = false
    g.kills = g.kills || {}
    g.kills[db.newKey(`games/${id}/kills`)] = {
      by: killer,
      byName: g.players[killer]?.name || 'Someone',
      victim: db.uid,
      victimName: me.name,
      slot,
      at: Date.now()
    }
    const alive = playerList(g).filter((p) => p.alive)
    if (alive.length === 1) {
      g.status = 'over'
      g.winner = alive[0].uid
    }
    return g
  })
}

// Everybody else still alive has been offline for ABANDON_MS: we win.
export async function claimVictory(db, id) {
  await db.transaction(`games/${id}`, (g) => {
    if (!g) return g
    if (g.status !== 'playing' || !g.players?.[db.uid]?.alive) return
    if (playerList(g).some((p) => p.uid !== db.uid && p.alive && p.online)) return
    g.status = 'over'
    g.winner = db.uid
    return g
  })
}
