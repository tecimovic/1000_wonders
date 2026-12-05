// The world: ROOMS and the DOORS between them (the object model and the map
// legend are in room.js). The first room is where the game starts.
//
// With the physics in player.js, a jump rises about 4½ tiles (36 px) and,
// when landing 3 tiles higher, carries Billy about 3 tiles sideways.

export const ROOMS = [
  {
    id: 'the-start-of-the-journey',
    title: 'The start of the journey',
    description: 'Billy the capybara wakes up in an unfamiliar environment. What is going on?!?',
    colors: {
      background: '#0b0820',
      wall: '#8a2d5c',
      wallMortar: '#4a1232',
      platform: '#3fbf8f',
      platformShade: '#1d6b52',
      cactus: '#5cc04a',
      cactusLight: '#a6e85a',
      cactusShade: '#2f7a2a',
      door: '#8a5a2b',
      doorShade: '#5a3818',
      doorLight: '#ffe9a8',
      doorLightShade: '#e8c46a'
    },
    map: [
      '################################',
      '#..............................#',
      '#..............................#',
      '#..............................#',
      '#..............................#',
      '#..............................#',
      '#..............................#',
      '#..............................#',
      '#.................===========..#',
      '#..............................#',
      '#..............................#',
      '#..............................#',
      '#........========..............#',
      '#..............................D',
      '#S.............................D',
      '################################'
    ],
    // Object types are in objects.js.
    objects: [
      { type: 'key', col: 27, row: 3 }
    ],
    // Monster types are in monsters.js. A cactus on the floor, and a parrot
    // patrolling the key's height.
    monsters: [
      { type: 'cactus', col: 24, row: 14 },
      { type: 'parrot', col: 1, row: 3, dir: 1 }
    ]
  },
  {
    id: 'the-bat-belfry',
    title: 'The bat belfry',
    description: 'A dark, cold tower. High up in the dark, something golden glints. And something flutters.',
    colors: {
      background: '#070d1c',
      wall: '#3f5a7a',
      wallMortar: '#1c2a40',
      platform: '#d9a441',
      platformShade: '#7a5418',
      cactus: '#4fae6a',
      cactusLight: '#9ee8a0',
      cactusShade: '#22603a',
      door: '#6a4a8a',
      doorShade: '#3e2858',
      doorLight: '#fff4c2',
      doorLightShade: '#f5c518'
    },
    map: [
      '################################',
      '#..............................D',
      '#..............................D',
      '#====.............=============#',
      '#..............................#',
      '#..............................#',
      '#...=====..=========...........#',
      '#..............................#',
      '#..............................#',
      '#.........=====................#',
      '#..............................#',
      '#..............................#',
      '#..=====.......................#',
      'D..............................#',
      'DS.............................#',
      '################################'
    ],
    objects: [
      { type: 'goldenKey', col: 2, row: 2 }
    ],
    // One bat patrols the gaps on the left, the other cuts across the top
    // ledge, a hedgehog waddles along the middle platform, and cacti wait on
    // the floor for anyone who falls. Jumps from the middle platforms are
    // short: Billy bumps his head on the ceiling.
    monsters: [
      { type: 'bat', col: 9, row: 1, dir: 1 },
      { type: 'bat', col: 21, row: 10, dir: -1 },
      { type: 'hedgehog', col: 15, row: 5, dir: -1 },
      { type: 'cactus', col: 9, row: 14 },
      { type: 'cactus', col: 13, row: 14 },
      { type: 'cactus', col: 17, row: 14 },
      { type: 'cactus', col: 22, row: 14 },
      { type: 'cactus', col: 27, row: 14 }
    ]
  }
]

// Each door links two rooms: `sides` gives, for each, the room id and the
// top D tile of the door in that room's map (room: null is the outside).
// `key` is the object type that unlocks it; leave it out for a door that's
// never locked.
export const DOORS = [
  {
    id: 'journey-to-belfry',
    key: 'key',
    sides: [
      { room: 'the-start-of-the-journey', col: 31, row: 13 },
      { room: 'the-bat-belfry', col: 0, row: 13 }
    ]
  },
  {
    id: 'belfry-exit',
    key: 'goldenKey',
    sides: [
      { room: 'the-bat-belfry', col: 31, row: 1 },
      { room: null }   // the outside: Billy is free
    ]
  }
]
