// Billy's movement. Old-school platformer rules:
//
// - On the ground he walks left or right at a constant speed. One press of
//   left or right sets him walking that way, and he keeps going on his own
//   until he's told to stop (down) or walks into a wall.
// - A jump always follows the same arc. Its direction is fixed at take-off
//   (left, right or straight up): there's no steering in mid-air.
// - Walking off a ledge drops him straight down.
// - Hitting a wall in mid-air stops the sideways motion; he drops on down.
// - Holding jump jumps again as soon as he lands.
// - In mid-air he grabs any swinging rope he touches (see ropes.js) and
//   hangs on where he grabbed it, swinging along. Left/right turn him
//   around; a fresh press of jump jumps off it that way, faster if the rope
//   swings that way too. He can't grab the rope he just left before landing.
//
// Positions are in pixels; x, y is the top-left of his 8×16 sprite. One
// update is one frame at 60 fps.

import { TILE } from './room.js'
import { ROPE, ropePoint, ropeVelocity, ropeTouch } from './ropes.js'

export const PHYSICS = {
  walkSpeed: 0.8,   // px per frame
  jumpSpeed: 3.8,   // initial upward speed, px per frame
  gravity: 0.2,     // px per frame², added to the vertical speed each frame
  maxFall: 4        // terminal falling speed, px per frame (keep it < TILE)
}

export const PLAYER_WIDTH = 8
export const PLAYER_HEIGHT = 16

// The part of the sprite that collides: narrower than the sprite, so he can
// stand right at a platform's edge the way it looks like he should.
const HIT_LEFT = 1
const HIT_WIDTH = 6

const EPS = 0.001

// Where his front paws are on the hanging sprite (facing right; mirrored,
// the paws are at x = 0): the point that sticks to the rope.
const HAND_X = 7
const HAND_Y = 7

export function createPlayer(room) {
  return {
    x: room.start.col * TILE,
    y: (room.start.row + 1) * TILE - PLAYER_HEIGHT,
    vy: 0,
    onGround: true,
    moveDir: 0,      // -1, 0, 1: walking direction, or the direction of the current jump/fall
    facing: 1,       // -1 left, 1 right
    walkTick: 0,     // drives the walking animation
    blocked: false,  // true when he walked into a wall on the ground this frame
    airSpeed: PHYSICS.walkSpeed,  // sideways speed of the current jump
    rope: null,      // while hanging: { index, along } (rope index, px below its anchor)
    lastRope: null,  // the rope he jumped off; he can't grab it again before landing
    jumpHeld: false  // whether jump was held last frame (letting go needs a fresh press)
  }
}

/**
 * The player standing just inside `door` (see room.js), on the floor of its
 * bottom tile, facing into the room: where he appears after coming in
 * through it. Doors in the left half of the room are taken to be in the left
 * wall, the others in the right wall.
 */
export function createPlayerAtDoor(room, door) {
  const p = createPlayer(room)
  const inLeftWall = door.col < room.tiles[0].length / 2
  p.x = inLeftWall ? (door.col + 1) * TILE : door.col * TILE - PLAYER_WIDTH
  p.y = (door.bottomRow + 1) * TILE - PLAYER_HEIGHT
  p.facing = inLeftWall ? 1 : -1
  return p
}

/** The player's collision box, in pixels. */
export function hitbox(p) {
  return { left: p.x + HIT_LEFT, right: p.x + HIT_LEFT + HIT_WIDTH, top: p.y, bottom: p.y + PLAYER_HEIGHT }
}

function colsOf(x) {
  const left = x + HIT_LEFT
  return [Math.floor(left / TILE), Math.floor((left + HIT_WIDTH - EPS) / TILE)]
}

function hitsWall(room, x, y) {
  const [c0, c1] = colsOf(x)
  const r0 = Math.floor(y / TILE)
  const r1 = Math.floor((y + PLAYER_HEIGHT - EPS) / TILE)
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (room.isSolid(c, r)) return true
    }
  }
  return false
}

function supportedAt(room, x, row) {
  const [c0, c1] = colsOf(x)
  for (let c = c0; c <= c1; c++) {
    if (room.canStandOn(c, row)) return true
  }
  return false
}

/** Puts his paws on his rope's grab point. Lets go if that's inside a wall. */
function hangOn(p, room, ropes) {
  const pt = ropePoint(ropes[p.rope.index], p.rope.along)
  const x = pt.x - (p.facing > 0 ? HAND_X : 0)
  const y = pt.y - HAND_Y
  if (hitsWall(room, x, y)) {
    letGo(p)
    return
  }
  p.x = x
  p.y = y
}

/** Drops off the rope (no jump): straight down. */
export function letGo(p) {
  if (!p.rope) return
  p.lastRope = p.rope.index
  p.rope = null
  p.vy = 0
  p.moveDir = 0
}

function grabRope(p, ropes) {
  const box = hitbox(p)
  for (let i = 0; i < ropes.length; i++) {
    if (i === p.lastRope) continue
    const along = ropeTouch(ropes[i], box, p.y + HAND_Y)
    if (along !== null) {
      p.rope = { index: i, along }
      p.vy = 0
      p.moveDir = 0
      return true
    }
  }
  return false
}

function updateOnRope(p, input, room, ropes) {
  if (input.walk) p.facing = input.walk
  if (input.jump && !p.jumpHeld) {
    // Jump off, the way he faces, with some of the rope's swing.
    const swing = ropeVelocity(ropes[p.rope.index], p.rope.along).x * p.facing
    p.airSpeed = Math.min(ROPE.maxAirSpeed, PHYSICS.walkSpeed + Math.max(0, swing) * ROPE.launchBoost)
    p.lastRope = p.rope.index
    p.rope = null
    p.moveDir = p.facing
    p.vy = -PHYSICS.jumpSpeed
    return
  }
  hangOn(p, room, ropes)
}

/**
 * Advances the player by one frame. `input` is { walk, jump }: walk is the
 * direction he's been told to walk (-1, 0, 1), jump whether jump is held.
 * `ropes` are the room's ropes (ropes.js), already moved for this frame.
 */
export function updatePlayer(p, input, room, ropes = []) {
  p.blocked = false
  if (p.rope) {
    p.walkTick = 0
    updateOnRope(p, input, room, ropes)
    p.jumpHeld = input.jump
    return
  }
  updateFree(p, input, room, ropes)
  p.jumpHeld = input.jump
}

function updateFree(p, input, room, ropes) {
  const dir = input.walk

  if (p.onGround) {
    p.moveDir = dir
    if (dir) p.facing = dir
    p.airSpeed = PHYSICS.walkSpeed
    if (input.jump) {
      p.vy = -PHYSICS.jumpSpeed
      p.onGround = false
    }
  }

  // ── Horizontal ──
  if (p.moveDir) {
    const nx = p.x + p.moveDir * (p.onGround ? PHYSICS.walkSpeed : p.airSpeed)
    if (!hitsWall(room, nx, p.y)) {
      p.x = nx
    } else {
      // Snap flush against the wall.
      if (p.moveDir > 0) {
        p.x = Math.floor((nx + HIT_LEFT + HIT_WIDTH) / TILE) * TILE - HIT_LEFT - HIT_WIDTH
      } else {
        p.x = (Math.floor((nx + HIT_LEFT) / TILE) + 1) * TILE - HIT_LEFT
      }
      if (p.onGround) p.blocked = true
      else p.moveDir = 0
    }
  }

  // ── Vertical ──
  if (p.onGround) {
    const footRow = Math.round((p.y + PLAYER_HEIGHT) / TILE)
    if (!supportedAt(room, p.x, footRow)) {
      // Walked off a ledge: fall straight down.
      p.onGround = false
      p.vy = 0
      p.moveDir = 0
    }
  }

  if (!p.onGround) {
    p.vy = Math.min(p.vy + PHYSICS.gravity, PHYSICS.maxFall)
    let ny = p.y + p.vy

    if (p.vy > 0) {
      // Falling: land on the first wall or platform top crossed this frame.
      // Platforms only catch him if his feet were above them before.
      const oldBottom = p.y + PLAYER_HEIGHT
      const newBottom = ny + PLAYER_HEIGHT
      for (let r = Math.ceil(oldBottom / TILE - EPS); r * TILE <= newBottom; r++) {
        if (supportedAt(room, p.x, r)) {
          ny = r * TILE - PLAYER_HEIGHT
          p.vy = 0
          p.onGround = true
          p.lastRope = null
          break
        }
      }
    } else if (p.vy < 0) {
      // Rising: bump his head on walls (platforms let him through).
      const headRow = Math.floor(ny / TILE)
      const [c0, c1] = colsOf(p.x)
      for (let c = c0; c <= c1; c++) {
        if (room.isSolid(c, headRow)) {
          ny = (headRow + 1) * TILE
          p.vy = 0
          break
        }
      }
    }
    p.y = ny
    if (!p.onGround && grabRope(p, ropes)) hangOn(p, room, ropes)
  }

  p.walkTick = p.onGround && p.moveDir ? p.walkTick + 1 : 0
}
