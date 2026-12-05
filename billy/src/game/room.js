// Rooms are grids of 8×8 tiles, COLS wide and ROWS tall. A room's map is an
// array of ROWS strings, each COLS characters long, one character per tile:
//
//   .   empty
//   #   wall: solid from every side
//   =   platform: you can stand on it, and jump up through it from below
//   D   one side of a door. Put it in a wall, as a column of D tiles (two,
//       for Billy's height). Doors aren't part of any one room: each door
//       is defined once, in DOORS (rooms.js), and links two rooms, one on
//       each side. Every column of D's must be a side of some door there.
//   ~   water: Billy falls through it and drowns (WATER_DEATH_MESSAGE).
//       Put a solid riverbed under it, so the gravestone has a floor.
//   S   where Billy starts: his feet rest on the bottom of this tile
//
// Monsters (cacti, parrots, ...), objects (keys, ...) and ropes aren't in
// the map: a room lists them in `monsters` (see monsters.js), `objects` (see
// objects.js) and `ropes` (see ropes.js).
//
// See rooms.js for the rooms and doors themselves.
//
// The object model: ROOMS hold the map, objects and monsters. DOORS link
// rooms: each door has two sides, { room, col, row } each, where (col, row)
// is the top D tile of that side in that room's map (room: null is the
// outside: going through that way ends the game). A door with a `key` (an
// object type) is locked, and solid, until Billy has that key; a door
// without one is never locked. An `invisible: true` door isn't drawn at
// all (its D tiles look like an opening in the wall) and is never locked.
// Billy goes in on one side and comes out on
// the other, just inside the door.

export const TILE = 8
export const COLS = 32
export const ROWS = 16

export const EMPTY = '.'
export const WALL = '#'
export const PLATFORM = '='
export const DOOR = 'D'
export const WATER = '~'

export const WATER_DEATH_MESSAGE = 'Capybaras are excellent swimmers. Billy is not.'

/**
 * Checks that the rooms and doors fit together: every door has two sides,
 * each in an existing room (or null, the outside), and each room parses
 * (which checks that every D column is exactly one door side). Throws if not.
 */
export function checkWorld(rooms, doors) {
  const ids = new Set(rooms.map(r => r.id))
  const doorIds = new Set()
  for (const door of doors) {
    if (doorIds.has(door.id)) throw new Error(`Door "${door.id}": the id is used twice`)
    doorIds.add(door.id)
    if (door.sides?.length !== 2) throw new Error(`Door "${door.id}": needs exactly 2 sides`)
    for (const side of door.sides) {
      if (side.room !== null && !ids.has(side.room)) throw new Error(`Door "${door.id}": unknown room "${side.room}"`)
    }
    if (door.sides.every(side => side.room === null)) throw new Error(`Door "${door.id}": both sides are outside`)
    if (door.invisible && door.key) throw new Error(`Door "${door.id}": invisible doors are never locked, so no key`)
  }
  for (const room of rooms) parseRoom(room, doors)
}

/**
 * Parses room `data` (from ROOMS). `doors` is the DOORS list: the room gets
 * the doors with a side in it, as { id, col, topRow, bottomRow, key, to,
 * locked, invisible }, where `to` is the room id on the other side (null: outside).
 */
export function parseRoom(data, allDoors = []) {
  if (data.map.length !== ROWS) {
    throw new Error(`Room "${data.title}": map has ${data.map.length} rows, expected ${ROWS}`)
  }
  const tiles = []
  const doors = []
  const doorAt = {}   // "col,row" → door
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
          door = { id: null, col, topRow: row, bottomRow: row, key: null, to: null, locked: false, invisible: false }
          doors.push(door)
        }
        door.bottomRow = row
        doorAt[`${col},${row}`] = door
      }
      tileRow.push(ch === WALL || ch === PLATFORM || ch === DOOR || ch === WATER ? ch : EMPTY)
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
      door.invisible = Boolean(spec.invisible)
      door.locked = Boolean(door.key)
      door.to = spec.sides[1 - i].room
    })
  }
  for (const door of doors) {
    if (!door.id) throw new Error(`Room "${data.title}": the D column at col ${door.col}, row ${door.topRow} isn't a side of any door in DOORS`)
  }

  const room = {
    ...data,
    tiles,
    doors,
    start,
    // Anything outside the room counts as wall, until rooms get exits.
    tileAt(col, row) {
      if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return WALL
      return tiles[row][col]
    },
    doorAt(col, row) {
      return doorAt[`${col},${row}`] ?? null
    },
    /** Unlocks the doors that `inventory` (a list of object types) has keys for. */
    unlockDoors(inventory) {
      for (const door of doors) {
        if (door.key && inventory.includes(door.key)) door.locked = false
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
