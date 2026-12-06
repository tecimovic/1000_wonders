// Tunnels: the flights between areas. A tunnel is to an area what a door is
// to a room (see TUNNELS in world.js): Billy walks into a tunnel mouth (T
// in a room's map) and has to fly through it, flappy style: the tunnel
// scrolls from right to left, gravity pulls him down, and each fresh press
// of jump gives him a flying boost upwards. He doesn't fly by himself: a
// condor carries him through, holding him in its talons. The tunnel is a
// jungle: a canopy of leaves above (scorpions lurk in it), a swamp below
// (crocodiles and anacondas lurk in it), and the obstacles, in pairs with a
// gap between them to fly through: a spider dangling from the canopy on
// its thread, and a giant Venus flytrap with big thorns rising from the
// swamp. (In the code a pair is still a "pillar".) Touching any of it is a
// crash. Past the last pair is the far end of the tunnel, and he comes out
// in the other area.
//
// The screen is the room's size (COLS × ROWS tiles); Billy stays at one x
// and the course moves. No DOM here: drawing is in engine.js.

import { TILE, COLS, ROWS } from './room.js'

export const FLIGHT = {
  gravity: 0.1,        // px per frame²
  boost: -1.8,         // vertical speed right after a press of jump (rises ~16 px)
  maxFall: 3.2,
  scrollSpeed: 1,      // px per frame
  billyX: 56,          // Billy's x on screen (his sprite's left)
  pillarWidth: 2 * TILE,
  rockRows: 1,         // canopy and swamp: one tile each
  startDistance: 200,  // px from the start to the first pillar's left edge
  readyBob: 0.06       // while waiting for the first press, he bobs (rad per frame)
}

// The shapes of a pair's obstacles, in px within its pillarWidth (16):
// the spider's thread (a thin strand down the middle) and the spider at its
// end (the full width, just above the gap); the flytrap's head (the full
// width, just below the gap) and its stem (down to the swamp). Only these
// are deadly, so what you see is what bites.
export const OBSTACLE = { threadLeft: 7, threadRight: 9, spiderHeight: 10, trapHeight: 12, stemLeft: 5, stemRight: 11 }

// What killed him, by what he (or the condor) touched.
export const TUNNEL_CRASH_MESSAGES = {
  canopy: 'The condor flew into the canopy, and a scorpion said hello. Capybaras were not built for flying.',
  spider: 'A spider caught the condor, and the condor let go. Capybaras were not built for flying.',
  flytrap: 'A Venus flytrap snapped. Flytraps are not vegetarians.',
  swamp: 'Into the swamp. The crocodiles say thank you.'
}

// Where the condor is drawn, relative to Billy's top-left: its 24×12
// sprite sits above him, talons on his head (see CONDOR_ART in sprites.js).
export const CONDOR_OFFSET = { x: -8, y: -10 }

// What can crash, relative to Billy's 8×16 sprite (f.y is his top): Billy
// himself (a bit smaller than on foot) and the condor's body. The
// condor's wingtips, head and tail don't count, so a near miss stays a miss.
const HIT_BILLY = { left: 1, right: 7, top: 2, bottom: 15 }
const HIT_CONDOR = { left: -3, right: 9, top: -5, bottom: 0 }

// How deep (px) the gravestone sinks into the swamp (drawn over it).
const SWAMP_SINK = 4

const CEILING = FLIGHT.rockRows * TILE
const FLOOR = (ROWS - FLIGHT.rockRows) * TILE

/**
 * The pillars of a tunnel spec ({ pillars, spacing, gap, seed }): a list of
 * { x, gapTop, gapBottom } in course pixels, gaps snapped to whole tiles.
 * The course is seeded, so it's the same every time (it can be learned).
 * `gap` is the gap height in tiles; `spacing` px between pillar left edges.
 */
export function tunnelCourse(spec) {
  let seed = spec.seed ?? 1
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const gap = spec.gap ?? 6
  const minTop = FLIGHT.rockRows + 1
  const maxTop = ROWS - FLIGHT.rockRows - 1 - gap
  const maxStep = spec.maxStep ?? 4   // tiles the gap may move from one pillar to the next
  const pillars = []
  let top = Math.round((minTop + maxTop) / 2)
  for (let i = 0; i < (spec.pillars ?? 10); i++) {
    if (i > 0) {
      const lo = Math.max(minTop, top - maxStep)
      const hi = Math.min(maxTop, top + maxStep)
      top = lo + Math.floor(random() * (hi - lo + 1))
    }
    pillars.push({ x: FLIGHT.startDistance + i * (spec.spacing ?? 80), gapTop: top * TILE, gapBottom: (top + gap) * TILE })
  }
  return pillars
}

/**
 * A new flight through tunnel `spec`. Billy waits, hovering, until the first
 * press of jump ('ready'), then flies ('flying'). Phases after that:
 * 'crashed' (he touched rock; he falls to the floor or the pillar under him,
 * then `landed` is true), 'through' (he made it).
 *
 * `reversed`: flying the tunnel the other way (in from its side 1). The
 * same pillars come in the opposite order; the flight itself is computed
 * as always (left to right), and engine.js draws it mirrored, so on screen
 * it scrolls left to right with Billy and the condor facing left.
 */
export function createFlight(spec, { reversed = false } = {}) {
  const forward = tunnelCourse(spec)
  // Pillars are evenly spaced, so going back is the same x's with the gaps
  // in reverse order.
  const pillars = reversed
    ? forward.map((p, i) => ({ ...forward[forward.length - 1 - i], x: p.x }))
    : forward
  const last = pillars[pillars.length - 1]
  return {
    spec,
    reversed,
    pillars,
    // The far end: once the scroll gets here, he's out.
    length: last.x + FLIGHT.pillarWidth + 120,
    scroll: 0,
    // Billy and the condor together (y -10 to 16) in the middle.
    y: (CEILING + FLOOR) / 2 - 3,
    vy: 0,
    phase: 'ready',
    tick: 0,
    jumpHeld: true,     // a jump held when he walks in doesn't count as a press
    boostTick: -100,    // when the last boost was (for the puff of exhaust)
    passed: 0,          // pillars flown past
    landed: false,
    crashCause: null,   // 'canopy', 'spider', 'flytrap' or 'swamp' (TUNNEL_CRASH_MESSAGES)
    crashTick: null,    // when he crashed: the condor lets go and flies off
    crashY: null        // ... from where Billy was then

  }
}

function box(f, hit) {
  return { left: FLIGHT.billyX + hit.left, right: FLIGHT.billyX + hit.right, top: f.y + hit.top, bottom: f.y + hit.bottom }
}

/** The hitboxes on screen: Billy's and, while it carries him, the condor's. */
export function flightHitboxes(f) {
  return f.crashTick === null ? [box(f, HIT_BILLY), box(f, HIT_CONDOR)] : [box(f, HIT_BILLY)]
}

/** One box around all of flightHitboxes (for bots and the pillar count). */
export function flightHitbox(f) {
  const boxes = flightHitboxes(f)
  return {
    left: Math.min(...boxes.map(b => b.left)),
    right: Math.max(...boxes.map(b => b.right)),
    top: Math.min(...boxes.map(b => b.top)),
    bottom: Math.max(...boxes.map(b => b.bottom))
  }
}

/**
 * The deadly parts of pair `p` on screen: [{ left, right, top, bottom,
 * cause }] (cause: 'spider' or 'flytrap'), see OBSTACLE.
 */
export function obstacleRects(f, p) {
  const x = pillarScreenX(f, p)
  const o = OBSTACLE
  const spiderTop = p.gapTop - o.spiderHeight
  const trapBottom = p.gapBottom + o.trapHeight
  return [
    { left: x + o.threadLeft, right: x + o.threadRight, top: CEILING, bottom: spiderTop, cause: 'spider' },
    { left: x, right: x + FLIGHT.pillarWidth, top: spiderTop, bottom: p.gapTop, cause: 'spider' },
    { left: x, right: x + FLIGHT.pillarWidth, top: p.gapBottom, bottom: trapBottom, cause: 'flytrap' },
    { left: x + o.stemLeft, right: x + o.stemRight, top: trapBottom, bottom: FLOOR, cause: 'flytrap' }
  ].filter(r => r.bottom > r.top)
}

function overlaps(a, b) {
  return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom
}

/** What box `b` crashes into: 'canopy', 'swamp', 'spider', 'flytrap' or null. */
function crashCause(f, b) {
  if (b.top < CEILING) return 'canopy'
  if (b.bottom > FLOOR) return 'swamp'
  for (const p of f.pillars) {
    const hit = obstacleRects(f, p).find(r => overlaps(b, r))
    if (hit) return hit.cause
  }
  return null
}

/** Pillar `p`'s left edge on screen. */
export function pillarScreenX(f, p) {
  return p.x - f.scroll
}

function overlapsPillar(f, b, p) {
  const left = pillarScreenX(f, p)
  return b.right > left && b.left < left + FLIGHT.pillarWidth
}

/** One frame of the flight, reading `input` ({ jump }). */
export function updateFlight(f, input) {
  f.tick++
  const press = input.jump && !f.jumpHeld
  f.jumpHeld = input.jump

  if (f.phase === 'ready') {
    f.y += Math.sin(f.tick * FLIGHT.readyBob) * 0.3
    if (!press) return
    f.phase = 'flying'
  }

  if (f.phase === 'flying') {
    if (press) {
      f.vy = FLIGHT.boost
      f.boostTick = f.tick
    }
    f.vy = Math.min(f.vy + FLIGHT.gravity, FLIGHT.maxFall)
    f.y += f.vy
    f.scroll += FLIGHT.scrollSpeed
    const boxes = flightHitboxes(f)
    f.passed = f.pillars.filter(p => pillarScreenX(f, p) + FLIGHT.pillarWidth <= flightHitbox(f).left).length
    const cause = boxes.map(b => crashCause(f, b)).find(Boolean)
    if (cause) {
      f.phase = 'crashed'
      f.crashCause = cause
      f.crashTick = f.tick
      f.crashY = f.y
      f.vy = Math.max(f.vy, 0)
      // Back off out of the obstacle they flew into from the side, so he
      // falls beside it, not inside it.
      let back = 0
      for (const b of boxes) {
        for (const p of f.pillars) {
          for (const r of obstacleRects(f, p)) {
            if (overlaps(b, r) && b.left < r.left) back = Math.max(back, b.right - r.left)
          }
        }
      }
      f.scroll -= back
      f.y = Math.max(f.y, CEILING - HIT_BILLY.top)
    } else if (f.scroll >= f.length) {
      f.phase = 'through'
    }
    return
  }

  if (f.phase === 'crashed' && !f.landed) {
    // He drops into the swamp (sinking in a little), or onto the flytrap
    // below him.
    const b = box(f, HIT_BILLY)
    let ground = FLOOR + SWAMP_SINK
    for (const p of f.pillars) {
      if (overlapsPillar(f, b, p) && b.bottom <= p.gapBottom) ground = Math.min(ground, p.gapBottom)
    }
    f.vy = Math.min(f.vy + FLIGHT.gravity * 2, FLIGHT.maxFall)
    f.y += f.vy
    // His feet: the sprite's bottom (16 px), so the gravestone stands there.
    if (f.y + 16 >= ground) {
      f.y = ground - 16
      f.landed = true
    }
  }
}

/** Progress for the status line: { passed, total }. */
export function flightProgress(f) {
  return { passed: f.passed, total: f.pillars.length }
}

export const TUNNEL_SCREEN = { width: COLS * TILE, height: ROWS * TILE, ceiling: CEILING, floor: FLOOR }
