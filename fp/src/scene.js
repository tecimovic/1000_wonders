// The picture: a night clearing, a fire pit with crackling fire in the middle,
// and the men, seen from a fixed 80's-style third-person camera. Rendered at
// SCREEN_W × SCREEN_H and scaled up, pixelated, by CSS. Plain JS, no Vue.
//
//   const scene = createScene(canvas, labels, { onMove(x, z), onPop(strength) })
//     canvas: the low-res picture; labels: a canvas laid over it at full
//     screen resolution, for crisp names and mumbles
//   scene.setMen(map, myUid)     men from the database (Map uid → man)
//   scene.setMe({ x, z } | null) start walking yourself (or stop: spectator)
//   scene.keys                   a Set of held directions: 'up' 'down' 'left' 'right'
//   scene.walkTo(sx, sy)         click-to-walk, in screen pixels of the canvas
//   scene.destroy()
import { SCREEN_W, SCREEN_H, HORIZON_Y, MAN_HEIGHT, WALK_SPEED, PIT_RADIUS, X_MAX, Z_MIN, Z_MAX } from './config.js'
import { project, unproject, step, clampToWorld, CAMERA_Z } from './world.js'
import { manSprite, SPRITE_W, SPRITE_H } from './man.js'

// Things the men mumble, now and then. Local only: everybody hears different ones.
const GRUMBLES = [
  '*sigh*', 'My back...', 'Is it Monday?', 'Hmm.', 'My knee.', 'Remember 1987?',
  'Anyway.', 'Yep.', 'I had a band once.', 'Should\'ve been a dentist.', 'Ugh.',
  'Nice fire.', 'Is that rain?', 'Mm.', 'My ex took the dog.', 'Pass the... nah.',
  'The lawn needs mowing.', 'Same as last year.', 'Long week.', 'Whatever.'
]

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
      if (s) Object.assign(s, { name: m.name, look: m.look, tx: m.x, tz: m.z })
      else shown.set(id, { name: m.name, look: m.look, tx: m.x, tz: m.z, x: m.x, z: m.z, walk: 0, moving: false, dx: 0, dz: 0, say: null, sayUntil: 0 })
    }
  }

  function setMe(pos) {
    me = pos ? { x: pos.x, z: pos.z, target: null } : null
    keys.clear()
  }

  function walkTo(sx, sy) {
    if (!me) return
    const g = unproject(sx, sy)
    if (g) me.target = clampToWorld(g.x, g.z)
  }

  function updateMe(dt) {
    if (!me) return
    let vx = 0
    let vz = 0
    if (keys.has('left')) vx -= 1
    if (keys.has('right')) vx += 1
    if (keys.has('up')) vz += 1
    if (keys.has('down')) vz -= 1
    if (vx || vz) me.target = null
    else if (me.target) {
      vx = me.target.x - me.x
      vz = me.target.z - me.z
      if (Math.hypot(vx, vz) < 0.08) { me.target = null; vx = vz = 0 }
    }
    const len = Math.hypot(vx, vz)
    if (!len) return
    const dist = Math.min(WALK_SPEED * dt, me.target ? len : Infinity)
    const n = step(me.x, me.z, (vx / len) * dist, (vz / len) * dist)
    if (me.target && Math.hypot(n.x - me.x, n.z - me.z) < dist * 0.05) me.target = null // stuck on the ring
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
    // Somebody mumbles something.
    nextGrumble -= dt
    if (nextGrumble <= 0 && shown.size) {
      nextGrumble = 5 + Math.random() * 9
      const list = [...shown.values()]
      const s = list[Math.floor(Math.random() * list.length)]
      s.say = GRUMBLES[Math.floor(Math.random() * GRUMBLES.length)]
      s.sayUntil = time + 3.2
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
  function updateFire(dt) {
    flicker = lerp(flicker, 0.85 + Math.random() * 0.3, 0.25)
    for (let i = 0; i < 140 * dt; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(Math.random()) * 0.45
      const life = 0.45 + Math.random() * 0.55
      flames.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.15, vy: 0.9 + Math.random() * 0.8 * (1 - r), life, age: 0, size: 0.2 + Math.random() * 0.14, ph: Math.random() * 6 })
    }
    if (Math.random() < 6 * dt) smoke.push({ x: (Math.random() - 0.5) * 0.4, z: (Math.random() - 0.5) * 0.4, y: 1.3, age: 0, life: 4 + Math.random() * 2, drift: 0.1 + Math.random() * 0.2 })
    nextPop -= dt
    if (nextPop <= 0) {
      nextPop = 0.08 + Math.random() ** 2 * 1.1
      const strength = Math.random()
      hooks.onPop?.(strength)
      const n = 1 + Math.floor(strength * 8)
      for (let i = 0; i < n; i++)
        sparks.push({ x: (Math.random() - 0.5) * 0.6, z: (Math.random() - 0.5) * 0.6, y: 0.3, vx: (Math.random() - 0.5) * 1.6, vz: (Math.random() - 0.5) * 1.2, vy: 1.5 + Math.random() * 2.5 * (0.5 + strength), age: 0, life: 0.8 + Math.random() * 1.4 })
    }
    const age = (list, f) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]
        p.age += dt
        if (p.age >= p.life) list.splice(i, 1)
        else f(p)
      }
    }
    age(flames, (p) => { p.y += p.vy * dt; p.x += Math.sin(time * 9 + p.ph) * 0.15 * dt - p.x * 0.8 * dt; p.z -= p.z * 0.8 * dt })
    age(sparks, (p) => { p.y += p.vy * dt; p.vy *= 1 - 0.6 * dt; p.x += p.vx * dt; p.z += p.vz * dt; p.vx += (Math.random() - 0.5) * 3 * dt })
    age(smoke, (p) => { p.y += 0.45 * dt; p.x += p.drift * dt })
  }

  const FIRE_COLORS = ['#fff6c8', '#ffe066', '#ffb02e', '#ff7a1a', '#e0420f', '#a0220c', '#4a1410']

  function drawPit() {
    const c = project(0, 0, 0)
    // Stones at the back, then the inside, then the stones at the front.
    for (const s of stones) if (s.z >= 0) drawStone(s)
    // Ash bed and embers.
    const ry = project(0, 0, -PIT_RADIUS * 0.85).sy - c.sy
    ctx.fillStyle = '#1a100c'
    ellipse(c.sx, c.sy, PIT_RADIUS * 0.85 * c.k, ry)
    ctx.fillStyle = `rgba(255,80,20,${0.35 * flicker})`
    ellipse(c.sx, c.sy, PIT_RADIUS * 0.5 * c.k, ry * 0.55)
    const er = rng(7)
    for (let i = 0; i < 26; i++) {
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
      ctx.globalAlpha = 0.55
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
      const size = Math.round((0.3 + t * 1.1) * q.k)
      ctx.fillStyle = `rgba(110,100,120,${0.16 * (1 - t)})`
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
    ctx.fillStyle = `rgba(255,140,60,${(s.z >= 0 ? 0.15 : 0.35) * flicker})`
    ctx.fillRect(Math.round(q.sx - w / 2), Math.round(q.sy - h), w, Math.max(1, Math.round(h / 3)))
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fillRect(Math.round(q.sx - w / 2), Math.round(q.sy - 1), w, 1)
  }

  // ── Scenery ──────────────────────────────────────────────────────────────
  function light(x, z) {
    const d = Math.hypot(x, z)
    return Math.max(0.18, Math.min(1, 1.25 - d / 6.5)) * flicker
  }

  function drawProp(p) {
    const q = project(p.x, 0, p.z)
    const L = light(p.x, p.z)
    if (p.type === 'pine') {
      const h = p.h * q.k
      const w = p.h * 0.42 * q.k
      ctx.fillStyle = '#2a1a10'
      ctx.fillRect(Math.round(q.sx - w * 0.06), Math.round(q.sy - h * 0.25), Math.max(1, Math.round(w * 0.12)), Math.round(h * 0.25))
      for (let i = 0; i < 3; i++) {
        const y0 = q.sy - h * (0.15 + i * 0.27)
        const ww = w * (1 - i * 0.25)
        ctx.fillStyle = shadeRgb([16, 40, 26], 0.5 + L * 0.7)
        ctx.beginPath()
        ctx.moveTo(Math.round(q.sx - ww / 2), Math.round(y0))
        ctx.lineTo(Math.round(q.sx + ww / 2), Math.round(y0))
        ctx.lineTo(Math.round(q.sx), Math.round(y0 - h * 0.42))
        ctx.fill()
      }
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
    const x = Math.round(q.sx - w / 2)
    const y = Math.round(q.sy - h)
    if (flip) {
      ctx.save()
      ctx.translate(x + w, y)
      ctx.scale(-1, 1)
      ctx.drawImage(scratch, 0, 0, w, h)
      ctx.restore()
    } else ctx.drawImage(scratch, x, y, w, h)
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
      if (s.say && s.sayUntil > time) {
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

  // ── Frame ────────────────────────────────────────────────────────────────
  function drawGround() {
    for (let y = HORIZON_Y; y < SCREEN_H; y++) {
      const g = unproject(SCREEN_W / 2, y + 0.5)
      const z = g ? g.z : 1e3
      const band = Math.floor(z / 0.8) & 1
      const far = z > Z_MAX + 0.5
      ctx.fillStyle = far ? (band ? '#0e1610' : '#0c130e') : band ? '#1c2a18' : '#17231a'
      ctx.fillRect(0, y, SCREEN_W, 1)
    }
    // Grass tufts.
    for (const t of scenery.tufts) {
      const q = project(t.x, 0, t.z)
      ctx.fillStyle = shadeRgb([50, 80, 40], 0.4 + light(t.x, t.z) * 0.7)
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
    const r = 7 * c.k
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    grad.addColorStop(0, `rgba(255,130,50,${0.45 * flicker})`)
    grad.addColorStop(0.35, `rgba(200,80,30,${0.2 * flicker})`)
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

    // Everything standing on the ground, far to near.
    const items = scenery.props.map((p) => ({ z: p.z, draw: () => drawProp(p) }))
    items.push({ z: 0, draw: drawPit })
    for (const [id, s] of shown) items.push({ z: s.z - 0.001, draw: () => drawMan(id, s) })
    items.sort((a, b) => b.z - a.z)
    for (const it of items) it.draw()
    drawSmoke()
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
    setMe,
    walkTo,
    destroy: () => cancelAnimationFrame(raf)
  }
}

function shadeRgb([r, g, b], f) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)))
  return `rgb(${c(r)},${c(g)},${c(b)})`
}

// The sky, a moon and the black treeline: painted once.
function paintSky() {
  const cv = document.createElement('canvas')
  cv.width = SCREEN_W
  cv.height = HORIZON_Y + 2
  const c = cv.getContext('2d')
  const bands = ['#07061a', '#0b0a22', '#110e2a', '#181232', '#21163a', '#2c1a3c']
  const bh = Math.ceil((HORIZON_Y + 2) / bands.length)
  bands.forEach((col, i) => { c.fillStyle = col; c.fillRect(0, i * bh, SCREEN_W, bh) })
  // A sad crescent moon.
  c.fillStyle = '#e8e2c0'
  c.beginPath(); c.arc(338, 18, 9, 0, Math.PI * 2); c.fill()
  c.fillStyle = bands[1]
  c.beginPath(); c.arc(342, 15, 8, 0, Math.PI * 2); c.fill()
  // Treeline silhouette.
  const r = rng(42)
  c.fillStyle = '#060a08'
  for (let x = -6; x < SCREEN_W + 6; x += 4 + Math.floor(r() * 5)) {
    const h = 10 + r() * 18
    c.beginPath()
    c.moveTo(x - 6, HORIZON_Y + 2)
    c.lineTo(x, HORIZON_Y - h)
    c.lineTo(x + 6, HORIZON_Y + 2)
    c.fill()
  }
  c.fillRect(0, HORIZON_Y - 3, SCREEN_W, 5)
  return cv
}

function makeScenery() {
  const r = rng(1234)
  const stars = Array.from({ length: 70 }, () => ({
    x: Math.floor(r() * SCREEN_W), y: Math.floor(r() * (HORIZON_Y - 22)), tw: 0.5 + r() * 3, ph: r() * 6, bright: r() < 0.3
  }))
  const props = [
    { type: 'log', x: -2.9, z: 1.3, len: 1.8 },
    { type: 'log', x: 2.6, z: -1.9, len: 1.6 },
    { type: 'stump', x: 1.9, z: 2.9 },
    { type: 'can', x: -1.7, z: 1.9, rgb: [180, 40, 40] },
    { type: 'can', x: -1.95, z: 1.75, rgb: [40, 90, 160], lying: true },
    { type: 'can', x: 3.6, z: -2.5, rgb: [200, 170, 50], lying: true }
  ]
  // Pines along the sides and the back of the clearing.
  for (let z = Z_MIN - 1; z < Z_MAX + 4; z += 1.3 + r() * 1.2) {
    props.push({ type: 'pine', x: -(X_MAX + 1 + r() * 2), z, h: 4 + r() * 2.5 })
    props.push({ type: 'pine', x: X_MAX + 1 + r() * 2, z: z + r() * 0.6, h: 4 + r() * 2.5 })
  }
  for (let x = -X_MAX - 2; x < X_MAX + 2; x += 1.4 + r() * 1.6) props.push({ type: 'pine', x, z: Z_MAX + 1.5 + r() * 2, h: 4.5 + r() * 2.5 })
  const tufts = Array.from({ length: 60 }, () => {
    let x, z
    do { x = (r() * 2 - 1) * (X_MAX + 1); z = Z_MIN - 1 + r() * (Z_MAX - Z_MIN + 2) } while (Math.hypot(x, z) < PIT_RADIUS + 0.6 || z < CAMERA_Z + 2)
    return { x, z }
  })
  return { stars, props, tufts }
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
