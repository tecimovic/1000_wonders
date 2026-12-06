// Pixel art, drawn as strings: one character per pixel, '.' is transparent,
// any other character is looked up in the palette. Each sprite is turned
// into a small offscreen canvas once, and drawn from there every frame.

// Billy, a cheerful capybara on two legs, facing right. 8×16. Head (long
// blunt snout, small ear and eye), then body with a light belly and arms,
// then legs.
const BILLY_TOP = [
  '.D......',
  'DBBBBBB.',
  'BBKBBBBB',
  'BBBBBBBN',
  'BBBBBBBB',
  '.BBBBDD.',
  '.BBBBB..',
  '.BBBBBB.',
  'BDBLLBDB',
  'BDBLLBDB',
  '.NBLLBN.',
  '.BBLLBB.'
]

const BILLY_LEGS = {
  stand: ['.BBBBBB.', '..BB.BB.', '..BB.BB.', '..NNN.NN'],
  stride: ['.BBBBBB.', '.BB...BB', 'BB....BB', 'NN.....N'],
  pass: ['.BBBBBB.', '..BBBB..', '...BB...', '...NNN..']
}

// Hanging from a rope: both arms reach forward and up to his front paws at
// (7, 7) (see HAND_X/HAND_Y in player.js), legs dangling.
const BILLY_HANG = [
  ...BILLY_TOP.slice(0, 7),
  '.BBBBBDN',
  'BDBLLDN.',
  'BBBLLB..',
  '.BBLLB..',
  '.BBLLBB.',
  '.BBBBBB.',
  '..BB.BB.',
  '.BB..BB.',
  '.NN..NN.'
]

// B fur, D darker fur (ear, arms, mouth), L belly, N nose and paws, K eye.
const BILLY_PALETTE = { B: '#a86e3e', D: '#7a4c28', L: '#d6aa76', N: '#3a2418', K: '#1a1030' }

// The walking cycle, and the pose in mid-air.
const WALK_CYCLE = ['stride', 'stand', 'pass', 'stand']
const AIR_POSE = 'stride'
const FRAMES_PER_STEP = 5

const BRICK = [
  'RRRMRRRR',
  'RRRMRRRR',
  'RRRMRRRR',
  'MMMMMMMM',
  'RRRRRRRM',
  'RRRRRRRM',
  'RRRRRRRM',
  'MMMMMMMM'
]

const PLANK = [
  'PPPPPPPP',
  'pPpPpPpP',
  'p.p.p.p.',
  '........',
  '........',
  '........',
  '........',
  '........'
]

function makeSprite(rows, palette, flip = false) {
  const canvas = document.createElement('canvas')
  canvas.width = rows[0].length
  canvas.height = rows.length
  const ctx = canvas.getContext('2d')
  rows.forEach((row, y) => {
    ;[...row].forEach((ch, x) => {
      if (ch === '.') return
      ctx.fillStyle = palette[ch]
      ctx.fillRect(flip ? canvas.width - 1 - x : x, y, 1, 1)
    })
  })
  return canvas
}

let billyCache = null

function billySprites() {
  if (!billyCache) {
    billyCache = {}
    for (const [pose, legs] of Object.entries(BILLY_LEGS)) {
      const rows = [...BILLY_TOP, ...legs]
      billyCache[pose] = {
        1: makeSprite(rows, BILLY_PALETTE),
        [-1]: makeSprite(rows, BILLY_PALETTE, true)
      }
    }
    billyCache.hang = { 1: makeSprite(BILLY_HANG, BILLY_PALETTE), [-1]: makeSprite(BILLY_HANG, BILLY_PALETTE, true) }
  }
  return billyCache
}

/** The sprite canvas for the player in his current state. */
export function billySprite(player) {
  let pose = 'stand'
  if (player.rope) pose = 'hang'
  else if (!player.onGround) pose = AIR_POSE
  else if (player.walkTick > 0) pose = WALK_CYCLE[Math.floor(player.walkTick / FRAMES_PER_STEP) % WALK_CYCLE.length]
  return billySprites()[pose][player.facing]
}

export function tileSprites(colors) {
  return {
    '#': makeSprite(BRICK, { R: colors.wall, M: colors.wallMortar }),
    '=': makeSprite(PLANK, { P: colors.platform, p: colors.platformShade })
  }
}

// Water (~): the top tile has wave crests (transparent between them), the
// ones below are deeper. Both roll sideways, 2 px per frame of animation.
const WATER_SURFACE = [
  'W.....WW',
  'wWW..WWw',
  'wwwWWwww',
  'wwwwwwww',
  'wwwwwwdw',
  'wwwwwwww',
  'wdwwwwww',
  'wwwwwwww'
]

const WATER_DEEP = [
  'dddddddd',
  'ddwddddd',
  'dddddddd',
  'dddddwdd',
  'dddddddd',
  'dddddddd',
  'wddddddd',
  'dddddddd'
]

const WATER_FRAMES = 4
const WATER_FRAMES_EVERY = 12

function rollRows(rows, by) {
  return rows.map(row => row.slice(-by) + row.slice(0, -by))
}

/** `(surface, frame) => canvas`: the water tile sprite, in the room's colors. */
export function waterSprites(colors) {
  const palette = { W: colors.waterLight, w: colors.water, d: colors.waterDeep }
  const make = (rows, dir) => Array.from({ length: WATER_FRAMES }, (_, i) =>
    makeSprite(rollRows(rows, ((dir * 2 * i) % 8 + 8) % 8 || 8), palette))
  const surface = make(WATER_SURFACE, 1)
  const deep = make(WATER_DEEP, -1)
  return (isSurface, frame) => (isSurface ? surface : deep)[Math.floor(frame / WATER_FRAMES_EVERY) % WATER_FRAMES]
}

// Ropes (ropes.js) are drawn pixel by pixel in engine.js, in these colors:
// two strands twisted together, and a knot at each end.
export const ROPE_COLORS = { light: '#e3c48c', dark: '#9c7646', knot: '#5a3a1a' }

// Doors are 8 wide and 8 × (number of D tiles) tall; these are 16 tall,
// drawn over the wall's brick. Locked: planks with a padlock. Open: the
// door swung aside, with daylight streaming in.
const DOOR_LOCKED = [
  '..BBBB..',
  '.BBBBBB.',
  'BBbBBbBB',
  'BBbBBbBB',
  'BBbBBbBB',
  'BBbBBbBB',
  'BBbYYbBB',
  'BBYbbYBB',
  'BBYYYYBB',
  'BBYKKYBB',
  'BBYYYYBB',
  'BBbBBbBB',
  'BBbBBbBB',
  'BBbBBbBB',
  'BBbBBbBB',
  'BBbBBbBB'
]

const DOOR_OPEN = [
  '..LLLL..',
  '.LLLLLL.',
  'BlLLLLLL',
  'BlLLLLLL',
  'BlLLlLLL',
  'BlLLLLLL',
  'BlLLLLLL',
  'BlLLLLlL',
  'BlLLLLLL',
  'BlLlLLLL',
  'BlLLLLLL',
  'BlLLLLLL',
  'BlLLLlLL',
  'BlLLLLLL',
  'BlLLLLLL',
  'BlLLLLLL'
]

export function doorSprites(colors) {
  return {
    locked: makeSprite(DOOR_LOCKED, { B: colors.door, b: colors.doorShade, Y: '#ffe14d', K: '#1a1030' }),
    open: makeSprite(DOOR_OPEN, { B: colors.door, L: colors.doorLight, l: colors.doorLightShade })
  }
}

// The giant parrot door (look: 'parrot'): a blue-fronted amazon three
// tiles wide and four tall, facing left, sitting in front of the way out.
// Locked, it stands on the floor over the door; given the flower, it hops
// up and sits above the doorway with the flower in its beak (engine.js
// places it). 24×32.
const GIANT_PARROT = [
  '........FFFFF...........',
  '......FFFFFFFF..........',
  '.....FFFFFFFFRR.........',
  '....YYFFFFFRRRRR........',
  '...YYYWKKYRRRRRRR.......',
  '...YYYWKKYRRRRRRR.......',
  '.BBYYYYYYYRRRRRRRR......',
  'BBBBYYYYYRRRRRRRRR......',
  'BBbBBYYYRRRRRRRRRR......',
  'BbbBBRRRRRRRRRRRRRR.....',
  '.bbBRRRRRRRRRRRRRRR.....',
  '..bBRRRRRRRRRRRRRRRR....',
  '....RRRRRRRRGGGGGRRR....',
  '....RRRRRRRGGGGGGGRR....',
  '...RRRRRRRGGgGGgGGGR....',
  '...RRRRRRRGGGGGGGGGG....',
  '...RRRRRRRGgGGrrGgGG....',
  '...RRRRRRRGGGGrrGGGG....',
  '...RRRRRRRGGgGGGGgGG....',
  '....RRRRRRGGGGGGGGGG....',
  '....RRRRRRGgGGgGGgGGG...',
  '....RRRRRRGGGGGGGGGGG...',
  '.....RRRRRRGGgGGgGGGG...',
  '.....RRRRRRGGGGGGGGGGT..',
  '......RRRRRRGGGGGGGGTTT.',
  '......RRRRRRRGGGGGGTTTT.',
  '.......RRRRRRR.GGGTTTTT.',
  '........RRRRR....TTTTTT.',
  '........PP.PP.....TTTTT.',
  '.......PPP.PPP.....TTTT.',
  '......PPPP.PPPP.....TTT.',
  '......P..P.P..P......TT.'
]

// The flower in its beak (drawn over the beak once it's been given).
const BEAK_FLOWER = { x: 0, y: 10, rows: ['.G..', 'PPP.', 'PYP.', 'PPP.'] }

const GIANT_PARROT_PALETTE = {
  R: '#4cc35a', G: '#1f7f36', g: '#145a26', F: '#3a7bf0', Y: '#f5d020', B: '#5a5a62', b: '#2a2a30',
  K: '#1a1030', W: '#fff4c2', T: '#9bd34f', r: '#e0303a', P: '#8a8a92'
}

let giantParrotCache = null

/** The giant parrot door: { plain, blink, withFlower, withFlowerBlink }, canvases 24×32. */
export function giantParrotSprites() {
  if (giantParrotCache) return giantParrotCache
  const blink = GIANT_PARROT.map((row, y) => (y === 4 || y === 5 ? row.replace(/[WK]/g, 'Y') : row))
  const addFlower = rows => rows.map((row, y) => {
    const fy = y - BEAK_FLOWER.y
    if (fy < 0 || fy >= BEAK_FLOWER.rows.length) return row
    const chars = [...row]
    ;[...BEAK_FLOWER.rows[fy]].forEach((ch, i) => { if (ch !== '.') chars[BEAK_FLOWER.x + i] = ch === 'P' ? 'p' : ch === 'Y' ? 'y' : 'f' })
    return chars.join('')
  })
  const palette = { ...GIANT_PARROT_PALETTE, p: '#ff5fa2', y: '#ffe14d', f: '#3f9a3a' }
  giantParrotCache = {
    plain: makeSprite(GIANT_PARROT, palette),
    blink: makeSprite(blink, palette),
    withFlower: makeSprite(addFlower(GIANT_PARROT), palette),
    withFlowerBlink: makeSprite(addFlower(blink), palette)
  }
  return giantParrotCache
}

// A tunnel's mouth (T): a stone arch around a black hole, 8×16.
const TUNNEL_MOUTH = [
  '..SSSS..',
  '.SsKKsS.',
  'SsKKKKsS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SKKKKKKS',
  'SsKKKKsS'
]

let tunnelMouthCache = null

/** The tunnel mouth sprite, 8×16. */
export function tunnelMouthSprite() {
  tunnelMouthCache ??= makeSprite(TUNNEL_MOUTH, { S: '#9a92a8', s: '#5e5872', K: '#05030c' })
  return tunnelMouthCache
}

// The condor that carries Billy through tunnels (tunnel.js): an Andean
// condor, flying right, 24×12: black, white wing patches and ruff, a bald
// red head, ivory beak, gray talons at the bottom (they grip Billy's head:
// see CONDOR_OFFSET in tunnel.js). Three wing poses for a flap.
const CONDOR_ART = {
  glide: [
      '........................',
      '........................',
      '........................',
      '.......KKKKKKKK.........',
      'K.K.KKKKKWWWWWWKK.RRR...',
      '.KKKKKKKWWWWWWWWKWWRRRR.',
      '..KKKKKKKKKKKKKKKWWReRBB',
      'kk..KKKKKKKKKKKKKKWRRRB.',
      'kkk...KKKKKKKKKKKK.rr...',
      '.kk.....KKKKKKKK........',
      '.........TT..TT.........',
      '........T.T.T.T.........'
    ],
  up: [
      '.......K.K.K............',
      '.......KKKKKK...........',
      '........KKKKKK..........',
      '.........WWWWKK.........',
      '..........WWWWKK..RRR...',
      '...KKKKKKKKWWWKKKWWRRRR.',
      'kk..KKKKKKKKKKKKKWWReRBB',
      'kkk..KKKKKKKKKKKKKWRRRB.',
      '.kk....KKKKKKKKKKK.rr...',
      '.........KKKKKKK........',
      '.........TT..TT.........',
      '........T.T.T.T.........'
    ],
  down: [
      '........................',
      '........................',
      '........................',
      '........................',
      '..................RRR...',
      '...KKKKKKKKKKKKKKWWRRRR.',
      'kk..KKKKKKKKKKKKKWWReRBB',
      'kkk..KKKKWWWWKKKKKWRRRB.',
      '.kk..KKKWWWWWKKKKK.rr...',
      '....KKKKKWWW...KK.......',
      '...KKKK..KTT..TT........',
      '..K.K.K..T.T.T.T........'
    ]
}

// K black, k tail, W white, R head, r wattle, e eye, B beak, T talons.
const CONDOR_PALETTE = { K: '#1c1a24', k: '#3a3644', W: '#f2efe6', R: '#b0605a', r: '#7a3a3a', e: '#1a1030', B: '#e8d8a8', T: '#8a8a92' }

let condorCache = null

/** The condor sprite (24×12) in wing pose `pose`: 'glide', 'up' or 'down'. */
export function condorSprite(pose) {
  condorCache ??= Object.fromEntries(Object.entries(CONDOR_ART).map(([name, rows]) => [name, makeSprite(rows, CONDOR_PALETTE)]))
  return condorCache[pose]
}

// Billy being carried: arms limp at his sides, legs dangling.
const BILLY_CARRIED = [...BILLY_TOP, ...BILLY_HANG.slice(12)]

let carriedCache = null

/** Billy dangling from the condor's talons, facing right, 8×16. */
export function carriedBillySprite() {
  carriedCache ??= makeSprite(BILLY_CARRIED, BILLY_PALETTE)
  return carriedCache
}

// The jungle in tunnels (tunnel.js, drawn in engine.js): a canopy of leaves
// above, a swamp below, spiders dangling on threads and giant Venus
// flytraps with big thorns, and things lurking: scorpions in the canopy,
// crocodiles and anacondas in the swamp. Two frames where something moves.
const JUNGLE_ART = {
  canopy: [[
      'lLLlHLLl',
      'LLHLLlLL',
      'lLLLLLHL',
      'LlLHLLLl',
      'LLlLLlLL',
      '.LL.lLL.',
      '..l..L..',
      '.....l..'
    ], [
      'LLlLLHLL',
      'lHLLlLLl',
      'LLLlLLLL',
      'LlLLHLlL',
      'lLL.LLLl',
      '.lL..LL.',
      '..L...l.',
      '..l.....'
    ]],
  swamp: [[
      'm..mm...',
      'MmMMMMmM',
      'MMMMbMMM',
      'MdMMMMMM',
      'MMMMMMdM',
      'MMbMMMMM',
      'MMMMdMMM',
      'dMMMMMMd'
    ]],
  // 16×10, head down; its thread (t) on top.
  spider: [[
      '.......tt.......',
      '..x....BB....x..',
      '.x.x..BBBB..x.x.',
      'x...xBBBBBBx...x',
      '....xBRRRRBx....',
      '..xxBBBRRBBBxx..',
      '.x..xBBBBBBx..x.',
      'x....BEBBEB....x',
      '......BBBB......',
      '.......BB.......'
    ], [
      '.......tt.......',
      'x......BB......x',
      '.x..x.BBBB.x..x.',
      '..xx.BBBBBB.xx..',
      '....xBRRRRBx....',
      '.xxxBBBRRBBBxxx.',
      'x...xBBBBBBx...x',
      '.....BEBBEB.....',
      '......BBBB......',
      '.......BB.......'
    ]],
  // 16×12: the head, jaws open upwards, thorns (T) on the rims. The stem is
  // drawn in engine.js.
  flytrap: [[
      'T..T........T..T',
      'GT.GT......TG.TG',
      'GGGGGT....TGGGGG',
      'gGPpPGT..TGPpPGg',
      '.gGPPpPGGPpPPGg.',
      '..gGPPPPPPPPGg..',
      '...gGGPPpPGGg...',
      '....gGGGGGGg....',
      '......gGGg......',
      '.......gg.......',
      '.....gGGGGg.....',
      '......gGGg......'
    ], [
      '................',
      'T..T........T..T',
      'GT.GT......TG.TG',
      'gGGGGT....TGGGGg',
      '.gGPpPGTTGPpPGg.',
      '..gGPPpPPpPPGg..',
      '...gGGPPPPGGg...',
      '....gGGGGGGg....',
      '......gGGg......',
      '.......gg.......',
      '.....gGGGGg.....',
      '......gGGg......'
    ]],
  // Lurking, facing left.
  scorpion: [[
      '......SSS...',
      '.....S...S..',
      '....Y....S..',
      '.........S..',
      'CC..PPPPPP..',
      '.CPPPPPPPPP.',
      'C.x.x.x.x...'
    ]],
  crocodile: [[
      '...............kk.......',
      '..k.k.k.k.k...keek......',
      '.kckckckckckckccccccccck',
      'cccccccccccccccccccccccc'
    ]],
  anaconda: [[
      '..aaa........aaa.....aa.',
      '..aAAa......aAAa...aAeaa',
      '.aAyAAa....aAyAAa..aAAAa',
      'aAAAAyAa..aAyAAAAa.aAAAa',
      'aaaaaaaaa.aaaaaaaa.aaaaa'
    ]]
}

const JUNGLE_PALETTE = {
  L: '#3f9a3a', l: '#1f5a26', H: '#7ad05a',                         // leaves
  S: '#8a4ad0', P: '#6a2aa0', C: '#b06ae8', Y: '#d8ff3a',          // scorpion
  t: '#d8d8e0', B: '#2a1a2e', R: '#e0303a', E: '#ff3b3b', x: '#6a5a7a',   // spider
  T: '#f2efe6', G: '#4caf3a', g: '#245a1e', p: '#ff8ab0',           // flytrap
  M: '#3a5a2a', m: '#7a9a4a', d: '#203a18', b: '#9ab86a',          // swamp
  k: '#2a4a20', c: '#5a7a2a', e: '#e8d040',                         // crocodile
  a: '#3a4a14', A: '#8a9a2a', y: '#2a2a10'                          // anaconda
}

// The flytrap's insides are pinker than the scorpion's purple P.
const FLYTRAP_PALETTE = { ...JUNGLE_PALETTE, P: '#ff5f8a' }

// The flytrap's stem and its little leaves, and the spider's thread.
export const JUNGLE_COLORS = { stem: '#2f8a2a', stemDark: '#1a5a1a', leaf: '#4caf3a', thread: '#d8d8e0' }

let jungleCache = null

/** The jungle sprites: { canopy: [canvas], swamp: [...], spider: [...], ... }. */
export function jungleSprites() {
  jungleCache ??= Object.fromEntries(Object.entries(JUNGLE_ART).map(([name, frames]) =>
    [name, frames.map(rows => makeSprite(rows, name === 'flytrap' ? FLYTRAP_PALETTE : JUNGLE_PALETTE))]))
  return jungleCache
}

// Objects (see objects.js): animation frames, each { rows, palette }. The
// first frame is also the object's icon in the inventory.
const KEY_ROWS = [
  '..YYY...',
  '.Y...Y..',
  '.Y...Y..',
  '..YYY...',
  '...Y....',
  '...YY...',
  '...Y....',
  '...YYY..'
]

const GOLDEN_KEY_ROWS = [
  'G.G.G...',
  'GGGGG...',
  'GgRgG...',
  '.GGG....',
  '..G.....',
  '..GGG...',
  '..G.....',
  '..GG....'
]

// A pink flower with a yellow heart, on a stem with a leaf.
const FLOWER_ROWS = [
  '..PPP...',
  '.PPYPP..',
  '.PYYYP..',
  '.PPYPP..',
  '..PPP...',
  '...G.L..',
  '..LG.L..',
  '...GG...'
]

const OBJECT_ART = {
  // The key cycles through these colors, so it's easy to spot.
  key: {
    framesEvery: 6,
    frames: ['#ffe14d', '#ff8a3d', '#ff4d8b', '#7df9ff'].map(color => ({ rows: KEY_ROWS, palette: { Y: color } }))
  },
  // A fancier key: a crown-shaped bow, solid gold, with a glint that runs
  // down it.
  goldenKey: {
    framesEvery: 5,
    frames: [-1, 0, 2, 4, 6, -1, -1, -1].map(glintRow => ({
      rows: GOLDEN_KEY_ROWS.map((row, y) => (y === glintRow ? row.replace(/G/g, 'W') : row)),
      palette: { G: '#f5c518', g: '#a87a08', W: '#fffbe0', R: '#e0303a' }
    }))
  },
  // The flower's petals shimmer between two pinks.
  flower: {
    framesEvery: 20,
    frames: ['#ff5fa2', '#ff8cc6'].map(petal => ({ rows: FLOWER_ROWS, palette: { P: petal, Y: '#ffe14d', G: '#3f9a3a', L: '#6ad05a' } }))
  }
}

let objectCache = {}

function objectFrames(type) {
  if (!objectCache[type]) objectCache[type] = OBJECT_ART[type].frames.map(f => makeSprite(f.rows, f.palette))
  return objectCache[type]
}

/** The sprite canvas for an object, `frame` frames into the game (for animation). */
export function objectSprite(o, frame) {
  const frames = objectFrames(o.type)
  return frames[Math.floor(frame / OBJECT_ART[o.type].framesEvery) % frames.length]
}

/** Inventory icons, as image URLs, by object type. */
export function objectIconUrls() {
  return Object.fromEntries(Object.keys(OBJECT_ART).map(type => [type, objectFrames(type)[0].toDataURL()]))
}

// Monsters (see monsters.js), facing right (mirrored when going left), one
// or more animation frames each. A palette can be a function of the room's
// colors. The parrot (a blue-fronted amazon: green, with a blue forehead)
// flaps: wings up, wings down.
const MONSTER_ART = {
  // A little saguaro, sitting on the floor.
  cactus: {
    framesEvery: 1,
    palette: colors => ({ G: colors.cactus, L: colors.cactusLight, s: colors.cactusShade }),
    frames: [
      [
        '...LG...',
        '.L.LG...',
        '.L.LG.G.',
        '.LGLG.G.',
        '..GLGGG.',
        '...LG...',
        '...LG...',
        '..sLGs..'
      ]
    ]
  },
  parrot: {
    framesEvery: 8,
    // R body, G wings, F blue forehead, T tail, Y beak, K eye.
    palette: { R: '#4cc35a', G: '#1f7f36', F: '#3a7bf0', Y: '#4a4a52', K: '#1a1030', T: '#9bd34f' },
    frames: [
      [
        '.GG.....',
        '..GG.RF.',
        '..GGRRKR',
        'TRRRRRRY',
        'TTRRRR.Y',
        'T.......',
        '........',
        '........'
      ],
      [
        '........',
        '.....RF.',
        '...RRRKR',
        'TRRRRRRY',
        'TTRGGR.Y',
        'T..GG...',
        '...G....',
        '........'
      ]
    ]
  },
  // A little bat with red eyes, flapping. It's symmetric, so its vertical
  // `dir` mirroring it doesn't matter.
  bat: {
    framesEvery: 6,
    // W wings, w wing bones, B body, E eyes.
    palette: { W: '#7a4fb8', w: '#4a2c78', B: '#2e1a4a', E: '#ff3b3b' },
    frames: [
      [
        'W......W',
        'WW.BB.WW',
        'wWWEEWWw',
        'w.WBBW.w',
        '...BB...',
        '........',
        '........',
        '........'
      ],
      [
        '........',
        '...BB...',
        '..WEEW..',
        '.WWBBWW.',
        'WwWBBWwW',
        'w..w.w.w',
        '........',
        '........'
      ]
    ]
  },
  // A scorpion (the same purple brute that lurks in the tunnel canopy),
  // facing right: pincers in front, tail curled over its back, a glowing
  // stinger. Its legs shuffle.
  scorpion: {
    framesEvery: 10,
    // S tail, Y stinger, P body, C pincers, E eye, x legs.
    palette: { S: '#8a4ad0', Y: '#d8ff3a', P: '#6a2aa0', C: '#b06ae8', E: '#ff3b3b', x: '#4a2a70' },
    frames: [
      [
        '..SS....',
        '.S..S...',
        '.S..Y...',
        '.S......',
        '.SPPPP.C',
        'PPPPPECC',
        '.PPPPP.C',
        'x.x.x.x.'
      ],
      [
        '..SS....',
        '.S..S...',
        '.S...Y..',
        '.S......',
        '.SPPPP.C',
        'PPPPPECC',
        '.PPPPP.C',
        '.x.x.x.x'
      ]
    ]
  }
}

/**
 * The monster sprites in a room's colors. Returns `m => canvas`: the sprite
 * for monster `m` in its current state (animation frame and direction).
 */
export function monsterSprites(colors) {
  const cache = {}
  return m => {
    const art = MONSTER_ART[m.type]
    if (!cache[m.type]) {
      const palette = typeof art.palette === 'function' ? art.palette(colors) : art.palette
      cache[m.type] = art.frames.map(rows => ({
        1: makeSprite(rows, palette),
        [-1]: makeSprite(rows, palette, true)
      }))
    }
    const frames = cache[m.type]
    return frames[Math.floor(m.tick / art.framesEvery) % frames.length][m.dir]
  }
}

// The gravestone Billy turns into: 11×12, with "RIP" carved in it and a bit
// of dirt at the bottom.
const GRAVESTONE = [
  '...SSSSS...',
  '.SSSSSSSSS.',
  'SSSSSSSSSSs',
  'SDDSSDSDDSs',
  'SDSDSDSDSDs',
  'SDDSSDSDDSs',
  'SDSDSDSDSSs',
  'SSSSSSSSSSs',
  'SSSSSSSSSSs',
  'SSSSSSSSSSs',
  'SSSSSSSSSSs',
  'mmmmmmmmmmm'
]

const GRAVE_PALETTE = { S: '#9a98b0', s: '#5e5c78', D: '#2c2a40', m: '#6b4a2e' }

// ── Death: Billy flashes, then morphs pixel by pixel into the gravestone ──
//
// Both are placed in one 12×16 frame: Billy (8 wide) at x = 2, the stone
// (11×12) at the bottom. So the frame is drawn at (billy.x - 2, billy.y).

export const DEATH_FRAME_OFFSET_X = 2
const DEATH_W = 12
const DEATH_H = 16
const FLASH_FRAMES = 24        // Billy blinks red and his own colors
const FLASH_EVERY = 4
const MORPH_STEPS = 12
const FRAMES_PER_MORPH_STEP = 4
export const DEATH_ANIMATION_FRAMES = FLASH_FRAMES + MORPH_STEPS * FRAMES_PER_MORPH_STEP

const DEATH_RED = '#ff4d4d'

// Each sprite as a 12×16 grid of colors (null = transparent).
function toGrid(rows, palette, offsetX, offsetY, flip = false) {
  const grid = Array.from({ length: DEATH_H }, () => Array(DEATH_W).fill(null))
  const w = rows[0].length
  rows.forEach((row, y) => {
    ;[...row].forEach((ch, x) => {
      if (ch === '.') return
      grid[offsetY + y][offsetX + (flip ? w - 1 - x : x)] = palette[ch]
    })
  })
  return grid
}

function gridToCanvas(grid) {
  const canvas = document.createElement('canvas')
  canvas.width = DEATH_W
  canvas.height = DEATH_H
  const ctx = canvas.getContext('2d')
  grid.forEach((row, y) => row.forEach((color, x) => {
    if (!color) return
    ctx.fillStyle = color
    ctx.fillRect(x, y, 1, 1)
  }))
  return canvas
}

// Small seeded random generator, so the morph looks the same every time.
function seededRandom(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

let deathCache = {}

function deathFrames(facing) {
  if (deathCache[facing]) return deathCache[facing]
  const billyRows = [...BILLY_TOP, ...BILLY_LEGS.stand]
  const flip = facing < 0
  const normal = toGrid(billyRows, BILLY_PALETTE, DEATH_FRAME_OFFSET_X, 0, flip)
  const redPalette = Object.fromEntries(Object.keys(BILLY_PALETTE).map(ch => [ch, ch === 'K' ? BILLY_PALETTE.K : DEATH_RED]))
  const red = toGrid(billyRows, redPalette, DEATH_FRAME_OFFSET_X, 0, flip)
  const stone = toGrid(GRAVESTONE, GRAVE_PALETTE, 0, DEATH_H - GRAVESTONE.length)

  // When each pixel switches from Billy to stone: partly random, partly by
  // height, so the stone seems to rise out of the ground as Billy crumbles.
  const random = seededRandom(7)
  const switchAt = Array.from({ length: DEATH_H }, (_, y) =>
    Array.from({ length: DEATH_W }, () => 0.55 * random() + 0.45 * (1 - y / (DEATH_H - 1))))

  const morph = []
  for (let step = 1; step <= MORPH_STEPS; step++) {
    const t = step / MORPH_STEPS
    morph.push(gridToCanvas(red.map((row, y) => row.map((c, x) => (switchAt[y][x] < t ? stone[y][x] : c)))))
  }

  deathCache[facing] = { normal: gridToCanvas(normal), red: gridToCanvas(red), morph }
  return deathCache[facing]
}

/** The 12×16 death-animation frame, `tick` frames after Billy died. */
export function deathSprite(facing, tick) {
  const frames = deathFrames(facing)
  if (tick < FLASH_FRAMES) {
    return Math.floor(tick / FLASH_EVERY) % 2 === 0 ? frames.red : frames.normal
  }
  const step = Math.floor((tick - FLASH_FRAMES) / FRAMES_PER_MORPH_STEP)
  return frames.morph[Math.min(step, MORPH_STEPS - 1)]
}
