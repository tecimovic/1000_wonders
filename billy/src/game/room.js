// Rooms are grids of 8×8 tiles, COLS wide and ROWS tall. A room's map is an
// array of ROWS strings, each COLS characters long, one character per tile:
//
//   .   empty
//   #   wall: solid from every side
//   =   platform: you can stand on it, and jump up through it from below
//   D   one side of a door. Put it in a wall, as a column of D tiles (two,
//       for Billy's height). Doors aren't part of any one room: each door
//       is defined once, in its area's `doors` (world.js), and links two
//       rooms of that area, one on each side. Every column of D's must be
//       a side of some door there.
//   T   one side of a tunnel: its mouth, a column of T tiles (two) in a
//       wall, like a door. Tunnels link areas (TUNNELS in world.js); every
//       column of T's must be a side of one. Never locked, never solid.
//   ~   water: Billy falls through it and drowns (WATER_DEATH_MESSAGE).
//       Put a solid riverbed under it, so the gravestone has a floor.
//   S   where Billy starts: his feet rest on the bottom of this tile
//
// Monsters (cacti, parrots, ...), objects (keys, ...) and ropes aren't in
// the map: a room lists them in `monsters` (see monsters.js), `objects` (see
// objects.js) and `ropes` (see ropes.js).
//
// See world.js for the areas, rooms, doors and tunnels themselves.
//
// The object model: AREAS hold rooms and doors. ROOMS hold the map,
// objects and monsters. DOORS link two rooms of one area: each door has
// two sides, { room, col, row } each, where (col, row) is the top D tile
// of that side in that room's map (room: null is the outside: going
// through that way ends the game). A door with a `key` (an object type) is
// locked, and solid, until Billy has that key (with `gift: true`, until he
// gives it the key: walks into it carrying it); a door without one is
// never locked. An `invisible: true` door isn't drawn at all (its D tiles
// look like an opening in the wall) and is never locked. TUNNELS link two
// areas the same way, { area, room, col, row } per side; going through one
// is a flight (tunnel.js). Billy goes in on one side and comes out on the
// other, just inside the door or tunnel mouth.

export const TILE = 8
export const COLS = 32
export const ROWS = 16

export const EMPTY = '.'
export const WALL = '#'
export const PLATFORM = '='
export const DOOR = 'D'
export const WATER = '~'
export const TUNNEL = 'T'

export const WATER_DEATH_MESSAGE = 'Capybaras are excellent swimmers. Billy is not.'

/**
 * Checks that the world fits together: unique area, room, door and tunnel
 * ids; every door has two sides, each in a room of its own area (or null,
 * the outside); every tunnel has two sides, each in an existing room of the
 * area it names; and each room parses (which checks that every D and T
 * column is exactly one door or tunnel side). Throws if not.
 */
export function checkWorld(areas, tunnels) {
  const roomArea = new Map()   // room id → area id
  const areaIds = new Set()
  const doorIds = new Set()
  for (const area of areas) {
    if (areaIds.has(area.id)) throw new Error(`Area "${area.id}": the id is used twice`)
    areaIds.add(area.id)
    if (!area.rooms?.length) throw new Error(`Area "${area.id}": has no rooms`)
    for (const room of area.rooms) {
      if (roomArea.has(room.id)) throw new Error(`Room "${room.id}": the id is used twice`)
      roomArea.set(room.id, area.id)
    }
  }
  for (const area of areas) {
    for (const door of area.doors ?? []) {
      if (doorIds.has(door.id)) throw new Error(`Door "${door.id}": the id is used twice`)
      doorIds.add(door.id)
      if (door.sides?.length !== 2) throw new Error(`Door "${door.id}": needs exactly 2 sides`)
      for (const side of door.sides) {
        if (side.room !== null && roomArea.get(side.room) !== area.id) {
          throw new Error(`Door "${door.id}": "${side.room}" isn't a room of area "${area.id}" (doors stay in their area; tunnels link areas)`)
        }
      }
      if (door.sides.every(side => side.room === null)) throw new Error(`Door "${door.id}": both sides are outside`)
      if (door.invisible && door.key) throw new Error(`Door "${door.id}": invisible doors are never locked, so no key`)
      if (door.gift && !door.key) throw new Error(`Door "${door.id}": a gift door needs a key to be given`)
    }
  }
  const tunnelIds = new Set()
  for (const tunnel of tunnels) {
    if (tunnelIds.has(tunnel.id)) throw new Error(`Tunnel "${tunnel.id}": the id is used twice`)
    tunnelIds.add(tunnel.id)
    if (tunnel.sides?.length !== 2) throw new Error(`Tunnel "${tunnel.id}": needs exactly 2 sides`)
    for (const side of tunnel.sides) {
      if (!areaIds.has(side.area)) throw new Error(`Tunnel "${tunnel.id}": unknown area "${side.area}"`)
      if (roomArea.get(side.room) !== side.area) throw new Error(`Tunnel "${tunnel.id}": "${side.room}" isn't a room of area "${side.area}"`)
    }
  }
  for (const area of areas) {
    for (const room of area.rooms) parseRoom(room, area.doors ?? [], tunnels)
  }
}

/**
 * Parses room `data` (from an area's `rooms`). `allDoors` is its area's
 * `doors`: the room gets the doors with a side in it, as { id, col,
 * topRow, bottomRow, key, gift, look, to, locked, invisible }, where `to` is the
 * room id on the other side (null: outside). `allTunnels` is TUNNELS: the
 * room gets the tunnels with a side in it, as { id, col, topRow,
 * bottomRow, side }, where `side` is this end's index in the tunnel's
 * `sides` (0 or 1).
 */
export function parseRoom(data, allDoors = [], allTunnels = []) {
  if (data.map.length !== ROWS) {
    throw new Error(`Room "${data.title}": map has ${data.map.length} rows, expected ${ROWS}`)
  }
  const tiles = []
  const doors = []
  const doorAt = {}   // "col,row" → door
  const tunnels = []
  const tunnelAt = {}  // "col,row" → tunnel mouth
  let start = null
  data.map.forEach((line, row) => {
    if (line.length !== COLS) {
      throw new Error(`Room "${data.title}": row ${row} has ${line.length} columns, expected ${COLS}`)
    }
    const tileRow = []
    ;[...line].forEach((ch, col) => {
      if (ch === 'S') start = { col, row }
      if (ch === DOOR) {
        // Continue the door right above, or start a new one.
        let door = doorAt[`${col},${row - 1}`]
        if (!door) {
          door = { id: null, col, topRow: row, bottomRow: row, key: null, gift: false, look: 'door', to: null, locked: false, invisible: false }
          doors.push(door)
        }
        door.bottomRow = row
        doorAt[`${col},${row}`] = door
      }
      if (ch === TUNNEL) {
        let mouth = tunnelAt[`${col},${row - 1}`]
        if (!mouth) {
          mouth = { id: null, col, topRow: row, bottomRow: row, side: null }
          tunnels.push(mouth)
        }
        mouth.bottomRow = row
        tunnelAt[`${col},${row}`] = mouth
      }
      tileRow.push(ch === WALL || ch === PLATFORM || ch === DOOR || ch === WATER || ch === TUNNEL ? ch : EMPTY)
    })
    tiles.push(tileRow)
  })
  if (!start) throw new Error(`Room "${data.title}": no start tile (S)`)
  for (const spec of allDoors) {
    spec.sides.forEach((side, i) => {
      if (side.room !== data.id) return
      const door = doorAt[`${side.col},${side.row}`]
      if (!door || door.topRow !== side.row) {
        throw new Error(`Door "${spec.id}": no D column with its top at col ${side.col}, row ${side.row} in room "${data.title}"`)
      }
      if (door.id) throw new Error(`Room "${data.title}": doors "${door.id}" and "${spec.id}" use the same D column`)
      door.id = spec.id
      door.key = spec.key ?? null
      door.gift = Boolean(spec.gift)
      door.look = spec.look ?? 'door'
      door.invisible = Boolean(spec.invisible)
      door.locked = Boolean(door.key)
      door.to = spec.sides[1 - i].room
    })
  }
  for (const door of doors) {
    if (!door.id) throw new Error(`Room "${data.title}": the D column at col ${door.col}, row ${door.topRow} isn't a side of any door of its area`)
  }
  for (const spec of allTunnels) {
    spec.sides.forEach((side, i) => {
      if (side.room !== data.id) return
      const mouth = tunnelAt[`${side.col},${side.row}`]
      if (!mouth || mouth.topRow !== side.row) {
        throw new Error(`Tunnel "${spec.id}": no T column with its top at col ${side.col}, row ${side.row} in room "${data.title}"`)
      }
      if (mouth.id) throw new Error(`Room "${data.title}": tunnels "${mouth.id}" and "${spec.id}" use the same T column`)
      mouth.id = spec.id
      mouth.side = i
    })
  }
  for (const mouth of tunnels) {
    if (!mouth.id) throw new Error(`Room "${data.title}": the T column at col ${mouth.col}, row ${mouth.topRow} isn't a side of any tunnel in TUNNELS`)
  }

  const room = {
    ...data,
    tiles,
    doors,
    tunnels,
    start,
    // Anything outside the room counts as wall, until rooms get exits.
    tileAt(col, row) {
      if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return WALL
      return tiles[row][col]
    },
    doorAt(col, row) {
      return doorAt[`${col},${row}`] ?? null
    },
    /**
     * Unlocks the doors that `inventory` (a list of object types) has keys
     * for. Not gift doors: those want the key given (see the engine).
     */
    unlockDoors(inventory) {
      for (const door of doors) {
        if (door.key && !door.gift && inventory.includes(door.key)) door.locked = false
      }
    },
    /** Blocks movement from every side: walls, and locked doors. */
    isSolid(col, row) {
      const tile = room.tileAt(col, row)
      return tile === WALL || (tile === DOOR && room.doorAt(col, row).locked)
    },
    /** Water: not solid, and deadly. */
    isWater(col, row) {
      return room.tileAt(col, row) === WATER
    },
    /** Something Billy can stand on: anything solid, and platforms. */
    canStandOn(col, row) {
      return room.isSolid(col, row) || room.tileAt(col, row) === PLATFORM
    }
  }
  return room
}
