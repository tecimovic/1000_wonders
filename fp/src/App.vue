<script setup>
import { ref, shallowRef, computed, onMounted, onBeforeUnmount } from 'vue'
import { connect } from './net/connect.js'
import { watchMen, sweepGhosts, join, spawnPoint, cleanName, NAME_MAX, STALE_MS } from './pit.js'
import { FACES, randomLook, randomFace, randomClothes } from './looks.js'
import { createScene } from './scene.js'
import * as audio from './audio.js'
import { loadName, saveName } from './playerName.js'
import ManPortrait from './components/ManPortrait.vue'
import ChristmasOverlay from './components/ChristmasOverlay.vue'

const canvas = ref(null)
const labels = ref(null)
const db = shallowRef(null)
const status = ref('Lighting the fire...')
const error = ref('')
const men = shallowRef(new Map())
const name = ref(loadName())
const look = ref(randomLook())
const joined = shallowRef(null) // the handle from join()
const joining = ref(false)
const soundOn = ref(localStorage.getItem('fpSound') !== 'off')

let scene = null
let stopWatch = null
let sweepTimer = null
let lastAll = {}

const faceName = computed(() => FACES[look.value.face].name)
const count = computed(() => men.value.size)
const countText = computed(() =>
  count.value === 0 ? 'Nobody is at the fire. Typical.'
    : count.value === 1 ? '1 man is staring into the fire.'
      : `${count.value} men are staring into the fire.`)

function anotherFace() {
  look.value = { ...look.value, ...randomFace(Math.random, look.value.face) }
}
function otherClothes() {
  look.value = { ...look.value, ...randomClothes() }
}

async function sitDown() {
  if (!db.value || joining.value) return
  joining.value = true
  error.value = ''
  try {
    startSound()
    const n = cleanName(name.value)
    saveName(n)
    sweepGhosts(db.value, lastAll)
    const h = await join(db.value, { name: n, look: look.value }, spawnPoint(men.value))
    joined.value = h
    scene.setMe({ x: h.state.x, z: h.state.z })
    canvas.value.focus()
  } catch (e) {
    console.error(e)
    error.value = `The fire refused you: ${e.message}`
  } finally {
    joining.value = false
  }
}

async function leave() {
  const h = joined.value
  joined.value = null
  scene.setMe(null)
  await h?.leave()
}

function startSound() {
  if (!soundOn.value) return
  audio.start()
  audio.setMuted(false)
}
function toggleSound() {
  soundOn.value = !soundOn.value
  localStorage.setItem('fpSound', soundOn.value ? 'on' : 'off')
  if (soundOn.value) startSound()
  else audio.setMuted(true)
}

// ── Controls ───────────────────────────────────────────────────────────────
const KEYS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'
}
function onKey(e, down) {
  const dir = KEYS[e.code]
  if (!dir || !joined.value || e.target.tagName === 'INPUT') return
  e.preventDefault()
  if (down) scene.keys.add(dir)
  else scene.keys.delete(dir)
}
const keydown = (e) => onKey(e, true)
const keyup = (e) => onKey(e, false)
const blur = () => scene?.keys.clear()

function onPointer(e) {
  if (!joined.value) return
  const r = canvas.value.getBoundingClientRect()
  scene.walkTo(((e.clientX - r.left) * canvas.value.width) / r.width, ((e.clientY - r.top) * canvas.value.height) / r.height)
}

onMounted(async () => {
  scene = createScene(canvas.value, labels.value, {
    onMove: (x, z) => joined.value?.move(x, z),
    onPop: (s) => soundOn.value && audio.pop(s)
  })
  window.addEventListener('keydown', keydown)
  window.addEventListener('keyup', keyup)
  window.addEventListener('blur', blur)
  try {
    db.value = await connect()
    stopWatch = watchMen(db.value, (m, all) => {
      men.value = m
      lastAll = all
      scene.setMen(m, db.value.uid)
    })
    // Ghosts are hidden by watchMen; while we're at the fire, we also remove them.
    sweepTimer = setInterval(() => joined.value && sweepGhosts(db.value, lastAll), STALE_MS / 2)
    status.value = ''
  } catch (e) {
    console.error(e)
    status.value = `The fire won't light: ${e.message}`
  }
})

onBeforeUnmount(() => {
  scene?.destroy()
  stopWatch?.()
  clearInterval(sweepTimer)
  window.removeEventListener('keydown', keydown)
  window.removeEventListener('keyup', keyup)
  window.removeEventListener('blur', blur)
  joined.value?.leave()
})
</script>

<template>
  <div class="page">
    <header class="bar">
      <a href="/" class="back">&lt; All apps</a>
      <h1>Virtual Fire Pit</h1>
      <div class="right">
        <button class="small" @click="toggleSound" :title="soundOn ? 'Mute the crackle' : 'Hear the crackle'">
          {{ soundOn ? 'Sound: on' : 'Sound: off' }}
        </button>
        <button v-if="joined" class="small" @click="leave">Leave</button>
      </div>
    </header>

    <main class="stage">
      <div class="screen">
        <canvas ref="canvas" class="picture" tabindex="0" @pointerdown="onPointer"
          aria-label="The fire pit, with men standing around it"></canvas>
        <canvas ref="labels" class="labels" aria-hidden="true"></canvas>
      </div>

      <section v-if="!joined" class="card">
        <p class="count">{{ countText }}</p>
        <div v-if="status" class="status">{{ status }}</div>
        <template v-else>
          <div class="select">
            <ManPortrait :look="look" />
            <div class="choices">
              <p class="hello">This is <b>{{ faceName }}</b>.<br />He's had a long week.</p>
              <button @click="anotherFace">Another face</button>
              <button @click="otherClothes">Other clothes</button>
              <label>
                Your name
                <input v-model="name" :maxlength="NAME_MAX" :placeholder="faceName" @keydown.enter="sitDown" />
              </label>
            </div>
          </div>
          <button class="join" :disabled="joining" @click="sitDown">
            {{ joining ? 'Shuffling over...' : 'Join the fire pit' }}
          </button>
          <p v-if="error" class="error">{{ error }}</p>
          <p v-if="db?.mode === 'local'" class="note">
            Local demo mode (no Firebase configured): open another tab to get company.
          </p>
        </template>
      </section>

      <p v-else class="help">{{ countText }} Arrows / WASD, or click the ground, to shuffle around.</p>
    </main>
    <!-- Seasonal: on the join screen only, like Zigbee Wars' menu. -->
    <div v-if="!joined" class="season"><ChristmasOverlay avoid=".screen" /></div>
  </div>
</template>

<style>
html, body {
  margin: 0;
  height: 100%;
  background: #07060f;
  color: #d8d0c8;
  font-family: 'Press Start 2P', monospace;
}
</style>

<style scoped>
.page {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.bar {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.6rem 1rem;
  font-size: 10px;
  background: #120b18;
  border-bottom: 3px solid #3a1c10;
}
.bar h1 {
  flex: 1;
  margin: 0;
  font-size: 14px;
  text-align: center;
  color: #ffb02e;
  text-shadow: 2px 2px 0 #7a1c08;
  letter-spacing: 1px;
}
.back {
  color: #c8b8a8;
  text-decoration: none;
}
.back:hover {
  color: #ffd23f;
}
.right {
  display: flex;
  gap: 0.5rem;
}
.stage {
  position: relative;
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.5rem;
}
.screen {
  position: relative;
  width: min(100%, calc((100vh - 4.5rem) * 1.6));
  aspect-ratio: 400 / 250;
  border: 4px solid #2a1a10;
  box-shadow: 0 0 40px rgba(255, 110, 30, 0.15);
}
.picture, .labels {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.picture {
  image-rendering: pixelated;
  outline: none;
  touch-action: none;
  cursor: crosshair;
}
.labels {
  pointer-events: none;
}
button {
  font-family: inherit;
  font-size: 10px;
  color: #1b1418;
  background: #d8c8a8;
  border: none;
  box-shadow: inset -2px -2px 0 #8a7a5a, inset 2px 2px 0 #fff6e0;
  padding: 0.6em 0.9em;
  cursor: pointer;
}
button:hover:not(:disabled) {
  background: #ffd23f;
}
button:disabled {
  opacity: 0.6;
  cursor: wait;
}
button.small {
  font-size: 8px;
}
.card {
  position: absolute;
  left: 50%;
  bottom: 1.2rem;
  transform: translateX(-50%);
  width: min(92%, 440px);
  background: rgba(18, 11, 24, 0.92);
  border: 4px solid #6b3f1f;
  box-shadow: 4px 4px 0 #000;
  padding: 1rem;
  font-size: 10px;
  line-height: 1.6;
}
.count {
  margin: 0 0 0.8rem;
  color: #ffb02e;
  text-align: center;
}
.select {
  display: flex;
  gap: 1rem;
  align-items: center;
}
.choices {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  flex: 1;
}
.hello {
  margin: 0;
}
.hello b {
  color: #ffd23f;
}
label {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 8px;
}
input {
  font-family: inherit;
  font-size: 10px;
  padding: 0.5em;
  background: #07060f;
  color: #ffd23f;
  border: 2px solid #6b3f1f;
}
.join {
  display: block;
  width: 100%;
  margin-top: 0.9rem;
  font-size: 12px;
  background: #ff7a1a;
  box-shadow: inset -3px -3px 0 #a0320a, inset 3px 3px 0 #ffc080;
}
.status, .error {
  color: #ff8a6a;
  text-align: center;
}
.note {
  margin: 0.7rem 0 0;
  font-size: 8px;
  color: #a898b8;
}
.season:has(.xmas:not(.wide)) {
  padding: 0 1rem 2rem;
}
.help {
  position: absolute;
  bottom: 0.4rem;
  left: 0;
  right: 0;
  margin: 0;
  text-align: center;
  font-size: 8px;
  color: #a898b8;
  pointer-events: none;
}
@media (max-width: 520px) {
  .bar { gap: 0.5rem; padding: 0.6rem 0.5rem; }
  .bar h1 { font-size: 8px; }
  .card { position: static; transform: none; margin-top: 0.5rem; }
  .stage { flex-direction: column; }
}
</style>
