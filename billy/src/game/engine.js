// The game loop: a fixed 60 updates per second (independent of the screen's
// refresh rate), drawing to a canvas at the room's native resolution. The
// page scales the canvas up with crisp pixels.

import { TILE, COLS, ROWS, parseRoom, checkWorld } from './room.js'
import { ROOMS, DOORS } from './rooms.js'
import { createPlayer, createPlayerAtDoor, updatePlayer, hitbox } from './player.js'
import { createMonsters, updateMonster, monsterHitbox, deathMessage } from './monsters.js'
import { createObjects, objectHitbox, collectObject } from './objects.js'
import {
  billySprite, objectSprite, tileSprites, doorSprites,
  monsterSprites, deathSprite, DEATH_ANIMATION_FRAMES, DEATH_FRAME_OFFSET_X
} from './sprites.js'

export const WIDTH = COLS * TILE
export const HEIGHT = ROWS * TILE

const STEP_MS = 1000 / 60
// How long the gravestone stands alone before the "you died" screen.
const DEAD_PAUSE_FRAMES = 30
const NO_INPUT = { walk: 0, jump: false }

/**
 * Creates the game on `canvas`, reading the controls from `input` ({ walk,
 * jump }, see input.js). `onStatus` is called with { state, roomTitle,
 * roomDescription, roomNumber, roomCount, inventory, deathMessage } whenever
 * one of those changes. roomNumber counts from 1.
 * inventory is a list of object types (e.g. ['key'], see objects.js). deathMessage is the
 * message of the monster that killed Billy (null while he's alive). state is
 * one of:
 *   'playing'
 *   'dying'   touched a monster; the death animation is running
 *   'dead'    the animation is over (show "you died")
 *   'won'     Billy walked through an open door whose other side is the
 *             outside: he's free
 *
 * Walking through an open door loads the room on its other side, with the
 * inventory he has, and he comes out of the same door there (see DOORS in
 * rooms.js). Objects he picked up stay gone when he comes back to a room. restart() after a death replays the
 * current room the way he entered it (same door, inventory and picked-up
 * objects); after winning, it starts a new game.
 */
export function createGame(canvas, input, { onStatus = () => {} } = {}) {
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')

  let room, roomIndex, tiles, doorImages, monsterImage, player, monsters, objects, killer, state, frame, deathTick, inventory
  // Objects picked up so far: room id → indices into that room's `objects`.
  let taken
  // How Billy entered the current room, to replay it after a death:
  // { index, doorId, inventory, taken }.
  let entry
  let rafId = null
  let lastTime = 0
  let pending = 0

  function status() {
    onStatus({
      state,
      roomTitle: room.title,
      roomDescription: room.description,
      roomNumber: roomIndex + 1,
      roomCount: ROOMS.length,
      inventory: [...inventory],
      deathMessage: killer ? deathMessage(killer) : null
    })
  }

  /**
   * Loads room `index`, carrying `items`, with `pickedUp` (room id → object
   * indices) already gone. Billy comes in through door `doorId` (just
   * inside it), or at the room's start (S) if doorId is null.
   */
  function enterRoom(index, doorId, items, pickedUp) {
    entry = { index, doorId, inventory: [...items], taken: structuredClone(pickedUp) }
    roomIndex = index
    inventory = [...items]
    taken = structuredClone(pickedUp)
    room = parseRoom(ROOMS[index], DOORS)
    room.unlockDoors(inventory)
    tiles = tileSprites(room.colors)
    monsterImage = monsterSprites(room.colors)
    doorImages = doorSprites(room.colors)
    const door = doorId ? room.doors.find(d => d.id === doorId) : null
    player = door ? createPlayerAtDoor(room, door) : createPlayer(room)
    monsters = createMonsters(room)
    objects = createObjects(room)
    for (const i of taken[room.id] ?? []) objects[i].collected = true
    killer = null
    input.walk = 0
    state = 'playing'
    frame = 0
    deathTick = 0
    status()
  }

  function newGame() {
    enterRoom(0, null, [], {})
  }

  function restart() {
    if (state === 'won') newGame()
    else enterRoom(entry.index, entry.doorId, entry.inventory, entry.taken)
  }

  // Touching an object picks it up.
  function collectObjects() {
    const box = hitbox(player)
    objects.forEach((o, i) => {
      if (o.collected) return
      const ob = objectHitbox(o)
      if (box.right > ob.left && box.left < ob.right && box.bottom > ob.top && box.top < ob.bottom) {
        collectObject(o, { room, inventory })
        ;(taken[room.id] ??= []).push(i)
        status()
      }
    })
  }

  /** The open door Billy is walking through (his middle is inside it), or null. */
  function doorWalkedThrough() {
    const box = hitbox(player)
    const middle = (box.left + box.right) / 2
    return room.doors.find(d =>
      !d.locked &&
      middle >= d.col * TILE && middle < (d.col + 1) * TILE &&
      box.bottom > d.topRow * TILE && box.top < (d.bottomRow + 1) * TILE) ?? null
  }

  /** The monster Billy touches, or null. */
  function touchedMonster() {
    const box = hitbox(player)
    return monsters.find(m => {
      const mb = monsterHitbox(m)
      return box.right > mb.left && box.left < mb.right && box.bottom > mb.top && box.top < mb.bottom
    }) ?? null
  }

  function update() {
    frame++
    // Monsters keep going whatever Billy does, even after he's gone.
    for (const m of monsters) updateMonster(m, room)
    if (state === 'playing') {
      updatePlayer(player, input, room)
      // Walking into a wall stops him: he doesn't keep pushing against it.
      if (player.blocked) input.walk = 0
      killer = touchedMonster()
      if (killer) {
        state = 'dying'
        player.moveDir = 0
        status()
        return
      }
      collectObjects()
      const door = doorWalkedThrough()
      if (door?.to) {
        enterRoom(ROOMS.findIndex(r => r.id === door.to), door.id, inventory, taken)
      } else if (door) {
        state = 'won'
        input.walk = 0
        status()
      }
    } else if (state === 'dying') {
      // If he died in mid-air, he drops to the ground first, then the
      // gravestone animation plays where he lands.
      if (!player.onGround) {
        updatePlayer(player, NO_INPUT, room)
        return
      }
      deathTick++
      if (deathTick >= DEATH_ANIMATION_FRAMES + DEAD_PAUSE_FRAMES) {
        state = 'dead'
        status()
      }
    }
  }

  function draw() {
    ctx.fillStyle = room.colors.background
    ctx.fillRect(0, 0, WIDTH, HEIGHT)

    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const img = tiles[room.tiles[row][col]]
        if (img) ctx.drawImage(img, col * TILE, row * TILE)
      }
    }

    for (const o of objects) {
      if (!o.collected) ctx.drawImage(objectSprite(o, frame), Math.round(o.x), Math.round(o.y))
    }

    // Doors sit in walls: brick behind (it shows at the arch's corners).
    for (const d of room.doors) {
      for (let row = d.topRow; row <= d.bottomRow; row++) ctx.drawImage(tiles['#'], d.col * TILE, row * TILE)
      ctx.drawImage(d.locked ? doorImages.locked : doorImages.open, d.col * TILE, d.topRow * TILE)
    }

    for (const m of monsters) {
      ctx.drawImage(monsterImage(m), Math.round(m.x), Math.round(m.y))
    }

    const x = Math.round(player.x)
    const y = Math.round(player.y)
    if (state === 'dying' || state === 'dead') {
      const img = player.onGround ? deathSprite(player.facing, deathTick) : billySprite(player)
      ctx.drawImage(img, player.onGround ? x - DEATH_FRAME_OFFSET_X : x, y)
    } else {
      ctx.drawImage(billySprite(player), x, y)
    }
  }

  function loop(time) {
    // Cap the catch-up after a stall (e.g. a background tab) at a few frames.
    pending += Math.min(time - lastTime, STEP_MS * 5)
    lastTime = time
    while (pending >= STEP_MS) {
      update()
      pending -= STEP_MS
    }
    draw()
    rafId = requestAnimationFrame(loop)
  }

  checkWorld(ROOMS, DOORS)
  newGame()

  return {
    start() {
      if (rafId !== null) return
      lastTime = performance.now()
      pending = 0
      rafId = requestAnimationFrame(loop)
    },
    stop() {
      if (rafId !== null) cancelAnimationFrame(rafId)
      rafId = null
    },
    restart
  }
}
