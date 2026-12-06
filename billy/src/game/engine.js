// The game loop: a fixed 60 updates per second (independent of the screen's
// refresh rate), drawing to a canvas at the room's native resolution. The
// page scales the canvas up with crisp pixels.

import { TILE, COLS, ROWS, WATER, WATER_DEATH_MESSAGE, parseRoom, checkWorld } from './room.js'
import { AREAS, TUNNELS } from './world.js'
import { createPlayer, createPlayerAtDoor, updatePlayer, letGo, hitbox } from './player.js'
import { FLIGHT, TUNNEL_CRASH_MESSAGES, TUNNEL_SCREEN, CONDOR_OFFSET, OBSTACLE, createFlight, updateFlight, pillarScreenX } from './tunnel.js'
import { createRopes, updateRope, ropePoint } from './ropes.js'
import { createMonsters, updateMonster, monsterHitbox, deathMessage } from './monsters.js'
import { OBJECT_TYPES, createObjects, objectHitbox, collectObject } from './objects.js'
import {
  billySprite, objectSprite, tileSprites, doorSprites, giantParrotSprites, tunnelMouthSprite, condorSprite, carriedBillySprite, jungleSprites, JUNGLE_COLORS,
  monsterSprites, deathSprite, waterSprites, ROPE_COLORS, DEATH_ANIMATION_FRAMES, DEATH_FRAME_OFFSET_X
} from './sprites.js'

export const WIDTH = COLS * TILE
export const HEIGHT = ROWS * TILE

const STEP_MS = 1000 / 60
// How long the gravestone stands alone before the "you died" screen.
const DEAD_PAUSE_FRAMES = 30
const NO_INPUT = { walk: 0, jump: false }
// How far (px) his feet must sink into water before he drowns.
const WATER_GRACE = 3
// Water is drawn over Billy, a little see-through, so he sinks into it.
const WATER_ALPHA = 0.85
// The giant parrot door: how long its hop up takes, in frames.
const PARROT_HOP_FRAMES = 14
// How long the puff of a flying boost lasts, in frames.
const PUFF_FRAMES = 12
// How wide (px) the dithered edge of a tunnel's daylight is.
const LIGHT_FRINGE = 6
// Jungle tunnels: how far apart (px along the course) the background vines,
// the scorpions in the canopy and the beasts in the swamp are.
const VINE_SPACING = 40
const SCORPION_SPACING = 176
const SWAMP_LURKER_SPACING = 136

// Every room of the world, by id: { area, data, number } (number counts
// from 1 within its area).
const ROOM_INFO = new Map()
for (const area of AREAS) {
  area.rooms.forEach((data, i) => ROOM_INFO.set(data.id, { area, data, number: i + 1 }))
}

/**
 * Creates the game on `canvas`, reading the controls from `input` ({ walk,
 * jump }, see input.js). `onStatus` is called with { state, place,
 * placeId (the room's or tunnel's id), areaTitle, roomTitle, roomDescription, roomNumber, roomCount, inventory,
 * deathMessage, flight } whenever one of those changes. place is 'room' or
 * 'tunnel'. roomNumber counts from 1 within the area, roomCount is the
 * area's number of rooms. inventory is a list of object types (e.g.
 * ['key'], see objects.js). deathMessage is what killed Billy: the
 * monster's death message, the water's or the tunnel's (null while he's
 * alive). flight is null in a room, and { phase, passed, total } in a
 * tunnel (see tunnel.js). state is one of:
 *   'playing'
 *   'dying'   touched a monster, fell into water, or crashed in a tunnel;
 *             the death animation is running
 *   'dead'    the animation is over (show "you died")
 *   'won'     Billy walked through an open door whose other side is the
 *             outside: he's free
 *
 * Walking through an open door loads the room on its other side (same
 * area), with the inventory he has, and he comes out of the same door
 * there. Walking into a tunnel mouth starts the flight through that tunnel;
 * making it through loads the room at its other end (another area), and he
 * comes out of the tunnel's mouth there. Objects he picked up stay gone
 * when he comes back to a room, and doors he gave their key stay open.
 * restart() after a death replays the current room or tunnel the way he
 * entered it (same way in, same inventory, picked-up objects and opened
 * doors); after winning, it starts a new game.
 *
 * Progress: `onProgress(progress)` is called every time Billy dies, with
 * how he entered the room or tunnel he died in (a plain JSON-able object,
 * the same thing restart() replays), and with null when he wins. Passing
 * that object back as `progress` to a later createGame continues from
 * there; an unusable one (rooms renamed since, ...) starts a new game.
 * GameScreen.vue keeps it in the preferences (preferences.js).
 */
export function createGame(canvas, input, { onStatus = () => {}, progress = null, onProgress = () => {} } = {}) {
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')

  // place: 'room' or 'tunnel'. In a room: room, tiles, ..., player. In a
  // tunnel: tunnel (its spec), tunnelSide (the side he went in by), flight.
  let place, room, roomInfo, tiles, water, doorImages, monsterImage, player, monsters, ropes, objects
  let tunnel, tunnelSide, flight
  let killedBy, state, frame, deathTick, inventory
  // Objects picked up so far: room id → indices into that room's `objects`.
  let taken
  // Gift doors he has given their key: door id → true. They stay open.
  let given
  // How Billy got where he is, to replay it after a death:
  // { kind: 'room', roomId, via, ... } or { kind: 'tunnel', tunnelId, side, ... },
  // plus the inventory, taken and given he had then.
  let entry
  let rafId = null
  // False after stop(), even when stop() is called from inside an update
  // (e.g. by onStatus): the loop then doesn't schedule another frame.
  let running = false
  let lastTime = 0
  let pending = 0

  function status() {
    if (place === 'tunnel') {
      const [from, to] = [tunnel.sides[tunnelSide], tunnel.sides[1 - tunnelSide]]
        .map(side => AREAS.find(a => a.id === side.area).title)
      onStatus({
        state,
        place,
        placeId: tunnel.id,
        areaTitle: `${from} → ${to}`,
        roomTitle: tunnel.title,
        roomDescription: tunnel.description,
        roomNumber: null,
        roomCount: null,
        inventory: [...inventory],
        deathMessage: killedBy,
        flight: { phase: flight.phase, passed: flight.passed, total: flight.pillars.length }
      })
      return
    }
    onStatus({
      state,
      place,
      placeId: room.id,
      areaTitle: roomInfo.area.title,
      roomTitle: room.title,
      roomDescription: room.description,
      roomNumber: roomInfo.number,
      roomCount: roomInfo.area.rooms.length,
      inventory: [...inventory],
      deathMessage: killedBy,
      flight: null
    })
  }

  // What every way in shares: the inventory, pickups and opened doors.
  function carry(items, pickedUp, givenDoors) {
    inventory = [...items]
    taken = structuredClone(pickedUp)
    given = { ...givenDoors }
    killedBy = null
    input.walk = 0
    state = 'playing'
    frame = 0
    deathTick = 0
  }

  /**
   * Loads room `roomId`, carrying `items`, with `pickedUp` (room id →
   * object indices) already gone and the gift doors in `givenDoors` open.
   * Billy comes in through `via`: { door: id } or { tunnel: id } (just
   * inside it), or at the room's start (S) if via is null.
   */
  function enterRoom(roomId, via, items, pickedUp, givenDoors) {
    entry = { kind: 'room', roomId, via, inventory: [...items], taken: structuredClone(pickedUp), given: { ...givenDoors } }
    carry(items, pickedUp, givenDoors)
    place = 'room'
    roomInfo = ROOM_INFO.get(roomId)
    room = parseRoom(roomInfo.data, roomInfo.area.doors ?? [], TUNNELS)
    room.unlockDoors(inventory)
    for (const d of room.doors) {
      if (given[d.id]) {
        d.locked = false
        d.givenAt = -PARROT_HOP_FRAMES
      }
    }
    tiles = tileSprites(room.colors)
    water = waterSprites(room.colors)
    monsterImage = monsterSprites(room.colors)
    doorImages = doorSprites(room.colors)
    const way = via?.door ? room.doors.find(d => d.id === via.door) : via?.tunnel ? room.tunnels.find(t => t.id === via.tunnel) : null
    player = way ? createPlayerAtDoor(room, way) : createPlayer(room)
    monsters = createMonsters(room)
    ropes = createRopes(room)
    objects = createObjects(room)
    for (const i of taken[room.id] ?? []) if (objects[i]) objects[i].collected = true
    status()
  }

  /** Starts the flight through tunnel `tunnelId`, gone into at its side `side` (0 or 1). */
  function enterTunnel(tunnelId, side, items, pickedUp, givenDoors) {
    entry = { kind: 'tunnel', tunnelId, side, inventory: [...items], taken: structuredClone(pickedUp), given: { ...givenDoors } }
    carry(items, pickedUp, givenDoors)
    place = 'tunnel'
    tunnel = TUNNELS.find(t => t.id === tunnelId)
    tunnelSide = side
    // Side 0 is the forward way in; from side 1 he flies it backwards.
    flight = createFlight(tunnel.course, { reversed: side === 1 })
    // A jump held while walking in doesn't count as the first flap.
    flight.jumpHeld = input.jump
    status()
  }

  function newGame() {
    enterRoom(AREAS[0].rooms[0].id, null, [], {}, {})
  }

  /** Enters the room or tunnel the way `e` (an entry, or saved progress) says. */
  function replay(e) {
    if (e.kind === 'tunnel') enterTunnel(e.tunnelId, e.side, e.inventory, e.taken, e.given)
    else enterRoom(e.roomId, e.via, e.inventory, e.taken, e.given)
  }

  function restart() {
    if (state === 'won') newGame()
    else replay(entry)
  }

  /** Billy died: report where to continue from (see onProgress). */
  function died() {
    onProgress(structuredClone(entry))
  }

  /**
   * Saved progress cleaned up for this version of the world, or null if
   * it doesn't fit (unknown room or tunnel, wrong shape).
   */
  function usableProgress(p) {
    if (!p || typeof p !== 'object') return null
    const known = p.kind === 'tunnel'
      ? TUNNELS.some(t => t.id === p.tunnelId) && (p.side === 0 || p.side === 1)
      : p.kind === 'room' && ROOM_INFO.has(p.roomId)
    if (!known) return null
    const isObject = v => v && typeof v === 'object' && !Array.isArray(v)
    return {
      ...p,
      via: isObject(p.via) ? p.via : null,
      inventory: Array.isArray(p.inventory) ? p.inventory.filter(type => type in OBJECT_TYPES) : [],
      taken: isObject(p.taken) ? p.taken : {},
      given: isObject(p.given) ? p.given : {}
    }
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

  /**
   * Walking into a locked gift door while carrying its key gives the key
   * to the door: it leaves the inventory, and the door opens for good.
   */
  function giveGifts() {
    const box = hitbox(player)
    for (const d of room.doors) {
      if (!d.gift || !d.locked) continue
      const touching = box.right > d.col * TILE - 1 && box.left < (d.col + 1) * TILE + 1 &&
        box.bottom > d.topRow * TILE && box.top < (d.bottomRow + 1) * TILE
      const at = inventory.indexOf(d.key)
      if (!touching || at < 0) continue
      inventory.splice(at, 1)
      d.locked = false
      d.givenAt = frame
      given[d.id] = true
      status()
    }
  }

  /** Whether Billy's middle is inside the column of `d` (a door or a tunnel mouth). */
  function walkingThrough(d) {
    const box = hitbox(player)
    const middle = (box.left + box.right) / 2
    return middle >= d.col * TILE && middle < (d.col + 1) * TILE &&
      box.bottom > d.topRow * TILE && box.top < (d.bottomRow + 1) * TILE
  }

  /** Whether Billy's feet are in water (deeper than WATER_GRACE). */
  function inWater() {
    const box = hitbox(player)
    const bottom = box.bottom - WATER_GRACE
    for (let row = Math.floor(box.top / TILE); row * TILE < bottom; row++) {
      for (let col = Math.floor(box.left / TILE); col * TILE < box.right; col++) {
        if (room.isWater(col, row)) return true
      }
    }
    return false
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
    if (place === 'tunnel') updateTunnel()
    else updateRoom()
  }

  function updateTunnel() {
    if (state === 'won' || state === 'dead') return
    const before = `${flight.phase} ${flight.passed}`
    updateFlight(flight, state === 'playing' ? input : NO_INPUT)
    if (state === 'playing' && flight.phase === 'crashed') {
      state = 'dying'
      killedBy = TUNNEL_CRASH_MESSAGES[flight.crashCause]
      died()
      status()
    } else if (state === 'playing' && flight.phase === 'through') {
      const out = tunnel.sides[1 - tunnelSide]
      enterRoom(out.room, { tunnel: tunnel.id }, inventory, taken, given)
    } else if (state === 'dying' && flight.landed) {
      deathTick++
      if (deathTick >= DEATH_ANIMATION_FRAMES + DEAD_PAUSE_FRAMES) {
        state = 'dead'
        status()
      }
    } else if (`${flight.phase} ${flight.passed}` !== before) {
      status()
    }
  }

  function updateRoom() {
    // Monsters and ropes keep going whatever Billy does, even after he's gone.
    for (const m of monsters) updateMonster(m, room)
    for (const r of ropes) updateRope(r)
    if (state === 'playing') {
      updatePlayer(player, input, room, ropes)
      // Walking into a wall stops him: he doesn't keep pushing against it.
      if (player.blocked) input.walk = 0
      const killer = touchedMonster()
      killedBy = killer ? deathMessage(killer) : inWater() ? WATER_DEATH_MESSAGE : null
      if (killedBy) {
        state = 'dying'
        // Off the rope: he drops to the ground (or the riverbed) first.
        letGo(player)
        player.moveDir = 0
        died()
        status()
        return
      }
      collectObjects()
      giveGifts()
      const mouth = room.tunnels.find(walkingThrough)
      if (mouth) {
        enterTunnel(mouth.id, mouth.side, inventory, taken, given)
        return
      }
      const door = room.doors.find(d => !d.locked && walkingThrough(d))
      if (door?.to) {
        enterRoom(door.to, { door: door.id }, inventory, taken, given)
      } else if (door) {
        state = 'won'
        input.walk = 0
        // Free: the next visit starts a new game.
        onProgress(null)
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
    if (place === 'tunnel') drawTunnel()
    else drawRoom()
  }

  function drawRoom() {
    ctx.fillStyle = room.colors.background
    ctx.fillRect(0, 0, WIDTH, HEIGHT)

    // roof: 'canopy': the top row of walls is a canopy of leaves (as in
    // the jungle tunnels, minus the critters). Still solid.
    const leafy = room.roof === 'canopy'
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const tile = room.tiles[row][col]
        const img = tile === WATER ? null : leafy && row === 0 && tile === '#' ? jungleSprites().canopy[col % 2] : tiles[tile]
        if (img) ctx.drawImage(img, col * TILE, row * TILE)
      }
    }

    for (const o of objects) {
      if (!o.collected) ctx.drawImage(objectSprite(o, frame), Math.round(o.x), Math.round(o.y))
    }

    // Doors sit in walls: brick behind (it shows at the arch's corners).
    // Invisible doors aren't drawn: they look like a gap in the wall.
    for (const d of room.doors) {
      if (d.invisible) continue
      for (let row = d.topRow; row <= d.bottomRow; row++) ctx.drawImage(tiles['#'], d.col * TILE, row * TILE)
      if (d.look === 'parrot') drawGiantParrot(d)
      else ctx.drawImage(d.locked ? doorImages.locked : doorImages.open, d.col * TILE, d.topRow * TILE)
    }

    for (const t of room.tunnels) ctx.drawImage(tunnelMouthSprite(), t.col * TILE, t.topRow * TILE)

    for (const r of ropes) drawRope(r)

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

    // Water last, over Billy, so whatever falls in sinks into it.
    ctx.globalAlpha = WATER_ALPHA
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        if (room.tiles[row][col] !== WATER) continue
        const surface = row === 0 || room.tiles[row - 1][col] !== WATER
        ctx.drawImage(water(surface, frame), col * TILE, row * TILE)
      }
    }
    ctx.globalAlpha = 1
  }

  // The giant parrot door: it stands on the floor in front of the doorway.
  // Given its flower, it hops up and sits above the open doorway, flower in
  // its beak. It blinks now and then.
  function drawGiantParrot(d) {
    const parrot = giantParrotSprites()
    const blink = frame % 200 < 8
    const x = d.col * TILE
    const floorY = (d.bottomRow + 1) * TILE
    if (d.locked) {
      ctx.drawImage(blink ? parrot.blink : parrot.plain, x, floorY - parrot.plain.height)
      return
    }
    ctx.drawImage(doorImages.open, x, d.topRow * TILE)
    const t = Math.min(1, (frame - d.givenAt) / PARROT_HOP_FRAMES)
    const lift = (d.bottomRow - d.topRow + 1) * TILE * t + Math.sin(Math.PI * t) * 6
    ctx.drawImage(blink ? parrot.withFlowerBlink : parrot.withFlower, x, Math.round(floorY - parrot.plain.height - lift))
  }

  // A tunnel: rock above and below, pillars scrolling past, Billy flapping.
  // A tunnel flown backwards is the same flight drawn mirrored: everything
  // but the gravestone (its "RIP" must stay readable), see drawFlightBilly.
  function drawTunnel() {
    if (!flight.reversed) {
      drawTunnelScene()
      return
    }
    ctx.save()
    ctx.translate(WIDTH, 0)
    ctx.scale(-1, 1)
    drawTunnelScene()
    ctx.restore()
    drawGravestone()
  }

  // Billy's gravestone after a crash, drawn unmirrored.
  function drawGravestone() {
    if (!flight.landed || (state !== 'dying' && state !== 'dead')) return
    const x = FLIGHT.billyX - DEATH_FRAME_OFFSET_X
    const y = Math.round(flight.y)
    if (!flight.reversed) ctx.drawImage(deathSprite(1, deathTick), x, y)
    else ctx.drawImage(deathSprite(-1, deathTick), WIDTH - x - (8 + 2 * DEATH_FRAME_OFFSET_X), y)
  }

  function drawTunnelScene() {
    const c = tunnel.colors
    const jungle = jungleSprites()
    const { ceiling, floor } = TUNNEL_SCREEN
    const scroll = Math.round(flight.scroll)
    ctx.fillStyle = c.background
    ctx.fillRect(0, 0, WIDTH, HEIGHT)

    // Far back: vines hanging in the dark, moving at half speed.
    ctx.fillStyle = c.vines
    const vineShift = Math.round(flight.scroll / 2)
    for (let i = Math.floor(vineShift / VINE_SPACING); i * VINE_SPACING - vineShift < WIDTH; i++) {
      const length = 12 + ((i * 37) % 5) * 12
      ctx.fillRect(i * VINE_SPACING - vineShift + ((i * 13) % 7), ceiling, 1, length)
    }

    // Daylight behind him at the start, and ahead at the far end.
    const behind = Math.round(FLIGHT.billyX - 24 - flight.scroll)
    if (behind > -LIGHT_FRINGE) drawDaylight(0, behind, -1)
    const ahead = Math.round(flight.length - flight.scroll + FLIGHT.billyX + 16)
    if (ahead < WIDTH + LIGHT_FRINGE) drawDaylight(ahead, WIDTH, 1)

    // The canopy: leaves that scroll with the course, scorpions lurking in it.
    const shift = scroll % TILE
    const first = Math.floor(scroll / TILE)
    for (let col = 0; col <= COLS; col++) {
      const leaves = jungle.canopy[(first + col) % 2]
      for (let row = 0; row * TILE < ceiling; row++) ctx.drawImage(leaves, col * TILE - shift, row * TILE)
    }
    forEachLurker(SCORPION_SPACING, 100, (sx, i) => {
      ctx.drawImage(jungle.scorpion[0], sx + Math.round(Math.sin((flight.tick + i * 50) / 30) * 2), ceiling - 7)
    })

    // The pairs: a spider dangling on its thread from the canopy, and a
    // Venus flytrap rising from the swamp, with the gap between them.
    for (const [i, p] of flight.pillars.entries()) {
      const x = Math.round(pillarScreenX(flight, p))
      if (x > WIDTH || x + FLIGHT.pillarWidth < 0) continue
      const spiderTop = p.gapTop - OBSTACLE.spiderHeight
      ctx.fillStyle = JUNGLE_COLORS.thread
      ctx.fillRect(x + 8, ceiling, 1, Math.max(0, spiderTop - ceiling))
      ctx.drawImage(jungle.spider[Math.floor((flight.tick + i * 7) / 20) % 2], x, spiderTop)
      const stemTop = p.gapBottom + OBSTACLE.trapHeight
      ctx.fillStyle = JUNGLE_COLORS.stem
      ctx.fillRect(x + OBSTACLE.stemLeft, stemTop - 2, OBSTACLE.stemRight - OBSTACLE.stemLeft, floor - stemTop + 2)
      ctx.fillStyle = JUNGLE_COLORS.stemDark
      ctx.fillRect(x + OBSTACLE.stemLeft, stemTop - 2, 1, floor - stemTop + 2)
      ctx.fillStyle = JUNGLE_COLORS.leaf
      for (let ly = stemTop + 4, side = i % 2; ly < floor - 2; ly += 9, side = 1 - side) {
        const lx = side ? x + OBSTACLE.stemRight : x + OBSTACLE.stemLeft - 3
        ctx.fillRect(lx, ly, 3, 2)
        ctx.fillRect(side ? lx + 2 : lx, ly - 1, 1, 1)
      }
      ctx.drawImage(jungle.flytrap[Math.floor((flight.tick + i * 11) / 30) % 2], x, p.gapBottom)
    }

    const x = FLIGHT.billyX
    const y = Math.round(flight.y)
    // The puff of a boost: a gust of air pushed back by the condor's wings.
    const age = flight.tick - flight.boostTick
    if (state === 'playing' && age < PUFF_FRAMES) {
      ctx.fillStyle = age < PUFF_FRAMES / 2 ? '#f2ecd8' : '#9a92a8'
      const px = x + CONDOR_OFFSET.x - 1 - age
      const py = y + CONDOR_OFFSET.y + 8 + Math.floor(age / 3)
      ctx.fillRect(px, py, 2, 2)
      ctx.fillRect(px - 2, py + 1, 2, 1)
      ctx.fillRect(px + 1, py + 2, 1, 1)
    }
    if (state === 'dying' || state === 'dead') {
      if (!flight.landed) ctx.drawImage(carriedBillySprite(), x, y)
      else if (!flight.reversed) drawGravestone()
      // The condor lets go and flaps off, up and away, without him.
      const t = flight.tick - flight.crashTick
      const cx = x + CONDOR_OFFSET.x + t * 1.5
      const cy = flight.crashY + CONDOR_OFFSET.y - t * 1.2
      if (cx < WIDTH && cy > -12) ctx.drawImage(condorSprite(condorPose(t % 24)), Math.round(cx), Math.round(cy))
    } else {
      ctx.drawImage(carriedBillySprite(), x, y)
      ctx.drawImage(condorSprite(condorPose(flight.phase === 'ready' ? flight.tick % 40 : age)), x + CONDOR_OFFSET.x, y + CONDOR_OFFSET.y)
    }

    // The swamp last, over Billy (he sinks into it), and what lurks in it.
    ctx.globalAlpha = WATER_ALPHA
    for (let col = 0; col <= COLS; col++) {
      for (let yy = floor; yy < HEIGHT; yy += TILE) ctx.drawImage(jungle.swamp[0], col * TILE - shift, yy)
    }
    ctx.globalAlpha = 1
    forEachLurker(SWAMP_LURKER_SPACING, 40, (sx, i) => {
      const art = i % 2 ? jungle.anaconda[0] : jungle.crocodile[0]
      ctx.drawImage(art, sx + Math.round(Math.sin((flight.tick + i * 40) / 45) * 3), floor - 2)
    })
  }

  // Calls draw(screenX, i) for the lurkers spaced `spacing` px along the
  // course from `start` that are on screen (they scroll with it).
  function forEachLurker(spacing, start, draw) {
    const scroll = Math.round(flight.scroll)
    for (let i = Math.max(0, Math.floor((scroll - start - 32) / spacing)); start + i * spacing - scroll < WIDTH + 32; i++) {
      draw(start + i * spacing - scroll, i)
    }

  }

  // Daylight between x0 and x1, fading into the dark with a dithered
  // fringe on its dark side (side -1: the fringe is right of x1; 1: left of x0).
  function drawDaylight(x0, x1, side) {
    const { ceiling, floor } = TUNNEL_SCREEN
    ctx.fillStyle = tunnel.colors.light
    if (x1 > x0) ctx.fillRect(x0, ceiling, x1 - x0, floor - ceiling)
    for (let i = 0; i < LIGHT_FRINGE; i++) {
      const x = side < 0 ? x1 + i : x0 - 1 - i
      // Fewer lit pixels the further into the dark.
      const every = i + 2
      for (let y = ceiling; y < floor; y++) {
        if ((y + i * 3) % every === 0) ctx.fillRect(x, y, 1, 1)
      }
    }
  }

  // The condor's wings, `age` frames into a flap: up, glide, down, then
  // gliding until the next flap.
  function condorPose(age) {
    if (age < 4) return 'up'
    if (age < 8) return 'glide'
    if (age < 14) return 'down'
    return 'glide'
  }

  // A rope: a twisted line of pixels from its anchor (a knot) to its frayed end.
  function drawRope(r) {
    for (let s = 0; s <= r.length; s++) {
      const p = ropePoint(r, s)
      ctx.fillStyle = Math.floor(s / 2) % 2 ? ROPE_COLORS.light : ROPE_COLORS.dark
      ctx.fillRect(Math.floor(p.x), Math.floor(p.y), 1, 1)
    }
    ctx.fillStyle = ROPE_COLORS.knot
    ctx.fillRect(Math.floor(r.x) - 1, Math.floor(r.y), 3, 2)
    const end = ropePoint(r, r.length)
    ctx.fillRect(Math.floor(end.x) - 1, Math.floor(end.y), 3, 2)
  }

  function loop(time) {
    // Cap the catch-up after a stall (e.g. a background tab) at a few frames.
    pending += Math.min(time - lastTime, STEP_MS * 5)
    lastTime = time
    while (running && pending >= STEP_MS) {
      update()
      pending -= STEP_MS
    }
    draw()
    rafId = running ? requestAnimationFrame(loop) : null
  }

  checkWorld(AREAS, TUNNELS)
  const saved = usableProgress(progress)
  if (saved) replay(saved)
  else newGame()

  return {
    start() {
      running = true
      if (rafId !== null) return
      lastTime = performance.now()
      pending = 0
      rafId = requestAnimationFrame(loop)
    },
    /** Pauses the game (it stays on screen, drawn as it is now). start() resumes. */
    stop() {
      running = false
      if (rafId !== null) cancelAnimationFrame(rafId)
      rafId = null
      draw()
    },
    restart,
    /** Whether the game started from `progress` (false: a new game). */
    resumed: Boolean(saved),
    /** Starts over from the very beginning (and forgets the progress). */
    newGame() {
      onProgress(null)
      newGame()
    }
  }
}
