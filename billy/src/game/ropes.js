// Swinging ropes: Billy jumps onto one, hangs on (he sticks where he
// grabbed it), and jumps off again with a fresh press of jump. A room lists
// its ropes in world.js as
//
//   ropes: [{ col: 15, row: 2, length: 64, swing: 45, period: 180, phase: 0 }]
//
// The rope hangs from tile (col, row), a wall or a platform (a branch): from
// the middle of its bottom edge, or, for a platform, right under its plank.
// It is `length` px long, and swings `swing`
// degrees to each side of straight down, there and back once every `period`
// frames. `phase` (0–1, optional) is where in that cycle it starts: 0 is
// hanging straight down, moving right; 0.25 is far right. It's a pendulum on
// rails: Billy's weight doesn't change it, so its timing never changes.
//
// No DOM here. The player's side (grabbing, hanging, letting go) is in
// player.js; drawing is in engine.js.

import { TILE, PLATFORM } from './room.js'

// How thick a platform's plank is drawn (PLANK in sprites.js).
const PLANK_HEIGHT = 3

export const ROPE = {
  minGrab: 10,        // px below the anchor: he can't grab the rope higher up than this
  launchBoost: 0.6,   // share of the rope's sideways speed added to his jump off it
  maxAirSpeed: 2      // px per frame: the fastest a jump off a rope goes sideways
}

/** The room's ropes, at their starting positions. */
export function createRopes(room) {
  return (room.ropes ?? []).map(spec => {
    const period = spec.period ?? 180
    return {
      x: spec.col * TILE + TILE / 2,
      y: room.tileAt(spec.col, spec.row) === PLATFORM ? spec.row * TILE + PLANK_HEIGHT : (spec.row + 1) * TILE,
      length: spec.length,
      amplitude: (spec.swing * Math.PI) / 180,
      period,
      tick: Math.round((spec.phase ?? 0) * period)
    }
  })
}

export function updateRope(r) {
  r.tick++
}

function phaseAngle(r) {
  return (2 * Math.PI * r.tick) / r.period
}

/** The rope's angle from straight down, in radians (positive: swung right). */
export function ropeAngle(r) {
  return r.amplitude * Math.sin(phaseAngle(r))
}

/** The point `s` px down the rope from its anchor. */
export function ropePoint(r, s) {
  const a = ropeAngle(r)
  return { x: r.x + s * Math.sin(a), y: r.y + s * Math.cos(a) }
}

/** How fast the point `s` px down the rope moves, in px per frame. */
export function ropeVelocity(r, s) {
  const a = ropeAngle(r)
  const w = r.amplitude * ((2 * Math.PI) / r.period) * Math.cos(phaseAngle(r))
  return { x: s * Math.cos(a) * w, y: -s * Math.sin(a) * w }
}

/**
 * Where `box` ({ left, right, top, bottom }) touches rope `r`: the distance
 * from the anchor of the touching point closest to height `handY`, or null.
 */
export function ropeTouch(r, box, handY) {
  let best = null
  let bestDist = Infinity
  for (let s = ROPE.minGrab; s <= r.length; s++) {
    const p = ropePoint(r, s)
    if (p.x < box.left || p.x >= box.right || p.y < box.top || p.y >= box.bottom) continue
    const dist = Math.abs(p.y - handY)
    if (dist < bestDist) {
      best = s
      bestDist = dist
    }
  }
  return best
}
