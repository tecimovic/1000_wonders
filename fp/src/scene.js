// The picture: a suburban backyard at night, a fire pit with crackling fire in the middle,
// and the men, seen from a fixed 80's-style third-person camera. Rendered at
// SCREEN_W × SCREEN_H and scaled up, pixelated, by CSS. Plain JS, no Vue.
//
//   const scene = createScene(canvas, labels, hooks)
//     canvas: the low-res picture; labels: a canvas laid over it at full
//     screen resolution, for crisp names and mumbles
//     hooks: { onMove(x, z), onPop(strength), onWhoosh(), onHiss(),
//              onCarry('box' | 'water' | null),
//              onThrow('box' | 'water') → Promise (rejects if it was refused),
//              onDrink() → Promise (rejects if it was refused),
//              onCigar() → Promise (rejects if refused; code 'two-cigars' if he has one),
//              onGreet(uid, line) (uid = your own: a thought) }
//   scene.setMen(map, myUid)     men from the database (Map uid → man)
//   scene.setFire(fire, now)     the fire/ data, and the server clock (a function)
//   scene.setMe({ x, z } | null) start walking yourself (or stop: spectator)
//   scene.keys                   a Set of held directions: 'up' 'down' 'left' 'right'
//   scene.setBooze(booze)        the booze/ data (drinks)
//   scene.walkTo(sx, sy)         click: walk there, fetch cardboard / water, or have a drink
//   scene.clickableAt(sx, sy)    'man' (any man, yourself included), 'box' (the cardboard),
//                                'water' (the pool), 'booze', 'cigars' or null
//   scene.drunk()                the general drunkenness now (0..DRUNK_MAX)
//   scene.fire()                 the fire now: { level (0..FIRE_MAX), since (server ms, or null) }
//   scene.destroy()
import {
  SCREEN_W, SCREEN_H, HORIZON_Y, MAN_HEIGHT, WALK_SPEED, PIT_RADIUS, X_MAX, Z_MIN, Z_MAX, FIRE_MAX, FLAME_MAX_HEIGHT,
  DRUNK_MAX, DRINK_ANIM_MS, CIGAR_STEPS
} from './config.js'
import { project, unproject, step, clampToWorld, CAMERA_Z, KEEP_OUT } from './world.js'
import { throwList, fireState, drinkList, drunkLevel, cigarLeft } from './pit.js'
import { DRINKS } from './drinks.js'
import { GREETINGS, SELF_THOUGHT } from './greetings.js'
import { manSprite, SPRITE_W, SPRITE_H } from './man.js'

// Things the men mumble, now and then. Local only: everybody hears different ones.
const GRUMBLES = [
  '*sigh*', 'My back...', 'Is it Monday?', 'Hmm.', 'My knee.', 'Remember 1987?',
  'Anyway.', 'Yep.', 'I had a band once.', 'Should\'ve been a dentist.', 'Ugh.',
  'Nice fire.', 'Is that rain?', 'Mm.', 'My ex took the dog.', 'Pass the... nah.',
  'The lawn needs mowing.', 'Same as last year.', 'Long week.', 'Whatever.'
]
// ...when there's no fire at all...
const COLD = ["It's out.", 'Cold.', 'Somebody get cardboard.', 'Who let it die?', 'Typical.', 'Brr.']
// ...and when it's big and dangerous.
const HOT = ['Bit much?', 'My eyebrows!', "Now THAT's a fire.", 'Call the fire dept?', 'Warm, at least.', 'Is the fence OK?']

// The cardboard stack (and where a man stands to pick up a box).
// Front left, in plain view (it's the one thing you can click).
const BOXES = { x: -3.4, z: -1.5 }
const PICKUP = { x: -2.5, z: -1.2 }
const BOX_PILE = [
  { dx: -0.42, y: 0, w: 0.78, h: 0.58, d: 0.6 }, { dx: 0.42, y: 0, w: 0.7, h: 0.64, d: 0.6 },
  { dx: -0.1, y: 0.58, w: 0.75, h: 0.5, d: 0.55 }, { dx: 0.5, y: 0.64, w: 0.5, h: 0.38, d: 0.5 },
  { dx: -0.35, y: 1.08, w: 0.55, h: 0.42, d: 0.5 }
]
const CARDBOARD = [196, 150, 86]
// The kiddie pool: where the water comes from (and where a man stands to fill his bucket).
const POOL = { x: 5.3, z: 1.2, r: 0.9 }
const WATER_PICKUP = { x: 4.15, z: 0.85 }
// The booze: a pyramid of beer cans and some bottles, front right, in front
// of the gnome (and where a man stands to grab one).
const BOOZE = { x: 3.1, z: -3.5 }
const BOOZE_PICKUP = { x: 2.25, z: -3.2 }
// The cigars: a crate with an open cigar box and a pile of cigars, in front,
// between the cardboard and the booze.
const CIGARS = { x: -1.3, z: -3.5 }
const CIGAR_PICKUP = { x: -0.4, z: -3.25 }
const PICKUPS = { box: PICKUP, water: WATER_PICKUP, booze: BOOZE_PICKUP, cigars: CIGAR_PICKUP }
const TOBACCO = [125, 75, 38]
const TWO_CIGARS = "Can't smoke 2 cigars at the same time, stupid!"
// Mumbles of a man with a cigar.
const SMOKER = ['*cough*', 'Cuban. Allegedly.', 'Smells like success.', 'My doctor would hate this.', 'Like a CEO.', '*cough* ...fine.']
const CANS = [[200, 50, 50], [50, 90, 180], [210, 170, 60], [60, 140, 70]]
const BOTTLES = [
  { dx: 0.5, h: 0.46, rgb: [40, 120, 60] }, { dx: 0.62, h: 0.5, rgb: [230, 210, 140] }, // rakija, clear
  { dx: 0.74, h: 0.44, rgb: [110, 60, 30] }
]
const BUCKET = [150, 160, 172]
const WATER = [90, 160, 235]
// Said by somebody else when the fire gets doused.
const DOUSED = ['Hey!', 'Why?!', 'Who did that?!', 'Oh, come on.', 'Typical.']
// Grumbles when everybody's had a few.
const DRUNK = [
  'I love you guys.', 'Who wants to hear me sing?', 'One more.', 'Where are my keys?',
  "I'm not drunk.", "Let's call my ex!", 'You are my best friend.', 'The fire is spinning.'
]
const TAPE = [222, 200, 140]
// How long a thrown box flies (s).
const ARC_S = 0.75

// A small deterministic random for the scenery.
function rng(seed) {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}
const lerp = (a, b, t) => a + (b - a) * t

export function createScene(canvas, labels, hooks = {}) {
  canvas.width = SCREEN_W
  canvas.height = SCREEN_H
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  // A scratch canvas for lighting one sprite at a time.
  const scratch = document.createElement('canvas')
  scratch.width = SPRITE_W
  scratch.height = SPRITE_H
  const sctx = scratch.getContext('2d')

  const sky = paintSky()
  const scenery = makeScenery()
  const stones = makeStones()

  const shown = new Map() // uid → display state (smoothed position, walk cycle, mumbles)
  let myUid = null
  let me = null // { x, z, target } while joined
  const keys = new Set()
  const flames = []
  const sparks = []
  const smoke = []
  const arcs = [] // boxes flying into the fire
  let throws = [] // well-formed throws, oldest first
  let seenThrows = null // keys already known (null until the first load)
  let started = null // fire/started: when it was last lit
  let serverNow = () => Date.now()
  let heat = 0 // the fire as drawn, 0..1 (eases toward level / FIRE_MAX)
  let boost = 0 // a burst of flames after a box lands
  let boxesRect = null // the stack's bounding box on screen
  let poolRect = null // the pool's
  let douse = 0 // the fire choking after a bucket of water lands
  let boozeRect = null // the booze stack's bounding box on screen
  let cigarsRect = null // the cigar crate's
  let drinks = [] // well-formed drinks, oldest first
  let seenDrinks = null // keys already known (null until the first load)
  let nextPop = 0
  let nextGrumble = 3
  let flicker = 1
  let time = 0
  let last = performance.now()
  let raf = 0

  // ── Men ──────────────────────────────────────────────────────────────────
  function setMen(men, uid) {
    myUid = uid
    for (const id of shown.keys()) if (!men.has(id)) shown.delete(id)
    for (const [id, m] of men) {
      const s = shown.get(id)
      const carry = m.carry === 'box' || m.carry === 'water' ? m.carry : null
      const cigar = Number.isFinite(m.cigar) ? m.cigar : null
      const g = m.greet
      const greetAt = g && Number.isFinite(g.at) ? g.at : null
      if (s) Object.assign(s, { name: m.name, look: m.look, tx: m.x, tz: m.z, carry, cigar })
      else shown.set(id, { name: m.name, look: m.look, tx: m.x, tz: m.z, x: m.x, z: m.z, carry, cigar, greetAt, puff: Math.random(), walk: 0, moving: false, dx: 0, dz: 0, say: null, sayUntil: 0 })
      // A new greeting (not one from before we came): a speech bubble, with
      // the other man's name; to himself, a thought bubble.
      const t = shown.get(id)
      if (s && greetAt !== null && greetAt !== t.greetAt) {
        t.greetAt = greetAt
        if (serverNow() - greetAt < 8000 && typeof g.to === 'string' && Number.isInteger(g.g) && GREETINGS[g.g]) {
          if (g.to === id) think(t, SELF_THOUGHT)
          else say(t, GREETINGS[g.g].replaceAll('{n}', men.get(g.to)?.name || 'pal'), 4)
        }
      }
    }
  }

  // New throws (after the first load) send a box flying from the thrower.
  function setFire(fire, now) {
    serverNow = now
    throws = throwList(fire.throws)
    started = typeof fire.started === 'number' ? fire.started : null
    if (!seenThrows) {
      seenThrows = new Set(throws.map((t) => t.key))
      return
    }
    for (const t of throws) {
      if (seenThrows.has(t.key)) continue
      seenThrows.add(t.key)
      if (serverNow() - t.at > 8000) continue
      const s = shown.get(t.by)
      const from = t.by === myUid && me ? me : s || BOXES
      arcs.push({ fx: from.x, fz: from.z, t: 0, water: t.water, by: t.by })
      if (s) s.carry = null
    }
  }

  // New drinks (after the first load): the drinker raises his drink and says
  // what it is, on every screen.
  function setBooze(booze) {
    drinks = drinkList(booze.drinks)
    if (!seenDrinks) {
      seenDrinks = new Set(drinks.map((d) => d.key))
      return
    }
    for (const d of drinks) {
      if (seenDrinks.has(d.key)) continue
      seenDrinks.add(d.key)
      const s = shown.get(d.by)
      if (!s || serverNow() - d.at > 8000) continue
      s.drinking = { from: time, kind: DRINKS[d.d].kind }
      say(s, DRINKS[d.d].say)
    }
  }
  const drunk = () => drunkLevel(drinks, serverNow())

  const fireNow = () => fireState(throws, serverNow(), started)
  const level = () => fireNow().level

  function setMe(pos) {
    me = pos ? { x: pos.x, z: pos.z, path: [], job: null, carry: null, hop: 0 } : null
    keys.clear()
  }

  // A path from (x, z) to t that goes around the fire pit, not through it.
  function plan(x, z, t, depth = 0) {
    const ex = t.x - x
    const ez = t.z - z
    const len2 = ex * ex + ez * ez || 1
    const u = Math.max(0, Math.min(1, -(x * ex + z * ez) / len2))
    const cx = x + u * ex
    const cz = z + u * ez
    const r = Math.hypot(cx, cz)
    if (r >= KEEP_OUT + 0.15 || depth > 2) return [t]
    let nx = r > 1e-3 ? cx / r : -ez / Math.sqrt(len2)
    let nz = r > 1e-3 ? cz / r : ex / Math.sqrt(len2)
    const w = clampToWorld(nx * (KEEP_OUT + 0.9), nz * (KEEP_OUT + 0.9))
    return [...plan(x, z, w, depth + 1), ...plan(w.x, w.z, t, depth + 1)]
  }
  const goTo = (t) => (me.path = plan(me.x, me.z, t))

  const inRect = (r, sx, sy) => r && sx >= r.x0 - 2 && sx <= r.x1 + 2 && sy >= r.y0 - 2 && sy <= r.y1 + 2
  const clickableAt = (sx, sy) =>
    manAt(sx, sy) ? 'man' : inRect(boxesRect, sx, sy) ? 'box' : inRect(poolRect, sx, sy) ? 'water' : inRect(boozeRect, sx, sy) ? 'booze'
      : inRect(cigarsRect, sx, sy) ? 'cigars' : null
  // How much of this man's cigar is left (0..CIGAR_STEPS; 0 = no cigar).
  const cigarOf = (s) => (s ? cigarLeft(s.cigar, serverNow()) : 0)

  function walkTo(sx, sy) {
    if (!me) return
    // Clicking a man: a greeting (or, yourself, a thought). He doesn't move.
    const man = manAt(sx, sy)
    if (man) {
      if (time - lastGreet < 1.2) return
      lastGreet = time
      hooks.onGreet?.(man.id, Math.floor(Math.random() * GREETINGS.length))
      return
    }
    const what = clickableAt(sx, sy)
    if (what) {
      // One cigar at a time: refused on the spot, nobody walks anywhere.
      if (what === 'cigars' && cigarOf(shown.get(myUid))) return say(shown.get(myUid), TWO_CIGARS)
      if (me.job?.kind === what) return
      cancelJob()
      startJob(what)
      return
    }
    cancelJob()
    const g = unproject(sx, sy)
    if (g) goTo(clampToWorld(g.x, g.z))
  }

  // ── Errands: fetch a box (or a bucket of water), carry it over, throw it in
  function startJob(kind) {
    me.job = { kind, phase: 'fetch', t: 0, tries: 0 }
    goTo(PICKUPS[kind])
  }
  function cancelJob() {
    if (!me?.job) return
    me.job = null
    setCarry(null)
  }
  function setCarry(what) {
    if (me.carry === what) return
    me.carry = what
    hooks.onCarry?.(what)
  }
  function say(s, text, secs = 3) {
    if (!s) return
    s.say = text
    s.think = false
    s.sayUntil = time + secs
  }
  function think(s, text) {
    if (!s) return
    s.say = text
    s.think = true
    s.sayUntil = time + 4
  }

  // The man under a point on the screen (the nearest one, if they overlap).
  function manAt(sx, sy) {
    let best = null
    for (const [id, s] of shown) {
      if (s.hit && inRect(s.hit, sx, sy) && (!best || s.z < best.s.z)) best = { id, s }
    }
    return best
  }
  let lastGreet = 0

  function updateJob(dt) {
    const job = me.job
    if (!job || me.path.length) return
    if (job.phase === 'fetch') {
      const at = PICKUPS[job.kind]
      if (Math.hypot(me.x - at.x, me.z - at.z) > 0.6) {
        if (++job.tries > 2) return cancelJob()
        return goTo(at)
      }
      if (job.kind === 'cigars') {
        // Light it, right here; everyone sees it in his mouth when the
        // database says so.
        job.phase = 'drinking'
        job.t = 1
        Promise.resolve(hooks.onCigar?.())
          .catch((e) => say(shown.get(myUid), e?.code === 'two-cigars' ? TWO_CIGARS : "Lighter's dead. Typical."))
        return
      }
      if (job.kind === 'booze') {
        // A drink, right here: the drinking itself is shown when the drink
        // comes back from the database (on every screen alike).
        job.phase = 'drinking'
        job.t = DRINK_ANIM_MS / 1000
        Promise.resolve(hooks.onDrink?.()).catch(() => say(shown.get(myUid), "Bottle's empty. Typical."))
        return
      }
      job.phase = 'pickup'
      job.t = 0.45
    } else if (job.phase === 'drinking') {
      if ((job.t -= dt) <= 0) me.job = null
    } else if (job.phase === 'pickup') {
      if ((job.t -= dt) > 0) return
      setCarry(job.kind)
      job.phase = 'deliver'
      const r = Math.hypot(me.x, me.z) || 1
      goTo({ x: (me.x / r) * (KEEP_OUT + 0.25), z: (me.z / r) * (KEEP_OUT + 0.25) })
    } else if (job.phase === 'deliver') {
      job.phase = 'throw'
      job.t = 0.35
      me.hop = time
      setCarry(null)
      Promise.resolve(hooks.onThrow?.(job.kind))
        .catch(() => say(shown.get(myUid), job.kind === 'water' ? 'The bucket leaks. Typical.' : 'Damp cardboard. Typical.'))
    } else if (job.phase === 'throw') {
      if ((job.t -= dt) <= 0) me.job = null
    }
  }

  function updateMe(dt) {
    if (!me) return
    let vx = 0
    let vz = 0
    if (keys.has('left')) vx -= 1
    if (keys.has('right')) vx += 1
    if (keys.has('up')) vz += 1
    if (keys.has('down')) vz -= 1
    if (vx || vz) {
      me.path = []
      cancelJob()
    } else {
      while (me.path.length && Math.hypot(me.path[0].x - me.x, me.path[0].z - me.z) < 0.08) me.path.shift()
      if (me.path.length) {
        vx = me.path[0].x - me.x
        vz = me.path[0].z - me.z
      }
    }
    updateJob(dt)
    const len = Math.hypot(vx, vz)
    if (!len) return
    const target = !keys.size && me.path.length
    const dist = Math.min(WALK_SPEED * dt, target ? len : Infinity)
    const n = step(me.x, me.z, (vx / len) * dist, (vz / len) * dist)
    if (target && Math.hypot(n.x - me.x, n.z - me.z) < dist * 0.05) me.path = [] // stuck on the ring
    me.x = n.x
    me.z = n.z
    hooks.onMove?.(me.x, me.z)
  }

  function updateShown(dt) {
    for (const [id, s] of shown) {
      const tx = id === myUid && me ? me.x : s.tx
      const tz = id === myUid && me ? me.z : s.tz
      const dx = tx - s.x
      const dz = tz - s.z
      const d = Math.hypot(dx, dz)
      if (d > 4) { s.x = tx; s.z = tz; s.moving = false; continue } // teleported (or just arrived)
      const moved = id === myUid && me ? d : Math.min(d, WALK_SPEED * 1.4 * dt)
      if (d > 0.01) {
        s.x += (dx / d) * moved
        s.z += (dz / d) * moved
        s.dx = dx
        s.dz = dz
        s.walk += moved
        s.moving = true
        s.stillFor = 0
      } else {
        s.stillFor = (s.stillFor || 0) + dt
        if (s.stillFor > 0.15) s.moving = false
      }
    }
    // Cigars puff: a thin wisp from the tip now and then, and a proper
    // puff from his mouth every few seconds.
    for (const m of shown.values()) {
      if (!cigarOf(m)) continue
      if ((m.puff -= dt) > 0) continue
      const big = Math.random() < 0.3
      m.puff = big ? 2.5 + Math.random() * 2 : 0.3 + Math.random() * 0.3
      const { view, flip } = viewOf(m)
      const fx = view === 'side' ? (flip ? -1 : 1) : 0.6
      const fz = view === 'front' ? -1 : view === 'back' ? 1 : 0
      const n = big ? 5 : 1
      for (let j = 0; j < n; j++) {
        smoke.push({
          x: m.x + fx * (big ? 0.18 : 0.3) + (Math.random() - 0.5) * 0.08 * n, z: m.z + fz * 0.2,
          y: MAN_HEIGHT * 0.72 + Math.random() * 0.05, age: 0, life: big ? 1.6 + Math.random() : 1.4 + Math.random() * 0.6,
          drift: (Math.random() - 0.5) * 0.3 + (big ? fx * 0.4 : 0), big: big ? 0.18 + Math.random() * 0.12 : 0.08, puff: true
        })
      }
    }

    // Somebody mumbles something.
    nextGrumble -= dt
    if (nextGrumble <= 0 && shown.size) {
      nextGrumble = 5 + Math.random() * 9
      const list = [...shown.values()]
      const s = list[Math.floor(Math.random() * list.length)]
      const pool = cigarOf(s) && Math.random() < 0.4 ? SMOKER
        : drunk() > DRUNK_MAX * 0.6 && Math.random() < 0.5 ? DRUNK
        : heat === 0 && Math.random() < 0.6 ? COLD : heat > 0.8 && Math.random() < 0.6 ? HOT : GRUMBLES
      if (!(s.say && s.sayUntil > time)) say(s, pool[Math.floor(Math.random() * pool.length)], 3.2)
    }
  }

  // Front, back or side (mirrored): where he walks, or else toward the fire.
  function viewOf(s) {
    let vx = s.moving ? s.dx : -s.x
    let vz = s.moving ? s.dz : -s.z
    if (Math.abs(vx) > Math.abs(vz) * 1.2) return { view: 'side', flip: vx < 0 }
    return { view: vz < 0 ? 'front' : 'back', flip: false }
  }

  // ── Fire ─────────────────────────────────────────────────────────────────
  // The fire follows its level: 0 is no fire at all; FIRE_MAX is flames
  // FLAME_MAX_HEIGHT tall, a wide base, lots of sparks and smoke.
  function updateFire(dt) {
    const f = level() / FIRE_MAX
    heat += (f - heat) * Math.min(1, dt * 1.5)
    if (f === 0 && heat < 0.004) heat = 0
    boost = Math.max(0, boost - dt / 1.5)
    douse = Math.max(0, douse - dt / 2)
    flicker = lerp(flicker, 0.85 + Math.random() * 0.3, 0.25)
    if (heat > 0) {
      const H = 0.3 + (FLAME_MAX_HEIGHT - 0.3) * heat
      const base = 0.18 + 0.8 * heat
      const rate = (40 + 560 * heat) * (1 + boost * 2) * (1 - 0.85 * douse)
      for (let i = 0; i < rate * dt; i++) {
        const a = Math.random() * Math.PI * 2
        const rr = Math.sqrt(Math.random())
        const life = 0.45 + Math.random() * 0.55
        const tall = H * (1 + boost * 0.5) * (1 - rr * 0.55) * (0.6 + Math.random() * 0.5)
        flames.push({ x: Math.cos(a) * rr * base, z: Math.sin(a) * rr * base, y: 0.12, vy: tall / life, life, age: 0, size: (0.16 + 0.24 * heat) * (1 + Math.random() * 0.6), ph: Math.random() * 6 })
      }
      if (Math.random() < (1 + 9 * heat) * dt)
        smoke.push({ x: (Math.random() - 0.5) * base, z: (Math.random() - 0.5) * base, y: H * 0.85, age: 0, life: 4 + Math.random() * 2, drift: 0.1 + Math.random() * 0.2, big: 0.6 + heat })
      nextPop -= dt
      if (nextPop <= 0) {
        nextPop = (0.08 + Math.random() ** 2 * 1.1) / (0.4 + heat * 1.4)
        const strength = Math.random() * (0.4 + 0.6 * heat)
        hooks.onPop?.(strength)
        sparkBurst(1 + Math.floor(strength * 8), 0.6 + heat)
      }
    }
    for (let i = arcs.length - 1; i >= 0; i--) {
      const a = arcs[i]
      a.t += dt
      if (a.t < ARC_S) continue
      arcs.splice(i, 1)
      if (a.water) {
        // Splash: the flames choke, and a cloud of steam goes up (hiss).
        douse = 1
        if (heat > 0) {
          for (let j = 0; j < 14; j++)
            smoke.push({ x: (Math.random() - 0.5) * 1.2, z: (Math.random() - 0.5) * 0.8, y: 0.3 + Math.random() * 0.8, age: 0, life: 1.5 + Math.random() * 1.5, drift: (Math.random() - 0.5) * 0.6, big: 0.6 + Math.random() * 0.8, steam: true })
          hooks.onHiss?.()
        }
        const others = [...shown.entries()].filter(([id]) => id !== a.by)
        if (others.length && heat > 0) say(others[Math.floor(Math.random() * others.length)][1], DOUSED[Math.floor(Math.random() * DOUSED.length)])
      } else {
        boost = 1
        sparkBurst(28, 1.6)
        hooks.onPop?.(1)
        hooks.onWhoosh?.()
      }
    }
    const age = (list, fn) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]
        p.age += dt
        if (p.age >= p.life) list.splice(i, 1)
        else fn(p)
      }
    }
    age(flames, (p) => { p.y += p.vy * dt; p.x += Math.sin(time * 9 + p.ph) * 0.15 * dt - p.x * 0.8 * dt; p.z -= p.z * 0.8 * dt })
    age(sparks, (p) => { p.y += p.vy * dt; p.vy *= 1 - 0.6 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.vx += (Math.random() - 0.5) * 3 * dt })
    age(smoke, (p) => { p.y += 0.45 * dt; p.x += p.drift * dt })
  }

  function sparkBurst(n, power) {
    for (let i = 0; i < n; i++)
      sparks.push({ x: (Math.random() - 0.5) * 0.6, z: (Math.random() - 0.5) * 0.6, y: 0.3, vx: (Math.random() - 0.5) * 1.6, vz: (Math.random() - 0.5) * 1.2, vy: (1.5 + Math.random() * 2.5) * power, age: 0, life: 0.8 + Math.random() * 1.4 })
  }

  // A thrown box (or splash of water), in flight: from over the thrower's
  // head into the fire.
  function drawArcs() {
    for (const a of arcs) {
      const u = a.t / ARC_S
      const x = lerp(a.fx, 0, u)
      const z = lerp(a.fz, 0, u)
      const y = lerp(MAN_HEIGHT + 0.2, 0.4, u) + 1.4 * 4 * u * (1 - u)
      const q = project(x, y, z)
      if (a.water) {
        // A chunky blob of water, stretching out, with a few drops behind.
        const r = 0.18 * q.k
        for (let j = 0; j < 7; j++) {
          const back = j * 0.035
          const ub = Math.max(0, u - back)
          const qb = project(lerp(a.fx, 0, ub), lerp(MAN_HEIGHT + 0.2, 0.4, ub) + 1.4 * 4 * ub * (1 - ub) + Math.sin(j * 2.3) * 0.08, lerp(a.fz, 0, ub))
          const sz = Math.max(1, Math.round((j ? r * (1 - j / 8) : r * 1.6) * (0.8 + 0.4 * u)))
          ctx.fillStyle = shadeRgb(j % 2 ? [150, 200, 250] : WATER, 0.6 + light(x, z) * 0.5)
          ctx.fillRect(Math.round(qb.sx - sz / 2), Math.round(qb.sy - sz / 2), sz, sz)
        }
        continue
      }
      const w = 0.5 * q.k
      const h = 0.36 * q.k
      ctx.save()
      ctx.translate(Math.round(q.sx), Math.round(q.sy))
      ctx.rotate(Math.round(u * 8) * (Math.PI / 4)) // tumbling, in chunky steps
      ctx.fillStyle = shadeRgb(CARDBOARD, 0.5 + light(x, z) * 0.6)
      ctx.fillRect(Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h))
      ctx.fillStyle = shadeRgb(TAPE, 0.5 + light(x, z) * 0.6)
      ctx.fillRect(Math.round(-w / 2), -1, Math.round(w), Math.max(1, Math.round(h / 6)))
      ctx.restore()
    }
  }

  const FIRE_COLORS = ['#fff6c8', '#ffe066', '#ffb02e', '#ff7a1a', '#e0420f', '#a0220c', '#4a1410']

  function drawPit() {
    const c = project(0, 0, 0)
    // Stones at the back, then the inside, then the stones at the front.
    for (const s of stones) if (s.z >= 0) drawStone(s)
    // Ash bed and embers.
    const ry = project(0, 0, -PIT_RADIUS * 0.85).sy - c.sy
    ctx.fillStyle = heat > 0 ? '#1a100c' : '#24201e' // cold grey ash when it's out
    ellipse(c.sx, c.sy, PIT_RADIUS * 0.85 * c.k, ry)
    if (heat > 0) {
      ctx.fillStyle = `rgba(255,80,20,${0.35 * Math.sqrt(heat) * flicker})`
      ellipse(c.sx, c.sy, PIT_RADIUS * (0.3 + 0.4 * heat) * c.k, ry * (0.35 + 0.4 * heat))
    }
    const er = rng(7)
    const embers = Math.round(26 * Math.min(1, heat * 3))
    for (let i = 0; i < embers; i++) {
      const a = er() * Math.PI * 2
      const r = Math.sqrt(er()) * 0.75
      const e = project(Math.cos(a) * r, 0.02, Math.sin(a) * r)
      const hot = Math.sin(time * (2 + er() * 4) + i) > 0.2
      ctx.fillStyle = hot ? '#ff8a2a' : '#a02a10'
      ctx.fillRect(Math.round(e.sx), Math.round(e.sy), 2, 1)
    }
    // Logs, stacked like a teepee.
    ctx.strokeStyle = '#3a2014'
    ctx.lineWidth = Math.max(2, Math.round(0.14 * c.k))
    const top = project(0, 0.65, 0)
    for (const a of [0.3, 1.9, 3.3, 4.6]) {
      const b = project(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6)
      ctx.beginPath()
      ctx.moveTo(Math.round(b.sx), Math.round(b.sy))
      ctx.lineTo(Math.round(top.sx), Math.round(top.sy))
      ctx.stroke()
    }
    // Flames: chunky blocks, added up (overlaps burn white-hot).
    ctx.globalCompositeOperation = 'lighter'
    for (const p of flames) {
      const t = p.age / p.life
      const q = project(p.x, p.y, p.z)
      const size = Math.max(1, Math.round(p.size * (1 - t * 0.7) * q.k))
      ctx.fillStyle = FIRE_COLORS[Math.min(FIRE_COLORS.length - 1, Math.floor(t * FIRE_COLORS.length))]
      ctx.globalAlpha = 0.55 - 0.3 * heat // a big fire would otherwise burn white
      ctx.fillRect(Math.round(q.sx - size / 2), Math.round(q.sy - size / 2), size, size)
    }
    ctx.globalAlpha = 1
    for (const p of sparks) {
      if (Math.random() < 0.15) continue // they twinkle
      const q = project(p.x, p.y, p.z)
      ctx.fillStyle = p.age / p.life < 0.6 ? '#ffe9a0' : '#ff8030'
      ctx.fillRect(Math.round(q.sx), Math.round(q.sy), 1, 1)
    }
    ctx.globalCompositeOperation = 'source-over'
    for (const s of stones) if (s.z < 0) drawStone(s)
  }

  function drawSmoke() {
    for (const p of smoke) {
      const t = p.age / p.life
      const q = project(p.x, p.y, p.z)
      const size = Math.round((0.3 + t * 1.1) * p.big * q.k)
      ctx.fillStyle = p.steam ? `rgba(225,228,235,${0.4 * (1 - t)})`
        : p.puff ? `rgba(200,200,210,${0.45 * (1 - t)})` : `rgba(110,100,120,${0.16 * (1 - t)})`
      ctx.fillRect(Math.round(q.sx - size / 2), Math.round(q.sy - size / 2), size, size)
    }
  }

  function drawStone(s) {
    const q = project(s.x, 0, s.z)
    const w = Math.max(2, Math.round(s.w * q.k))
    const h = Math.max(2, Math.round(s.h * q.k))
    ctx.fillStyle = s.color
    ctx.fillRect(Math.round(q.sx - w / 2), Math.round(q.sy - h), w, h)
    // Lit by the fire on the side that faces it.
    ctx.fillStyle = `rgba(255,140,60,${(s.z >= 0 ? 0.15 : 0.35) * Math.sqrt(heat) * flicker})`
    ctx.fillRect(Math.round(q.sx - w / 2), Math.round(q.sy - h), w, Math.max(1, Math.round(h / 3)))
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fillRect(Math.round(q.sx - w / 2), Math.round(q.sy - 1), w, 1)
  }

  // ── Scenery ──────────────────────────────────────────────────────────────
  // How lit a spot is: by the fire (brighter and farther the bigger it is);
  // with no fire, only the neighbors' windows and the moon.
  function light(x, z) {
    if (heat <= 0) return 0.2
    const d = Math.hypot(x, z)
    return Math.max(0.2, Math.min(1, Math.sqrt(heat) * 1.15 * (1.25 - d / (3.5 + 6 * heat)) * flicker))
  }

  function drawProp(p) {
    const q = project(p.x, 0, p.z)
    const L = light(p.x, p.z)
    const col = (rgb, base = 0.45, gain = 0.7) => shadeRgb(rgb, base + L * gain)
    const R = (x0, y0, x1, y1) => ctx.fillRect(Math.round(x0), Math.round(y0), Math.max(1, Math.round(x1 - x0)), Math.max(1, Math.round(y1 - y0)))
    if (p.type === 'cigars') {
      // A wooden crate, an open cigar box on it and a pile of fat cigars
      // with red bands. Click it for a cigar. Bright, like the cardboard.
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      const box = (x, y, w, h, rgb, z = p.z) => {
        const a = project(x - w / 2, y, z)
        const b = project(x + w / 2, y + h, z)
        ctx.fillStyle = col(rgb, 0.8, 0.3)
        R(a.sx, b.sy, b.sx, a.sy)
        x0 = Math.min(x0, a.sx); x1 = Math.max(x1, b.sx); y0 = Math.min(y0, b.sy); y1 = Math.max(y1, a.sy)
      }
      box(p.x, 0, 0.8, 0.5, [150, 105, 60]) // the crate
      for (const yy of [0.16, 0.33]) box(p.x, yy, 0.8, 0.03, [105, 70, 40]) // its slats
      box(p.x, 0.5, 0.78, 0.42, [170, 60, 40], p.z + 0.05) // the open lid, behind
      box(p.x, 0.8, 0.34, 0.09, [225, 190, 90], p.z + 0.04) // its gold label
      box(p.x, 0.5, 0.78, 0.1, [90, 50, 25]) // the box
      for (let row = 0; row < 3; row++) {
        const n = 3 - row
        for (let i = 0; i < n; i++) {
          const cx = p.x + (i - (n - 1) / 2) * 0.25
          const cy = 0.6 + row * 0.09
          box(cx, cy, 0.24, 0.08, TOBACCO)
          box(cx - 0.06, cy, 0.035, 0.08, [200, 40, 40]) // the band
          box(cx + 0.115, cy, 0.012, 0.08, [70, 40, 20]) // the cut end
        }
      }
      cigarsRect = { x0, y0, x1, y1 }
      if (me && !me.job) {
        ctx.strokeStyle = `rgba(230,150,90,${0.35 + 0.3 * Math.sin(time * 3 + 4.5)})`
        ctx.lineWidth = 1
        ctx.strokeRect(Math.round(x0) - 1.5, Math.round(y0) - 1.5, Math.round(x1 - x0) + 3, Math.round(y1 - y0) + 3)
      }
    } else if (p.type === 'booze') {
      // A pyramid of beer cans and a few bottles: click it to have a drink.
      // Bright even without a fire, like the cardboard.
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      const box = (x, y, w, h, rgb) => {
        const a = project(x - w / 2, y, p.z)
        const b = project(x + w / 2, y + h, p.z)
        ctx.fillStyle = col(rgb, 0.8, 0.3)
        R(a.sx, b.sy, b.sx, a.sy)
        x0 = Math.min(x0, a.sx); x1 = Math.max(x1, b.sx); y0 = Math.min(y0, b.sy); y1 = Math.max(y1, a.sy)
        return { a, b }
      }
      const cw = 0.15
      const ch = 0.22
      let n = 0
      for (let row = 0; row < 4; row++) {
        for (let i = 0; i < 4 - row; i++) {
          const cx = p.x - 0.42 + (i + row / 2) * (cw + 0.02)
          const { a, b } = box(cx, row * ch, cw, ch, CANS[n++ % CANS.length])
          ctx.fillStyle = col([215, 215, 225], 0.8, 0.3) // the silver top
          R(a.sx, b.sy, b.sx, b.sy + Math.max(1, (a.sy - b.sy) / 6))
        }
      }
      for (const bt of BOTTLES) {
        const bx = p.x + bt.dx - 0.2
        box(bx, 0, 0.11, bt.h * 0.65, bt.rgb)
        box(bx, bt.h * 0.65, 0.05, bt.h * 0.35, bt.rgb) // the neck
        box(bx, bt.h * 0.25, 0.11, bt.h * 0.18, [235, 228, 210]) // the label
      }
      boozeRect = { x0, y0, x1, y1 }
      if (me && !me.job) {
        ctx.strokeStyle = `rgba(255,200,90,${0.35 + 0.3 * Math.sin(time * 3 + 3)})`
        ctx.lineWidth = 1
        ctx.strokeRect(Math.round(x0) - 1.5, Math.round(y0) - 1.5, Math.round(x1 - x0) + 3, Math.round(y1 - y0) + 3)
      }
    } else if (p.type === 'boxes') {
      // The cardboard stack: click it to feed the fire. Its screen box is
      // remembered for clicks.
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const b of BOX_PILE) {
        const bx = p.x + b.dx
        const f0 = project(bx - b.w / 2, b.y, p.z - b.d / 2)
        const f1 = project(bx + b.w / 2, b.y + b.h, p.z - b.d / 2)
        const k0 = project(bx - b.w / 2, b.y + b.h, p.z + b.d / 2)
        const k1 = project(bx + b.w / 2, b.y + b.h, p.z + b.d / 2)
        // Bright even without a fire (the porch light is on it).
        ctx.fillStyle = col(CARDBOARD, 0.8, 0.3) // the front
        R(f0.sx, f1.sy, f1.sx, f0.sy)
        ctx.fillStyle = col([226, 186, 120], 0.8, 0.3) // the top
        ctx.beginPath()
        ctx.moveTo(Math.round(f0.sx), Math.round(f1.sy))
        ctx.lineTo(Math.round(f1.sx), Math.round(f1.sy))
        ctx.lineTo(Math.round(k1.sx), Math.round(k1.sy))
        ctx.lineTo(Math.round(k0.sx), Math.round(k0.sy))
        ctx.fill()
        ctx.fillStyle = col(TAPE, 0.8, 0.3)
        const mid = (f0.sx + f1.sx) / 2
        R(mid - 0.04 * f0.k, f1.sy, mid + 0.04 * f0.k, f1.sy + (f0.sy - f1.sy) * 0.35)
        ctx.fillStyle = col([110, 80, 44], 0.8, 0.3) // a scribbled "STUFF"
        R(f0.sx + 0.08 * f0.k, f1.sy + (f0.sy - f1.sy) * 0.55, f0.sx + 0.25 * f0.k, f1.sy + (f0.sy - f1.sy) * 0.55 + 1)
        x0 = Math.min(x0, f0.sx); x1 = Math.max(x1, f1.sx); y0 = Math.min(y0, k0.sy); y1 = Math.max(y1, f0.sy)
      }
      boxesRect = { x0, y0, x1, y1 }
      // A gentle pulsing outline while you could click it.
      if (me && !me.job) {
        ctx.strokeStyle = `rgba(255,220,120,${0.35 + 0.3 * Math.sin(time * 3)})`
        ctx.lineWidth = 1
        ctx.strokeRect(Math.round(x0) - 1.5, Math.round(y0) - 1.5, Math.round(x1 - x0) + 3, Math.round(y1 - y0) + 3)
      }
    } else if (p.type === 'house') {
      // A neighbor's house, beyond the fence. Their lights don't care about our fire.
      const a = project(p.x - p.w / 2, 0, p.z)
      const b = project(p.x + p.w / 2, p.h, p.z)
      ctx.fillStyle = shadeRgb(p.wall, 0.3)
      R(a.sx, b.sy, b.sx, a.sy)
      const top = project(p.x, p.h + p.roof, p.z)
      const ea = project(p.x - p.w / 2 - 0.4, p.h, p.z)
      const eb = project(p.x + p.w / 2 + 0.4, p.h, p.z)
      ctx.fillStyle = '#1a1620'
      ctx.beginPath()
      ctx.moveTo(Math.round(ea.sx), Math.round(ea.sy))
      ctx.lineTo(Math.round(top.sx), Math.round(top.sy))
      ctx.lineTo(Math.round(eb.sx), Math.round(eb.sy))
      ctx.fill()
      const ch = project(p.x + p.w * 0.25, p.h + p.roof * 0.9, p.z)
      R(ch.sx, ch.sy, ch.sx + 0.7 * ch.k, project(0, p.h + p.roof * 0.4, p.z).sy)
      for (const w of p.windows) {
        const wa = project(p.x - p.w / 2 + w.x, w.y + 1.1, p.z)
        const wb = project(p.x - p.w / 2 + w.x + 1.1, w.y, p.z)
        if (w.tv) ctx.fillStyle = Math.sin(time * 7 + Math.sin(time * 2.3) * 4) > 0 ? '#6a8ce8' : '#3a58b0' // someone's watching the game
        else ctx.fillStyle = w.on ? '#e8c060' : '#141220'
        R(wa.sx, wa.sy, wb.sx, wb.sy)
      }
    } else if (p.type === 'pole') {
      // A utility pole, with wires sagging off both sides of the screen.
      const base = project(p.x, 0, p.z)
      const top = project(p.x, p.h, p.z)
      ctx.fillStyle = '#16121a'
      R(base.sx - 0.15 * base.k, top.sy, base.sx + 0.15 * base.k, base.sy)
      const arm = project(p.x, p.h - 0.6, p.z)
      R(arm.sx - 1.2 * arm.k, arm.sy, arm.sx + 1.2 * arm.k, arm.sy + Math.max(1, 0.15 * arm.k))
      ctx.strokeStyle = '#100c14'
      ctx.lineWidth = 1
      for (const dx of [-1.1, 0, 1.1]) {
        const y0 = arm.sy - (dx ? 0 : 0.3 * arm.k)
        const x0 = arm.sx + dx * arm.k
        ctx.beginPath()
        ctx.moveTo(-10, y0 + 6)
        ctx.quadraticCurveTo((x0 - 10) / 2, y0 + 14, x0, y0)
        ctx.quadraticCurveTo((x0 + SCREEN_W + 10) / 2, y0 + 14, SCREEN_W + 10, y0 + 4)
        ctx.stroke()
      }
    } else if (p.type === 'fence') {
      // The back fence, all the way across.
      const a = project(-30, 0, p.z)
      const b = project(30, 1.8, p.z)
      ctx.fillStyle = col([118, 84, 54], 0.3, 0.6)
      R(a.sx, b.sy, b.sx, a.sy)
      ctx.fillStyle = col([70, 48, 30], 0.3, 0.6)
      for (let x = -30; x < 30; x += 0.2) {
        const q2 = project(x, 0, p.z)
        R(q2.sx, b.sy, q2.sx + 1, a.sy)
      }
      for (const y of [0.35, 1.45]) {
        const q2 = project(0, y, p.z)
        R(a.sx, q2.sy, b.sx, q2.sy + Math.max(1, 0.1 * q2.k))
      }
    } else if (p.type === 'bush') {
      const r = p.r * q.k
      ctx.fillStyle = col([28, 58, 30], 0.35, 0.6)
      ellipse(q.sx, q.sy - r * 0.8, r * 1.2, r)
      ctx.fillStyle = col([40, 76, 40], 0.35, 0.6)
      ellipse(q.sx - r * 0.3, q.sy - r * 1.1, r * 0.6, r * 0.5)
    } else if (p.type === 'shed') {
      const a = project(p.x - 1.3, 0, p.z)
      const b = project(p.x + 1.3, 2.1, p.z)
      ctx.fillStyle = col([96, 104, 88])
      R(a.sx, b.sy, b.sx, a.sy)
      ctx.fillStyle = col([70, 76, 64])
      for (let x = -1.3; x < 1.3; x += 0.3) { const q2 = project(p.x + x, 0, p.z); R(q2.sx, b.sy, q2.sx + 1, a.sy) }
      const d0 = project(p.x - 0.45, 1.8, p.z)
      const d1 = project(p.x + 0.45, 0, p.z)
      ctx.fillStyle = col([52, 56, 46])
      R(d0.sx, d0.sy, d1.sx, d1.sy)
      const top = project(p.x, 2.8, p.z)
      const ea = project(p.x - 1.5, 2.1, p.z)
      const eb = project(p.x + 1.5, 2.1, p.z)
      ctx.fillStyle = col([60, 40, 36])
      ctx.beginPath()
      ctx.moveTo(Math.round(ea.sx), Math.round(ea.sy))
      ctx.lineTo(Math.round(top.sx), Math.round(top.sy))
      ctx.lineTo(Math.round(eb.sx), Math.round(eb.sy))
      ctx.fill()
    } else if (p.type === 'grill') {
      // A kettle grill, cold. Nobody's grilling tonight.
      ctx.fillStyle = col([40, 40, 44], 0.5, 0.8)
      for (const dx of [-0.22, 0.22]) {
        const l0 = project(p.x + dx, 0, p.z)
        const l1 = project(p.x + dx * 0.4, 0.7, p.z)
        R(Math.min(l0.sx, l1.sx), l1.sy, Math.max(l0.sx, l1.sx) + 1, l0.sy)
      }
      const c0 = project(p.x, 0.8, p.z)
      ctx.fillStyle = col([30, 30, 34], 0.5, 0.8)
      ellipse(c0.sx, c0.sy, 0.32 * c0.k, 0.3 * c0.k)
      ctx.fillStyle = col([90, 90, 100], 0.5, 0.8)
      R(c0.sx - 0.33 * c0.k, c0.sy - 1, c0.sx + 0.33 * c0.k, c0.sy)
      const hd = project(p.x, 1.12, p.z)
      R(hd.sx - 0.06 * hd.k, hd.sy, hd.sx + 0.06 * hd.k, hd.sy + 0.04 * hd.k + 1)
    } else if (p.type === 'chair') {
      // A white plastic lawn chair, slightly too small for anyone here.
      const W = [226, 222, 210]
      ctx.fillStyle = col(W, 0.35, 0.75)
      for (const dx of [-0.25, 0.25]) {
        const l0 = project(p.x + dx, 0, p.z)
        R(l0.sx, project(p.x, 0.42, p.z).sy, l0.sx + Math.max(1, 0.05 * l0.k), l0.sy)
      }
      const s0 = project(p.x - 0.3, 0.46, p.z)
      const s1 = project(p.x + 0.3, 0.38, p.z)
      R(s0.sx, s0.sy, s1.sx, s1.sy)
      const b0 = project(p.x - 0.27, 0.95, p.z + 0.25)
      const b1 = project(p.x + 0.27, 0.46, p.z + 0.25)
      ctx.fillStyle = col([200, 196, 186], 0.35, 0.75)
      R(b0.sx, b0.sy, b1.sx, b1.sy)
      ctx.fillStyle = col([150, 146, 140], 0.35, 0.75)
      for (let i = 1; i < 4; i++) { const y = b0.sy + ((b1.sy - b0.sy) * i) / 4; R(b0.sx + 1, y, b1.sx - 1, y + 1) }
    } else if (p.type === 'pool') {
      // A kiddie pool. The water is from August. Click it to fetch a bucket
      // of water; its screen box is remembered for clicks. Bright even
      // without a fire, like the cardboard.
      const ry = Math.max(1, (project(p.x, 0, p.z - p.r).sy - project(p.x, 0, p.z + p.r).sy) / 2)
      const cy = q.sy - 0.15 * q.k
      ctx.fillStyle = col([70, 140, 225], 0.75, 0.3)
      ellipse(q.sx, cy, p.r * q.k, ry)
      ctx.fillStyle = col([40, 100, 150], 0.75, 0.3)
      ellipse(q.sx, cy, p.r * 0.85 * q.k, ry * 0.75)
      ctx.fillStyle = col([140, 200, 240], 0.75, 0.3) // ripples
      for (let j = 0; j < 3; j++) {
        const ph = (time * 0.6 + j / 3) % 1
        R(q.sx - p.r * 0.6 * q.k * ph, cy - ry * 0.3 + j * 2, q.sx - p.r * 0.6 * q.k * ph + p.r * 0.5 * q.k * (1 - ph), cy - ry * 0.3 + j * 2 + 1)
      }
      ctx.fillStyle = col([220, 210, 60], 0.75, 0.3) // a rubber duck, floating face down
      R(q.sx + 0.2 * q.k, q.sy - 0.2 * q.k, q.sx + 0.32 * q.k, q.sy - 0.12 * q.k)
      ctx.fillStyle = col(BUCKET, 0.75, 0.3) // and the bucket, ready
      const bk = project(p.x - p.r - 0.25, 0, p.z - 0.3)
      R(bk.sx - 0.13 * bk.k, bk.sy - 0.3 * bk.k, bk.sx + 0.13 * bk.k, bk.sy)
      poolRect = { x0: q.sx - p.r * q.k, y0: cy - ry - 2, x1: q.sx + p.r * q.k, y1: cy + ry }
      if (me && !me.job) {
        ctx.strokeStyle = `rgba(140,210,255,${0.35 + 0.3 * Math.sin(time * 3 + 1.5)})`
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.ellipse(Math.round(q.sx), Math.round(cy), p.r * q.k + 2, ry + 2, 0, 0, Math.PI * 2)
        ctx.stroke()
      }
    } else if (p.type === 'flamingo') {
      const pink = [236, 96, 150]
      ctx.fillStyle = col([30, 30, 30], 0.4, 0.6)
      const f0 = project(p.x, 0, p.z)
      const f1 = project(p.x, 0.55, p.z)
      R(f0.sx, f1.sy, f0.sx + 1, f0.sy)
      const body = project(p.x, 0.62, p.z)
      ctx.fillStyle = col(pink, 0.35, 0.8)
      ellipse(body.sx, body.sy, 0.2 * body.k, 0.1 * body.k)
      const nx = p.flip ? -1 : 1
      const n0 = project(p.x + 0.14 * nx, 0.66, p.z)
      const n1 = project(p.x + 0.1 * nx, 0.95, p.z)
      R(Math.min(n0.sx, n1.sx), n1.sy, Math.max(n0.sx, n1.sx) + 1, n0.sy)
      ellipse(n1.sx, n1.sy, Math.max(1, 0.05 * n1.k), Math.max(1, 0.04 * n1.k))
      ctx.fillStyle = col([30, 30, 30], 0.4, 0.6)
      R(n1.sx + nx * 0.05 * n1.k, n1.sy, n1.sx + nx * 0.05 * n1.k + 1, n1.sy + 0.06 * n1.k)
    } else if (p.type === 'gnome') {
      const g0 = project(p.x, 0, p.z)
      const w = 0.22 * g0.k
      ctx.fillStyle = col([60, 90, 160], 0.4, 0.8)
      R(g0.sx - w / 2, project(p.x, 0.22, p.z).sy, g0.sx + w / 2, g0.sy)
      ctx.fillStyle = col([240, 236, 226], 0.4, 0.8) // the beard: even the gnome has one
      R(g0.sx - w / 2, project(p.x, 0.34, p.z).sy, g0.sx + w / 2, project(p.x, 0.2, p.z).sy)
      ctx.fillStyle = col([240, 190, 160], 0.4, 0.8)
      R(g0.sx - w / 3, project(p.x, 0.4, p.z).sy, g0.sx + w / 3, project(p.x, 0.33, p.z).sy)
      const hb = project(p.x, 0.4, p.z)
      const ht = project(p.x, 0.62, p.z)
      ctx.fillStyle = col([200, 40, 40], 0.4, 0.8)
      ctx.beginPath()
      ctx.moveTo(Math.round(hb.sx - w / 2), Math.round(hb.sy))
      ctx.lineTo(Math.round(hb.sx + w / 2), Math.round(hb.sy))
      ctx.lineTo(Math.round(ht.sx), Math.round(ht.sy))
      ctx.fill()
    } else if (p.type === 'log') {
      const a = project(p.x - p.len / 2, 0, p.z)
      const b = project(p.x + p.len / 2, 0, p.z)
      const h = Math.round(0.36 * q.k)
      ctx.fillStyle = shadeRgb([92, 58, 34], 0.45 + L * 0.7)
      ctx.fillRect(Math.round(a.sx), Math.round(q.sy - h), Math.round(b.sx - a.sx), h)
      ctx.fillStyle = shadeRgb([60, 36, 22], 0.45 + L * 0.7)
      ctx.fillRect(Math.round(a.sx), Math.round(q.sy - h * 0.4), Math.round(b.sx - a.sx), 1)
      ctx.fillRect(Math.round(a.sx), Math.round(q.sy - 1), Math.round(b.sx - a.sx), 1)
      ctx.fillStyle = shadeRgb([170, 130, 80], 0.45 + L * 0.7) // the cut end
      ellipse(b.sx, q.sy - h / 2, Math.max(1, h * 0.3), h / 2)
    } else if (p.type === 'stump') {
      const w = Math.round(0.6 * q.k)
      const h = Math.round(0.45 * q.k)
      ctx.fillStyle = shadeRgb([80, 50, 30], 0.45 + L * 0.7)
      ctx.fillRect(Math.round(q.sx - w / 2), Math.round(q.sy - h), w, h)
      ctx.fillStyle = shadeRgb([160, 120, 72], 0.45 + L * 0.7)
      ellipse(q.sx, q.sy - h, w / 2, Math.max(1, w * 0.18))
      ctx.fillStyle = shadeRgb([110, 80, 50], 0.45 + L * 0.7)
      ellipse(q.sx, q.sy - h, w / 4, Math.max(1, w * 0.09))
    } else if (p.type === 'can') {
      const w = Math.max(1, Math.round(0.07 * q.k))
      const h = Math.max(2, Math.round((p.lying ? 0.07 : 0.13) * q.k))
      const ww = p.lying ? h * 2 : w
      ctx.fillStyle = shadeRgb(p.rgb, 0.4 + L * 0.8)
      ctx.fillRect(Math.round(q.sx - ww / 2), Math.round(q.sy - h), ww, h)
      ctx.fillStyle = shadeRgb([200, 200, 210], 0.4 + L * 0.8)
      ctx.fillRect(Math.round(q.sx - ww / 2), Math.round(q.sy - h), ww, 1)
    }
  }

  function drawMan(id, s) {
    const q = project(s.x, 0, s.z)
    const scale = (MAN_HEIGHT * q.k) / SPRITE_H
    const w = Math.max(1, Math.round(SPRITE_W * scale))
    const h = Math.max(2, Math.round(SPRITE_H * scale))
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.4)'
    ellipse(q.sx, q.sy, 0.38 * q.k, Math.max(1, 0.09 * q.k))
    // Sprite, lit by the fire.
    const { view, flip } = viewOf(s)
    const frame = s.moving ? [1, 0, 2, 0][Math.floor(s.walk * 5) % 4] : 0
    const L = light(s.x, s.z)
    sctx.globalCompositeOperation = 'source-over'
    sctx.clearRect(0, 0, SPRITE_W, SPRITE_H)
    sctx.drawImage(manSprite(s.look, view, frame), 0, 0)
    sctx.globalCompositeOperation = 'source-atop'
    sctx.fillStyle = `rgba(8,4,18,${(1 - L) * 0.85})`
    sctx.fillRect(0, 0, SPRITE_W, SPRITE_H)
    sctx.fillStyle = `rgba(255,120,40,${0.18 * L})`
    sctx.fillRect(0, 0, SPRITE_W, SPRITE_H)
    const hop = id === myUid && me && time - me.hop < 0.35 ? Math.sin(((time - me.hop) / 0.35) * Math.PI) * 0.2 * q.k : 0
    const x = Math.round(q.sx - w / 2)
    let y = Math.round(q.sy - h - hop)
    if (flip) {
      ctx.save()
      ctx.translate(x + w, y)
      ctx.scale(-1, 1)
      ctx.drawImage(scratch, 0, 0, w, h)
      ctx.restore()
    } else ctx.drawImage(scratch, x, y, w, h)
    s.hit = { x0: x - 1, y0: y - 1, x1: x + w + 1, y1: q.sy + 1 }
    // A cigar, comically big, getting shorter every minute; a glowing tip.
    // (From behind you only see the smoke.)
    const left = cigarOf(s)
    if (left && view !== 'back') {
      const dir = view === 'side' && flip ? -1 : 1
      const sx0 = view === 'side' ? (flip ? x + w - 17.5 * scale : x + 17.5 * scale) : x + 13.5 * scale
      const my = Math.round(y + 13.6 * scale)
      const len = Math.max(1, Math.round(8 * scale * (left / CIGAR_STEPS)))
      const th = Math.max(1, Math.round(1.3 * scale))
      const x0 = Math.round(dir > 0 ? sx0 : sx0 - len)
      ctx.fillStyle = shadeRgb(TOBACCO, 0.45 + L * 0.6)
      ctx.fillRect(x0, my, len, th)
      if (left > 3) {
        ctx.fillStyle = shadeRgb([200, 40, 40], 0.45 + L * 0.6) // the band, near his mouth
        ctx.fillRect(Math.round(dir > 0 ? sx0 + scale : sx0 - scale - Math.max(1, scale)), my, Math.max(1, Math.round(scale)), th)
      }
      const tipX = dir > 0 ? x0 + len : x0 - 1
      ctx.fillStyle = Math.sin(time * 4 + s.x) > 0 ? '#ff7a1a' : '#ff3a10'
      ctx.fillRect(tipX, my, Math.max(1, Math.round(scale)), th)
      if (serverNow() - s.cigar < 1500) {
        ctx.fillStyle = '#ffe066' // the lighter
        ctx.fillRect(tipX, my - th - 1, Math.max(1, Math.round(scale)), th + 1)
      }
    }
    // A cardboard box, or a bucket of water, on his head.
    const carry = id === myUid && me ? me.carry : s.carry
    if (carry === 'box') {
      const bw = Math.round(0.55 * q.k)
      const bh = Math.round(0.4 * q.k)
      ctx.fillStyle = shadeRgb(CARDBOARD, 0.35 + L * 0.7)
      ctx.fillRect(Math.round(q.sx - bw / 2), y - bh + 1, bw, bh)
      ctx.fillStyle = shadeRgb(TAPE, 0.35 + L * 0.7)
      ctx.fillRect(Math.round(q.sx - bw / 2), y - Math.round(bh / 2), bw, Math.max(1, Math.round(bh / 7)))
      y -= bh
    } else if (carry === 'water') {
      const bw = Math.round(0.4 * q.k)
      const bh = Math.round(0.36 * q.k)
      const bx = Math.round(q.sx - bw / 2)
      ctx.fillStyle = shadeRgb(BUCKET, 0.35 + L * 0.7) // the bucket, narrower at the bottom
      ctx.fillRect(bx, y - bh + 1, bw, bh)
      ctx.fillStyle = shadeRgb([100, 108, 118], 0.35 + L * 0.7)
      ctx.fillRect(bx, y, Math.max(1, Math.round(bw / 6)), 1)
      ctx.fillRect(bx + bw - Math.max(1, Math.round(bw / 6)), y, Math.max(1, Math.round(bw / 6)), 1)
      ctx.fillStyle = shadeRgb(WATER, 0.5 + L * 0.5) // sloshing
      ctx.fillRect(bx, y - bh + 1, bw, Math.max(1, Math.round(bh / 5)))
      if (Math.sin(time * 9) > 0.6) ctx.fillRect(bx + (Math.sin(time * 5) > 0 ? -1 : bw), y - bh + 2, 1, 1)
      ctx.strokeStyle = shadeRgb([90, 96, 104], 0.35 + L * 0.7) // the handle
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(Math.round(q.sx), y - bh + 1, Math.max(1, bw / 2), Math.PI, 0)
      ctx.stroke()
      y -= bh + Math.round(bw / 2)
    }
    // Drinking: the drink comes up to his mouth, tips, and goes down again,
    // with a few glugs bubbling up.
    if (s.drinking) {
      const t = (time - s.drinking.from) / (DRINK_ANIM_MS / 1000)
      if (t >= 1) s.drinking = null
      else {
        const up = Math.min(1, t * 5, (1 - t) * 5)
        const side = flip ? -1 : 1
        const mouthY = q.sy - h + h * 0.29
        const hx = q.sx + side * (0.22 - 0.1 * up) * q.k
        const hy = lerp(q.sy - h * 0.38, mouthY, up)
        const k = s.drinking.kind
        const len = (k === 'bottle' ? 0.3 : k === 'can' ? 0.16 : 0.08) * q.k
        const wid = (k === 'shot' ? 0.06 : 0.08) * q.k
        ctx.save()
        ctx.translate(Math.round(hx), Math.round(hy))
        ctx.rotate(-side * (up * (2.1 + 0.25 * Math.sin(time * 6))))
        ctx.fillStyle = shadeRgb(k === 'bottle' ? [40, 120, 60] : k === 'can' ? [200, 50, 50] : [220, 230, 240], 0.45 + L * 0.6)
        ctx.fillRect(Math.round(-wid / 2), Math.round(-len), Math.max(1, Math.round(wid)), Math.max(2, Math.round(len)))
        if (k === 'bottle') ctx.fillRect(Math.round(-wid / 4), Math.round(-len * 1.4), Math.max(1, Math.round(wid / 2)), Math.round(len * 0.4))
        ctx.restore()
        if (up === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.8)'
          for (let j = 0; j < 3; j++) {
            const ph = (time * 1.5 + j / 3) % 1
            ctx.fillRect(Math.round(hx + side * 2 + Math.sin(j * 4 + time * 5)), Math.round(mouthY - 3 - ph * 10), 1, 1)
          }
        }
      }
    }
    s.screen = { x: q.sx, y, z: s.z, mine: id === myUid }
  }

  // Names and mumbles, on the overlay canvas at full resolution. Labels that
  // would overlap are pushed up (nearer men first, they're in front).
  const lctx = labels.getContext('2d')
  function drawLabels() {
    const dpr = window.devicePixelRatio || 1
    const W = Math.round(labels.clientWidth * dpr)
    const H = Math.round(labels.clientHeight * dpr)
    if (labels.width !== W || labels.height !== H) { labels.width = W; labels.height = H }
    lctx.clearRect(0, 0, W, H)
    if (!W) return
    const k = W / SCREEN_W
    const fs = Math.round(Math.max(7, Math.min(10, k * 3.2)) * dpr)
    const pad = Math.round(2 * dpr)
    lctx.font = `${fs}px "Press Start 2P", monospace`
    lctx.textAlign = 'center'
    lctx.textBaseline = 'bottom'
    const placed = []
    if (me && !me.job) {
      lctx.font = `${Math.round(fs * 0.8)}px "Press Start 2P", monospace`
      if (boxesRect) outlined('cardboard', ((boxesRect.x0 + boxesRect.x1) / 2) * k, boxesRect.y0 * k - pad, '#c8a870', dpr)
      if (poolRect) outlined('water', ((poolRect.x0 + poolRect.x1) / 2) * k, poolRect.y0 * k - pad, '#8cc8f0', dpr)
      if (cigarsRect) outlined('cigars', ((cigarsRect.x0 + cigarsRect.x1) / 2) * k, cigarsRect.y0 * k - pad, '#e09060', dpr)
      if (boozeRect) outlined('booze', ((boozeRect.x0 + boozeRect.x1) / 2) * k, boozeRect.y0 * k - pad, '#f0c060', dpr)
      lctx.font = `${fs}px "Press Start 2P", monospace`
    }
    const list = [...shown.values()].filter((s) => s.screen).sort((a, b) => a.screen.z - b.screen.z)
    for (const s of list) {
      const { mine } = s.screen
      const x = s.screen.x * k
      let y = s.screen.y * k - pad
      const name = s.name.length > 16 ? s.name.slice(0, 15) + '…' : s.name
      const w = lctx.measureText(name).width + 2 * pad
      const h = fs + 2 * pad
      for (let tries = 0; tries < 12; tries++) {
        const hit = placed.find((r) => Math.abs(r.x - x) < (r.w + w) / 2 && Math.abs(r.y - y) < h)
        if (!hit) break
        y = hit.y - h
      }
      placed.push({ x, y, w })
      outlined(name, x, y, mine ? '#ffd23f' : '#d8d0c8', dpr)
      if (s.say && s.sayUntil > time && s.think) {
        // A thought bubble: a cloud, and little bubbles rising from his head.
        const tw = lctx.measureText(s.say).width + 6 * pad
        const th = fs + 5 * pad
        const bx = Math.max(pad, Math.min(W - tw - pad, x - tw / 2))
        const by = y - h - th - 4 * pad
        lctx.fillStyle = '#dcd8f0'
        lctx.beginPath()
        lctx.roundRect(bx, by, tw, th, th / 2)
        for (let cx = bx + th / 2; cx < bx + tw - th / 3; cx += th * 0.7) {
          lctx.moveTo(cx + th * 0.35, by)
          lctx.arc(cx, by, th * 0.35, 0, Math.PI * 2)
          lctx.moveTo(cx + th * 0.35, by + th)
          lctx.arc(cx, by + th, th * 0.3, 0, Math.PI * 2)
        }
        lctx.fill()
        lctx.beginPath()
        lctx.arc(x, by + th + 3 * pad, 1.6 * pad, 0, Math.PI * 2)
        lctx.arc(x - pad, by + th + 6 * pad, pad, 0, Math.PI * 2)
        lctx.fill()
        lctx.fillStyle = '#2a2040'
        lctx.fillText(s.say, bx + tw / 2, by + fs + 2.5 * pad)
      } else if (s.say && s.sayUntil > time) {
        const tw = lctx.measureText(s.say).width + 4 * pad
        const bx = Math.max(pad, Math.min(W - tw - pad, x - tw / 2))
        const by = y - h - fs - 3 * pad
        lctx.fillStyle = '#e8e0d0'
        lctx.fillRect(bx, by, tw, fs + 3 * pad)
        lctx.fillRect(x - pad, by + fs + 3 * pad, 2 * pad, 2 * pad)
        lctx.fillStyle = '#1b1418'
        lctx.fillText(s.say, bx + tw / 2, by + fs + 2 * pad)
      }
    }
  }

  function outlined(text, x, y, color, d) {
    lctx.fillStyle = '#000'
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) lctx.fillText(text, x + dx * d, y + dy * d)
    lctx.fillStyle = color
    lctx.fillText(text, x, y)
  }

  function ellipse(x, y, rx, ry) {
    ctx.beginPath()
    ctx.ellipse(Math.round(x), Math.round(y), Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // The side fences, from the camera to the back fence. They're always behind
  // everything in the yard (the camera stands between them), so they're
  // drawn right after the ground.
  function drawSideFences() {
    const { side, back } = scenery.fence
    for (const sx of [-side, side]) {
      let n = 0
      for (let z = CAMERA_Z + 1; z < back; z += 0.2, n++) {
        const a0 = project(sx, 0, z)
        const a1 = project(sx, 1.8, z)
        const b0 = project(sx, 0, z + 0.2)
        const b1 = project(sx, 1.8, z + 0.2)
        if (Math.max(a0.sx, b0.sx) < -2 || Math.min(a0.sx, b0.sx) > SCREEN_W + 2) continue
        ctx.fillStyle = shadeRgb(n % 2 ? [118, 84, 54] : [100, 70, 44], 0.3 + light(sx, z) * 0.6)
        ctx.beginPath()
        ctx.moveTo(a0.sx, a0.sy)
        ctx.lineTo(a1.sx, a1.sy)
        ctx.lineTo(b1.sx, b1.sy)
        ctx.lineTo(b0.sx, b0.sy)
        ctx.fill()
      }
    }
  }

  // ── Frame ────────────────────────────────────────────────────────────────
  function drawGround() {
    for (let y = HORIZON_Y; y < SCREEN_H; y++) {
      const g = unproject(SCREEN_W / 2, y + 0.5)
      const z = g ? g.z : 1e3
      const band = Math.floor(z / 0.8) & 1
      // A mowed lawn: stripes, because he mows it every Saturday. Every. Saturday.
      const far = z > scenery.fence.back
      ctx.fillStyle = far ? '#0c0e12' : band ? '#1f3a1d' : '#183019'
      ctx.fillRect(0, y, SCREEN_W, 1)
    }
    // Grass tufts.
    for (const t of scenery.tufts) {
      const q = project(t.x, 0, t.z)
      ctx.fillStyle = shadeRgb([58, 96, 46], 0.4 + light(t.x, t.z) * 0.7)
      const s = Math.max(1, Math.round(0.08 * q.k))
      ctx.fillRect(Math.round(q.sx), Math.round(q.sy - s * 2), s, s * 2)
      ctx.fillRect(Math.round(q.sx - s), Math.round(q.sy - s), s, s)
      ctx.fillRect(Math.round(q.sx + s), Math.round(q.sy - s), s, s)
    }
    // The fire's glow on the ground.
    const c = project(0, 0, 0)
    const sq = (project(0, 0, -1).sy - project(0, 0, 1).sy) / (2 * c.k)
    ctx.save()
    ctx.translate(c.sx, c.sy)
    ctx.scale(1, sq)
    const r = (2.5 + 6.5 * heat) * c.k
    const b = Math.sqrt(heat) * flicker
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    grad.addColorStop(0, `rgba(255,130,50,${0.5 * b})`)
    grad.addColorStop(0.35, `rgba(200,80,30,${0.22 * b})`)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = grad
    ctx.fillRect(-r, -r, 2 * r, 2 * r)
    ctx.restore()
    ctx.globalCompositeOperation = 'source-over'
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    time += dt
    updateMe(dt)
    updateShown(dt)
    updateFire(dt)

    ctx.drawImage(sky, 0, 0)
    for (const st of scenery.stars) {
      if (Math.sin(time * st.tw + st.ph) > -0.6) {
        ctx.fillStyle = st.bright ? '#fffbe0' : '#8a86a8'
        ctx.fillRect(st.x, st.y, 1, 1)
      }
    }
    drawGround()
    drawSideFences()

    // Everything standing on the ground, far to near.
    const items = scenery.props.map((p) => ({ z: p.z, draw: () => drawProp(p) }))
    items.push({ z: 0, draw: drawPit })
    for (const [id, s] of shown) items.push({ z: s.z - 0.001, draw: () => drawMan(id, s) })
    items.sort((a, b) => b.z - a.z)
    for (const it of items) it.draw()
    drawArcs()
    drawSmoke()
    // A big fire lights up the sky above it.
    if (heat > 0.3) {
      const top = project(0, FLAME_MAX_HEIGHT * heat, 0)
      const g = ctx.createRadialGradient(top.sx, top.sy, 0, top.sx, top.sy, SCREEN_W * 0.45)
      g.addColorStop(0, `rgba(255,110,30,${0.22 * (heat - 0.3) * flicker})`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = g
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H)
      ctx.globalCompositeOperation = 'source-over'
    }
    drawLabels()

    // Darkness creeping in from the edges.
    const v = ctx.createRadialGradient(SCREEN_W / 2, SCREEN_H * 0.6, SCREEN_H * 0.35, SCREEN_W / 2, SCREEN_H * 0.6, SCREEN_W * 0.7)
    v.addColorStop(0, 'rgba(0,0,0,0)')
    v.addColorStop(1, 'rgba(0,0,0,0.6)')
    ctx.fillStyle = v
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H)

    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  return {
    keys,
    setMen,
    setFire,
    setMe,
    walkTo,
    clickableAt,
    // For scripted tests: where each man is on the screen ({ id, hit }).
    menOnScreen: () => [...shown].filter(([, m]) => m.hit).map(([id, m]) => ({ id, hit: { ...m.hit } })),
    setBooze,
    drunk,
    fire: fireNow,
    destroy: () => cancelAnimationFrame(raf)
  }
}

function shadeRgb([r, g, b], f) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)))
  return `rgb(${c(r)},${c(g)},${c(b)})`
}

// The sky (with the orange haze of the suburbs' streetlights) and a moon:
// painted once. The houses, the fence and the pole are props.
function paintSky() {
  const cv = document.createElement('canvas')
  cv.width = SCREEN_W
  cv.height = HORIZON_Y + 2
  const c = cv.getContext('2d')
  const bands = ['#090a1c', '#0f1028', '#161532', '#211a3a', '#2e2140', '#3e2a42']
  const bh = Math.ceil((HORIZON_Y + 2) / bands.length)
  bands.forEach((col, i) => { c.fillStyle = col; c.fillRect(0, i * bh, SCREEN_W, bh) })
  // A sad crescent moon.
  c.fillStyle = '#e8e2c0'
  c.beginPath(); c.arc(338, 18, 9, 0, Math.PI * 2); c.fill()
  c.fillStyle = bands[1]
  c.beginPath(); c.arc(342, 15, 8, 0, Math.PI * 2); c.fill()
  return cv
}

function makeScenery() {
  const r = rng(1234)
  // Fewer stars than in the woods: light pollution.
  const stars = Array.from({ length: 35 }, () => ({
    x: Math.floor(r() * SCREEN_W), y: Math.floor(r() * (HORIZON_Y - 22)), tw: 0.5 + r() * 3, ph: r() * 6, bright: r() < 0.3
  }))
  // The yard: fences just outside where the men may walk.
  const fence = { side: X_MAX + 1, back: Z_MAX + 1.2 }
  const props = [
    { type: 'log', x: -2.9, z: 1.3, len: 1.8 },
    { type: 'log', x: 2.6, z: -1.9, len: 1.6 },
    { type: 'stump', x: 1.9, z: 2.9 },
    { type: 'can', x: -1.7, z: 1.9, rgb: [180, 40, 40] },
    { type: 'can', x: -1.95, z: 1.75, rgb: [40, 90, 160], lying: true },
    { type: 'can', x: 3.6, z: -2.5, rgb: [200, 170, 50], lying: true },
    { type: 'fence', x: 0, z: fence.back },
    { type: 'shed', x: -7.4, z: 5.9 },
    { type: 'grill', x: 6.3, z: 4.3 },
    { type: 'chair', x: -4.9, z: 3.7 },
    { type: 'pool', ...POOL },
    { type: 'flamingo', x: -6.4, z: 2.3 },
    { type: 'flamingo', x: -6.9, z: 2.8, flip: true },
    { type: 'gnome', x: 4.6, z: -2.6 },
    { type: 'boxes', x: BOXES.x, z: BOXES.z },
    { type: 'booze', x: BOOZE.x, z: BOOZE.z },
    { type: 'cigars', x: CIGARS.x, z: CIGARS.z },
    { type: 'pole', x: 7.5, z: fence.back + 2.5, h: 9 }
  ]
  // Bushes along the back fence.
  for (let x = -X_MAX; x < X_MAX; x += 1.8 + r() * 2.2) {
    if (x > -9 && x < -5.8) continue // the shed is there
    props.push({ type: 'bush', x, z: fence.back - 0.5, r: 0.45 + r() * 0.35 })
  }
  // The neighbors' houses, beyond the fence: walls, roofs, windows (some lit,
  // and one with a TV flickering).
  const walls = [[120, 130, 150], [150, 130, 110], [120, 140, 130], [140, 120, 130], [150, 150, 140]]
  let tv = false
  for (let x = -24, i = 0; x < 24; i++) {
    const w = 7 + r() * 3
    const h = 4.6 + r() * 1.2
    const windows = []
    for (const y of [1, 3]) {
      if (y === 3 && h < 5) continue
      for (let wx = 1; wx < w - 1.6; wx += 2.2) {
        const on = r() < 0.45
        windows.push({ x: wx, y, on, tv: !tv && on && y === 1 && x > -12 && (tv = true) })
      }
    }
    props.push({ type: 'house', x: x + w / 2, z: fence.back + 5 + r() * 1.5, w, h, roof: 2 + r() * 1.2, wall: walls[i % walls.length], windows })
    x += w + 1.5 + r() * 2
  }
  const tufts = Array.from({ length: 60 }, () => {
    let x, z
    do { x = (r() * 2 - 1) * (X_MAX + 1); z = Z_MIN - 1 + r() * (Z_MAX - Z_MIN + 2) } while (Math.hypot(x, z) < PIT_RADIUS + 0.6 || z < CAMERA_Z + 2)
    return { x, z }
  })
  return { stars, props, tufts, fence }
}

function makeStones() {
  const r = rng(99)
  const n = 16
  const greys = ['#6a6470', '#7a7480', '#5a5560', '#847c86', '#6e6a62']
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + r() * 0.1
    return {
      x: Math.cos(a) * PIT_RADIUS, z: Math.sin(a) * PIT_RADIUS,
      w: 0.36 + r() * 0.16, h: 0.22 + r() * 0.12, color: greys[Math.floor(r() * greys.length)]
    }
  })
}
