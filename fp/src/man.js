// Paints a man as 80's pixel art: a 24×48 sprite (feet on the bottom row),
// which the scene scales up or down with nearest-neighbor (chunky pixels).
//
//   view:  'front' (toward the camera), 'back', 'side' (facing right; the
//          scene mirrors it for left)
//   frame: 0 standing, 1 and 2 the two walking strides
//
// Every face option in looks.js has a painter here. Sprites are cached.
import { FACES, SKINS, HAIRS, PATTERNS } from './looks.js'

export const SPRITE_W = 24
export const SPRITE_H = 48

// ── Colors ─────────────────────────────────────────────────────────────────
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16)
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)))
  const r = c(n >> 16), g = c((n >> 8) & 255), b = c(n & 255)
  return `rgb(${r},${g},${b})`
}
const INK = '#1b1418'
const SHOE = '#2b2018'
const BELT = '#3a2618'

// A tiny deterministic random, so "scraggly" looks the same every frame.
function rng(seed) {
  let s = seed >>> 0 || 1
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}

// ── The painter ────────────────────────────────────────────────────────────
function painter(ctx) {
  return (x, y, w, h, color) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
}

export function paintMan(ctx, look, view = 'front', frame = 0) {
  const p = painter(ctx)
  const face = FACES[look.face]
  const skin = SKINS[look.skin]
  const c = {
    skin, skinD: shade(skin, 0.78), skinDD: shade(skin, 0.6),
    hair: HAIRS[look.hair], hairD: shade(HAIRS[look.hair], 0.7),
    shirt: look.shirt, shirtD: shade(look.shirt, 0.7), shirtL: shade(look.shirt, 1.25),
    pants: look.pants, pantsD: shade(look.pants, 0.7),
    hat: look.hat, hatD: shade(look.hat, 0.65), hatL: shade(look.hat, 1.3)
  }
  const pattern = PATTERNS[look.pattern]
  if (view === 'side') paintSide(p, c, face, pattern, frame)
  else paintFrontOrBack(p, c, face, pattern, frame, view === 'back')
}

// Legs and shoes: frame 1 lifts the left foot, frame 2 the right.
function legsFront(p, c, frame) {
  const lift = (leg) => (frame === leg ? 2 : 0)
  p(6, 30, 12, 5, c.pants) // seat
  p(6, 30, 12, 1, BELT)
  p(11, 30, 2, 1, '#b8a060') // belt buckle, the last shiny thing he owns
  // left leg
  p(7, 35, 4, 10 - lift(1), c.pants)
  p(7, 35, 1, 10 - lift(1), c.pantsD)
  p(6, 45 - lift(1), 5, 3, SHOE)
  // right leg
  p(13, 35, 4, 10 - lift(2), c.pants)
  p(16, 35, 1, 10 - lift(2), c.pantsD)
  p(13, 45 - lift(2), 5, 3, SHOE)
}

function shirtPattern(p, c, pattern, x, y, w, h) {
  if (pattern === 'plaid') {
    for (let i = x + 1; i < x + w; i += 3) p(i, y, 1, h, c.shirtD)
    for (let j = y + 1; j < y + h; j += 3) p(x, j, w, 1, c.shirtD)
  } else if (pattern === 'stripes') {
    for (let j = y + 1; j < y + h; j += 2) p(x, j, w, 1, c.shirtL)
  } else if (pattern === 'stained') {
    p(x + Math.floor(w / 2) - 2, y + 7, 3, 2, shade('#8a6a20', 0.9)) // mustard, 2009
    p(x + 2, y + 3, 1, 1, shade('#5a3a20', 1))
  }
}

function paintFrontOrBack(p, c, face, pattern, frame, back) {
  const swing = frame === 1 ? 1 : frame === 2 ? -1 : 0
  legsFront(p, c, frame)

  // Torso, with the obligatory belly.
  p(6, 17, 12, 13, c.shirt)
  p(5, 22, 14, 8, c.shirt)
  shirtPattern(p, c, pattern, 5, 17, 14, 13)
  p(5, 28, 14, 2, c.shirtD) // the shadow of the belly
  if (!back) p(11, 19, 1, 1, c.shirtD) // a button
  // Arms, hanging in defeat.
  p(3, 18 + swing, 3, 11, c.shirt)
  p(18, 18 - swing, 3, 11, c.shirt)
  p(3, 18 + swing, 1, 11, c.shirtD)
  p(20, 18 - swing, 1, 11, c.shirtD)
  p(3, 29 + swing, 3, 2, c.skin)
  p(18, 29 - swing, 3, 2, c.skin)

  // Head.
  p(7, 4, 10, 12, c.skin)
  p(6, 8, 1, 3, c.skinD) // ears
  p(17, 8, 1, 3, c.skinD)
  if (back) {
    p(8, 15, 8, 2, c.skinD) // the neck
    hairBack(p, c, face)
    if (['long', 'forked', 'bushy', 'scraggly'].includes(face.beard)) {
      p(6, 12, 1, 4, c.hair) // beard peeking out on the sides
      p(17, 12, 1, 4, c.hair)
    }
    return
  }
  p(7, 15, 10, 1, c.skinD) // the jaw
  eyes(p, c, face)
  // Nose.
  p(11, 9, 2, 3, face.nose === 'red' ? '#c8494a' : c.skinD)
  if (face.nose === 'red') p(11, 9, 1, 1, '#e87a70')
  beard(p, c, face)
  hairFront(p, c, face)
  if (face.extra === 'cigarette') {
    p(14, 13, 3, 1, '#e8e0d0')
    p(17, 13, 1, 1, '#ff6a1a')
  }
}

function eyes(p, c, face) {
  // Sad brows: the inner ends are higher.
  const brows = () => {
    p(8, 7, 1, 1, c.hairD); p(9, 6, 2, 1, c.hairD)
    p(13, 6, 2, 1, c.hairD); p(15, 7, 1, 1, c.hairD)
  }
  switch (face.eyes) {
    case 'glasses':
      brows()
      p(8, 8, 3, 3, INK); p(13, 8, 3, 3, INK); p(11, 9, 2, 1, INK)
      p(9, 9, 1, 1, '#a8d0e0'); p(14, 9, 1, 1, '#a8d0e0')
      return
    case 'shades': // sunglasses, at night, by a fire
      p(8, 8, 3, 2, INK); p(13, 8, 3, 2, INK); p(11, 8, 2, 1, INK)
      p(8, 8, 1, 1, '#5a5a6a'); p(13, 8, 1, 1, '#5a5a6a')
      return
    case 'droopy': // half-closed: life has been long
      brows()
      p(9, 9, 2, 1, INK); p(13, 9, 2, 1, INK)
      p(9, 8, 2, 1, c.skinD); p(13, 8, 2, 1, c.skinD)
      p(9, 10, 2, 1, c.skinDD); p(13, 10, 2, 1, c.skinDD)
      return
    case 'unibrow':
      p(8, 7, 8, 1, c.hairD)
      p(9, 9, 1, 1, INK); p(14, 9, 1, 1, INK)
      p(9, 10, 2, 1, c.skinD); p(13, 10, 2, 1, c.skinD)
      return
    case 'squint': // one eye shut against the smoke of his own cigarette
      brows()
      p(9, 9, 1, 1, INK); p(9, 10, 2, 1, c.skinD)
      p(13, 9, 2, 1, INK)
      return
    default: // baggy
      brows()
      p(9, 9, 1, 1, INK); p(14, 9, 1, 1, INK)
      p(9, 10, 2, 1, c.skinD); p(13, 10, 2, 1, c.skinD)
      p(9, 11, 2, 1, c.skinDD); p(13, 11, 2, 1, c.skinDD)
  }
}

// The mouth: a frown. Always a frown.
function frown(p, y) {
  p(10, y, 4, 1, INK)
  p(9, y + 1, 1, 1, INK)
  p(14, y + 1, 1, 1, INK)
}

function stubble(p, c, seed) {
  const r = rng(seed)
  for (let y = 11; y <= 15; y++) for (let x = 7; x <= 16; x++) if (r() < 0.35) p(x, y, 1, 1, c.skinD)
}

function beard(p, c, face) {
  const H = c.hair, D = c.hairD
  switch (face.beard) {
    case 'bushy':
      p(7, 10, 10, 8, H); p(8, 18, 8, 1, H); p(6, 10, 1, 5, H); p(17, 10, 1, 5, H)
      p(8, 16, 8, 2, D)
      p(10, 11, 4, 1, D) // moustache shadow
      frown(p, 13)
      return
    case 'long': // a wizard who never got his letter
      p(7, 10, 10, 7, H); p(8, 17, 8, 3, H); p(9, 20, 6, 3, H); p(10, 23, 4, 2, H); p(11, 25, 2, 1, H)
      p(11, 18, 1, 6, D); p(13, 17, 1, 5, D)
      frown(p, 13)
      return
    case 'forked':
      p(7, 10, 10, 7, H); p(9, 17, 2, 5, H); p(13, 17, 2, 5, H)
      p(9, 22, 2, 1, D); p(13, 22, 2, 1, D)
      frown(p, 13)
      return
    case 'scraggly': {
      stubble(p, c, face.name.length * 97)
      const r = rng(face.name.length * 31 + 7)
      for (let y = 10; y <= 17; y++)
        for (let x = 7; x <= 16; x++) if (r() < (y > 15 && (x < 8 || x > 15) ? 0 : 0.55)) p(x, y, 1, 1, H)
      frown(p, 13)
      return
    }
    case 'walrus': // a moustache that eats the mouth
      stubble(p, c, 3)
      p(8, 11, 8, 2, H); p(8, 13, 1, 2, H); p(15, 13, 1, 2, H)
      p(9, 11, 6, 1, D)
      p(10, 14, 4, 1, INK)
      return
    case 'chinstrap':
      p(7, 9, 1, 6, H); p(16, 9, 1, 6, H); p(8, 14, 1, 2, H); p(15, 14, 1, 2, H); p(9, 15, 6, 2, H)
      frown(p, 13)
      return
    case 'goatee':
      stubble(p, c, 11)
      p(10, 12, 4, 1, H); p(10, 14, 4, 3, H); p(11, 17, 2, 1, H)
      p(10, 13, 4, 1, INK)
      return
  }
}

function hairFront(p, c, face) {
  const H = c.hair, D = c.hairD
  switch (face.hair) {
    case 'fringe': // bald on top, the horseshoe of shame
      p(12, 5, 2, 1, shade('#ffffff', 0.95)) // the shine
      p(6, 6, 2, 3, H); p(16, 6, 2, 3, H)
      return
    case 'combover': // fooling no one
      p(7, 4, 10, 1, H)
      for (let x = 8; x < 16; x += 2) p(x, 3, 1, 1, H)
      p(7, 5, 4, 1, D); p(6, 5, 1, 4, H); p(17, 5, 1, 4, H)
      return
    case 'beanie':
      p(6, 1, 12, 5, c.hat); p(6, 5, 12, 2, c.hatD)
      for (let x = 7; x < 18; x += 2) p(x, 5, 1, 2, c.hat)
      p(11, 0, 2, 1, c.hatL)
      p(6, 7, 1, 2, H); p(17, 7, 1, 2, H)
      return
    case 'mullet': // business in front
      p(7, 2, 10, 3, H); p(6, 3, 1, 6, H); p(17, 3, 1, 6, H)
      p(5, 10, 1, 8, H); p(18, 10, 1, 8, H) // the party, peeking out behind
      p(8, 4, 2, 1, D); p(12, 4, 3, 1, D)
      return
    case 'cap': // trucker cap
      p(7, 1, 10, 4, c.hat); p(9, 2, 6, 2, '#e8e0d0'); p(11, 2, 2, 1, c.hatD)
      p(5, 5, 14, 1, c.hatD); p(6, 6, 12, 1, shade(c.hat, 0.4))
      p(6, 7, 1, 2, H); p(17, 7, 1, 2, H)
      return
    case 'messy':
      p(6, 2, 12, 3, H); p(5, 4, 2, 5, H); p(17, 4, 2, 5, H)
      p(7, 0, 1, 2, H); p(10, 1, 2, 1, H); p(14, 0, 1, 2, H); p(16, 1, 2, 1, H); p(4, 3, 1, 2, H); p(19, 5, 1, 2, H)
      p(8, 4, 1, 1, D); p(12, 3, 2, 1, D); p(15, 4, 1, 1, D)
      return
    case 'ponytail': // receding temples, tied at the back
      p(7, 3, 10, 1, H); p(10, 4, 4, 1, H); p(7, 4, 1, 3, H); p(16, 4, 1, 3, H)
      p(6, 5, 1, 4, H); p(17, 5, 1, 4, H)
      return
    case 'bucket': // fishing hat; he hasn't caught a thing since 1994
      p(7, 1, 10, 4, c.hat); p(4, 5, 16, 2, c.hatD); p(7, 4, 10, 1, c.hatL)
      p(8, 2, 1, 1, '#d0c050') // a fly hook
      return
  }
}

function hairBack(p, c, face) {
  const H = c.hair, D = c.hairD
  switch (face.hair) {
    case 'fringe':
      p(7, 8, 10, 5, H); p(6, 7, 1, 5, H); p(17, 7, 1, 5, H); p(10, 5, 3, 1, '#ffffff')
      return
    case 'combover':
      p(7, 4, 10, 2, H); p(7, 8, 10, 6, H); for (let x = 7; x < 17; x += 2) p(x, 6, 1, 2, H)
      return
    case 'ponytail':
      p(7, 3, 10, 11, H); p(11, 13, 2, 1, '#c03030'); p(11, 14, 2, 8, H); p(11, 21, 2, 1, D)
      return
    case 'mullet':
      p(6, 2, 12, 12, H); p(5, 8, 14, 10, H); p(6, 18, 12, 2, D) // the party
      return
    case 'messy':
      p(5, 2, 14, 12, H); p(7, 0, 1, 2, H); p(14, 0, 1, 2, H); p(4, 4, 1, 3, H); p(19, 5, 1, 3, H)
      p(9, 6, 2, 1, D); p(13, 9, 2, 1, D)
      return
    case 'beanie':
      p(6, 1, 12, 6, c.hat); p(6, 6, 12, 1, c.hatD); p(11, 0, 2, 1, c.hatL); p(7, 7, 10, 6, H)
      return
    case 'cap':
      p(7, 1, 10, 5, c.hat); p(10, 6, 4, 1, c.hatD); p(7, 6, 10, 7, H); p(10, 6, 4, 1, '#e8e0d0')
      return
    case 'bucket':
      p(7, 1, 10, 4, c.hat); p(4, 5, 16, 2, c.hatD); p(7, 7, 10, 6, H)
      return
  }
}

// Side view, facing right.
function paintSide(p, c, face, pattern, frame) {
  // Legs: standing, or striding.
  if (frame === 0) {
    p(9, 30, 6, 15, c.pants); p(9, 30, 1, 15, c.pantsD)
    p(9, 45, 7, 3, SHOE)
  } else {
    const fwd = frame === 1
    // back leg
    p(fwd ? 8 : 9, 31, 4, 14, c.pantsD)
    p(fwd ? 6 : 8, 45, 5, 3, SHOE)
    // front leg
    p(fwd ? 12 : 11, 31, 4, 14, c.pants)
    p(fwd ? 13 : 12, 45, 6, 3, SHOE)
    p(9, 30, 6, 3, c.pants)
  }
  p(9, 30, 7, 1, BELT)
  // Torso + belly sticking out to the front.
  p(8, 17, 8, 13, c.shirt)
  p(16, 21, 2, 8, c.shirt)
  p(18, 23, 1, 5, c.shirt)
  shirtPattern(p, c, pattern, 8, 17, 11, 13)
  p(16, 28, 3, 1, c.shirtD)
  // Arm (swinging when walking).
  const ax = frame === 1 ? 12 : frame === 2 ? 9 : 10
  p(ax, 18, 3, 11, c.shirtD)
  p(ax, 29, 3, 2, c.skinD)
  // Head, facing right.
  p(8, 4, 9, 12, c.skin)
  p(17, 8, 1, 4, c.skin) // the nose
  if (face.nose === 'red') p(17, 9, 1, 2, '#c8494a')
  p(11, 8, 2, 3, c.skinD) // ear
  p(10, 15, 6, 2, c.skinD) // neck
  // Eye and brow.
  if (face.eyes === 'glasses') { p(14, 8, 3, 3, INK); p(15, 9, 1, 1, '#a8d0e0'); p(12, 9, 2, 1, INK) }
  else if (face.eyes === 'shades') { p(14, 8, 3, 2, INK); p(12, 8, 2, 1, INK) }
  else {
    p(15, 9, 1, 1, INK)
    p(14, 7, 2, 1, c.hairD)
    if (face.eyes === 'baggy') p(14, 10, 2, 1, c.skinD)
  }
  // Beard, by length.
  const H = c.hair, D = c.hairD
  switch (face.beard) {
    case 'long': p(12, 11, 6, 6, H); p(13, 17, 5, 4, H); p(14, 21, 3, 3, H); p(15, 24, 2, 1, D); break
    case 'forked': p(12, 11, 6, 6, H); p(14, 17, 2, 4, H); p(17, 17, 1, 4, H); break
    case 'bushy': p(11, 10, 7, 7, H); p(12, 17, 5, 1, D); break
    case 'scraggly': {
      const r = rng(face.name.length * 13)
      for (let y = 10; y <= 16; y++) for (let x = 11; x <= 17; x++) if (r() < 0.55) p(x, y, 1, 1, H)
      break
    }
    case 'walrus': p(15, 12, 3, 2, H); p(17, 14, 1, 1, H); break
    case 'chinstrap': p(11, 10, 1, 5, H); p(12, 15, 5, 1, H); break
    case 'goatee': p(16, 12, 2, 1, H); p(15, 14, 3, 3, H); break
  }
  p(16, 13, 2, 1, INK) // the mouth corner, pointing down
  if (face.extra === 'cigarette') { p(18, 13, 3, 1, '#e8e0d0'); p(21, 13, 1, 1, '#ff6a1a') }
  // Hair / hat, from the side.
  switch (face.hair) {
    case 'fringe': p(8, 7, 3, 6, H); p(13, 5, 2, 1, '#ffffff'); break
    case 'combover': p(8, 4, 8, 1, H); p(8, 5, 3, 8, H); break
    case 'beanie': p(7, 1, 10, 6, c.hat); p(7, 5, 10, 2, c.hatD); p(11, 0, 2, 1, c.hatL); break
    case 'mullet': p(8, 2, 8, 3, H); p(7, 4, 3, 7, H); p(6, 10, 3, 8, H); p(6, 17, 3, 1, D); break
    case 'cap': p(8, 1, 9, 5, c.hat); p(14, 2, 3, 2, '#e8e0d0'); p(16, 5, 5, 1, c.hatD); break
    case 'messy': p(7, 2, 10, 3, H); p(6, 3, 4, 9, H); p(9, 0, 1, 2, H); p(13, 1, 2, 1, H); p(5, 4, 1, 3, H); break
    case 'ponytail': p(8, 3, 6, 2, H); p(8, 5, 3, 7, H); p(6, 10, 2, 1, '#c03030'); p(5, 11, 2, 8, H); break
    case 'bucket': p(8, 1, 9, 4, c.hat); p(5, 5, 15, 2, c.hatD); break
  }
}

// ── Cache ──────────────────────────────────────────────────────────────────
const cache = new Map()

// A 24×48 canvas with the man painted on it.
export function manSprite(look, view, frame) {
  const key = `${look.face}.${look.skin}.${look.hair}.${look.pattern}.${look.shirt}${look.pants}${look.hat}|${view}|${frame}`
  let cv = cache.get(key)
  if (!cv) {
    if (cache.size > 2000) cache.clear()
    cv = document.createElement('canvas')
    cv.width = SPRITE_W
    cv.height = SPRITE_H
    paintMan(cv.getContext('2d'), look, view, frame)
    cache.set(key, cv)
  }
  return cv
}
