// What a man looks like. A look is a small plain object, stored in the
// database with the man (and checked by the rules, which import the list
// lengths from here):
//   { face, skin, hair, pattern, shirt, pants, hat }
// face/skin/hair/pattern are indexes into the lists below; shirt/pants/hat
// are '#rrggbb' colors. man.js paints the pixels.

// Eight faces of quiet desperation. Each picks a hair style, a beard and
// eyes; man.js knows how to paint every option.
export const FACES = [
  { name: 'Gary',   hair: 'fringe',   beard: 'bushy',    eyes: 'baggy' },
  { name: 'Dennis', hair: 'combover', beard: 'scraggly', eyes: 'glasses' },
  { name: 'Rolf',   hair: 'beanie',   beard: 'long',     eyes: 'droopy' },
  { name: 'Keith',  hair: 'mullet',   beard: 'walrus',   eyes: 'baggy',  nose: 'red' },
  { name: 'Barry',  hair: 'cap',      beard: 'chinstrap', eyes: 'unibrow' },
  { name: 'Nigel',  hair: 'messy',    beard: 'scraggly', eyes: 'squint', extra: 'cigarette' },
  { name: 'Lars',   hair: 'ponytail', beard: 'forked',   eyes: 'baggy' },
  { name: 'Doug',   hair: 'bucket',   beard: 'goatee',   eyes: 'shades' }
]

export const SKINS = ['#f2c7a0', '#e3a878', '#c98a5a', '#9a6440', '#6e4428', '#f5d6c0']

// Hair (and beard) colors: mostly grey, because life.
export const HAIRS = ['#8c8a88', '#c9c6c0', '#5b3a22', '#a4512a', '#2a2422', '#b19566', '#6e6a66']

// Shirt patterns.
export const PATTERNS = ['solid', 'plaid', 'stripes', 'stained']

// Clothes: drab, faded, slept-in.
export const CLOTHES = [
  '#7a2e2a', '#4a5a3a', '#3b4a6b', '#6b5a3a', '#5a4a5e', '#8a6a2a', '#2f4f4f', '#6a6a6a',
  '#8b3a1a', '#3a3a5a', '#556b2f', '#7a5230', '#4e3b31', '#2e3b4e', '#9a8a6a', '#a0522d'
]

const pick = (list, rng) => list[Math.floor(rng() * list.length)]
const index = (list, rng) => Math.floor(rng() * list.length)

export function randomClothes(rng = Math.random) {
  const shirt = pick(CLOTHES, rng)
  let pants = pick(CLOTHES, rng)
  if (pants === shirt) pants = CLOTHES[(CLOTHES.indexOf(shirt) + 5) % CLOTHES.length]
  return { pattern: index(PATTERNS, rng), shirt, pants, hat: pick(CLOTHES, rng) }
}

export function randomFace(rng = Math.random, notFace = -1) {
  let face = index(FACES, rng)
  if (face === notFace) face = (face + 1 + index(FACES.slice(1), rng)) % FACES.length
  return { face, skin: index(SKINS, rng), hair: index(HAIRS, rng) }
}

export function randomLook(rng = Math.random) {
  return { ...randomFace(rng), ...randomClothes(rng) }
}

const isIndex = (v, list) => Number.isInteger(v) && v >= 0 && v < list.length
const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v)

// Client-side defense: only well-formed looks get painted.
export function isLook(l) {
  return Boolean(l) && typeof l === 'object' &&
    isIndex(l.face, FACES) && isIndex(l.skin, SKINS) && isIndex(l.hair, HAIRS) &&
    isIndex(l.pattern, PATTERNS) && isColor(l.shirt) && isColor(l.pants) && isColor(l.hat)
}

export const lookKey = (l) => `${l.face}.${l.skin}.${l.hair}.${l.pattern}.${l.shirt}${l.pants}${l.hat}`
