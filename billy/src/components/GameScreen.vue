<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { createGame, WIDTH, HEIGHT } from '../game/engine.js'
import { createInput } from '../game/input.js'
import { objectIconUrls } from '../game/sprites.js'
import { objectName } from '../game/objects.js'
import { loadPreferences, savePreference, loadSessionPreferences, saveSessionPreference } from '../preferences.js'

const stage = ref(null)
const canvas = ref(null)
const inventoryBar = ref(null)
const scale = ref(3)
const status = ref({ state: 'playing', place: 'room', areaTitle: '', roomTitle: '', roomDescription: '', roomNumber: 1, roomCount: 1, inventory: [], deathMessage: null, flight: null })

// The inventory always shows this many slots; items fill them from the left.
const INVENTORY_SLOTS = 4
const objectIcons = objectIconUrls()

const input = createInput()
let game = null

// Overlays that pause the game (at most one shows; checked in this order):
//   welcome       coming back to a saved game: "Continue" (Enter) or
//                 "Start from beginning"
//   confirmStart  "Are you sure? Progress will be lost." (from "Start from
//                 beginning" or the "Start over" link)
//   help          first-visit help: the controls, shown the first time
//                 (this visit) Billy enters each room ('room') or tunnel
//                 ('tunnel'). "Dismiss" hides that kind for the rest of the
//                 browser session (the dismissedHelp session preference);
//                 "Dismiss, don't show again" for good (hideHelp).
const welcome = ref(false)
const confirmStart = ref(false)
const help = ref(null)          // null, 'room' or 'tunnel'
const seenPlaces = new Set()
let paused = false

function onStatus(s) {
  status.value = s
  // Help waits until the welcome is answered (it may start a new game).
  if (!welcome.value) maybeShowHelp(s)
}

function maybeShowHelp(s) {
  if (seenPlaces.has(s.placeId)) return
  seenPlaces.add(s.placeId)
  if (loadPreferences().hideHelp?.[s.place] || loadSessionPreferences().dismissedHelp?.[s.place]) return
  help.value = s.place
  pause()
}

function pause() {
  paused = true
  game?.stop()
}

/** Unpauses the game, unless an overlay is still up. */
function resume() {
  if (welcome.value || confirmStart.value || help.value) return
  // Keys pressed while reading don't count.
  input.state.walk = 0
  input.state.jump = false
  paused = false
  game.start()
}

function dismissHelp(forever = false) {
  if (forever) savePreference('hideHelp', { ...loadPreferences().hideHelp, [help.value]: true })
  else saveSessionPreference('dismissedHelp', { ...loadSessionPreferences().dismissedHelp, [help.value]: true })
  help.value = null
  resume()
}

function continueGame() {
  welcome.value = false
  maybeShowHelp(status.value)
  resume()
}

/** "Start from beginning" / "Start over": ask first. */
function askStartOver() {
  confirmStart.value = true
  pause()
}

function startOverConfirmed() {
  confirmStart.value = false
  welcome.value = false
  game.newGame()
  resume()
}

function startOverCancelled() {
  confirmStart.value = false
  resume()
}
let resizeObserver = null

// The biggest whole-number zoom that fits, so pixels stay square and crisp.
function fit() {
  const el = stage.value
  if (!el) return
  const bar = inventoryBar.value
  const barHeight = bar ? bar.offsetHeight + parseFloat(getComputedStyle(bar).marginBottom) : 0
  const s = Math.floor(Math.min(el.clientWidth / WIDTH, (el.clientHeight - barHeight) / HEIGHT))
  scale.value = Math.max(1, s)
}

function onKeyDown(e) {
  const enterOrEscape = e.code === 'Enter' || e.code === 'Escape'
  // Asked whether to throw away the progress: Enter and Escape say no.
  if (confirmStart.value && enterOrEscape) {
    e.preventDefault()
    startOverCancelled()
    return
  }
  if (welcome.value && e.code === 'Enter') {
    e.preventDefault()
    continueGame()
    return
  }
  if (welcome.value) return
  if (help.value && enterOrEscape) {
    e.preventDefault()
    dismissHelp()
    return
  }
  const over = status.value.state === 'won' || status.value.state === 'dead'
  if (over && (e.code === 'Enter' || e.code === 'KeyR')) {
    e.preventDefault()
    game.restart()
  }
}

function press(action, on) {
  input.set(action, on)
}

onMounted(() => {
  // Continue where the player left off (saved each time Billy dies), once
  // they say so: the welcome overlay.
  const progress = loadPreferences().progress
  welcome.value = Boolean(progress)
  game = createGame(canvas.value, input.state, {
    onStatus,
    progress,
    onProgress: p => savePreference('progress', p)
  })
  // Saved progress that no longer fits the world: just a new game.
  if (!game.resumed) {
    welcome.value = false
    maybeShowHelp(status.value)
  }
  if (welcome.value) paused = true
  input.attach()
  window.addEventListener('keydown', onKeyDown)
  resizeObserver = new ResizeObserver(fit)
  resizeObserver.observe(stage.value)
  fit()
  // An overlay up already: show the room behind it, paused.
  if (paused) game.stop()
  else game.start()
})

onUnmounted(() => {
  game?.stop()
  input.detach()
  window.removeEventListener('keydown', onKeyDown)
  resizeObserver?.disconnect()
})
</script>

<template>
  <div class="game">
    <div ref="stage" class="stage">
      <div ref="inventoryBar" class="inventory" :style="{ width: WIDTH * scale + 'px' }">
        <span class="inventory-label">Inventory</span>
        <span
          v-for="i in INVENTORY_SLOTS"
          :key="i"
          class="slot"
          :title="objectName(status.inventory[i - 1])"
        >
          <img v-if="status.inventory[i - 1]" :src="objectIcons[status.inventory[i - 1]]" :alt="objectName(status.inventory[i - 1])" class="slot-icon" />
        </span>
      </div>
      <div class="screen" :style="{ width: WIDTH * scale + 'px', height: HEIGHT * scale + 'px' }">
        <canvas ref="canvas" class="canvas"></canvas>
        <div v-if="confirmStart" class="overlay" role="alertdialog" aria-label="Start from beginning?">
          <div class="overlay-title">Are you sure?</div>
          <div class="overlay-text">Progress will be lost. Billy starts again from the very beginning, with nothing in his pockets.</div>
          <div class="help-buttons">
            <button type="button" class="again again--quiet" @click="startOverConfirmed">Yes, start from beginning</button>
            <button type="button" class="again" @click="startOverCancelled">No, keep my progress</button>
          </div>
          <div class="overlay-hint">Enter or Escape: no</div>
        </div>
        <div v-else-if="status.state === 'won'" class="overlay">
          <div class="overlay-title">Billy is free!</div>
          <div class="overlay-text">Two keys, a rope, a tunnel and one flower later, the giant parrot let him through. One very brave capybara walks out into the sunshine. The end!</div>
          <button type="button" class="again" @click="game.restart()">Play again</button>
          <div class="overlay-hint">or press Enter</div>
        </div>
        <div v-else-if="status.state === 'dead'" class="overlay overlay--dead">
          <div class="overlay-title">Billy has died.</div>
          <div class="overlay-text">Rest in peace. {{ status.deathMessage }}</div>
          <button type="button" class="again" @click="game.restart()">Try this {{ status.place === 'tunnel' ? 'tunnel' : 'room' }} again</button>
          <div class="overlay-hint">or press Enter</div>
        </div>
        <div v-else-if="welcome" class="overlay" role="dialog" aria-label="Welcome back">
          <div class="overlay-title">Welcome back!</div>
          <div class="overlay-text">Billy is waiting for you in <b>{{ status.roomTitle }}</b> ({{ status.areaTitle }}).</div>
          <div class="help-buttons">
            <button type="button" class="again" @click="continueGame">Continue</button>
            <button type="button" class="again again--quiet" @click="askStartOver">Start from beginning</button>
          </div>
          <div class="overlay-hint">Enter: continue</div>
        </div>
        <div v-else-if="help" class="overlay help-dialog" role="dialog" aria-label="How to play">
          <template v-if="help === 'room'">
            <div class="help-title">How to move Billy</div>
            <ul class="help-keys">
              <li><span class="keys"><kbd>←</kbd><kbd>→</kbd></span> walk. Tap once: Billy keeps walking on his own.</li>
              <li><span class="keys"><kbd>↓</kbd></span> stop.</li>
              <li><span class="keys"><kbd>↑</kbd><kbd>Space</kbd></span> jump. On a rope, jump again to let go.</li>
              <li><span class="keys"><kbd>Enter</kbd></span> try again after Billy dies.</li>
            </ul>
            <div class="help-note">Grab keys to open doors. Touching monsters or water is deadly. On a touch screen, use the buttons under the game.</div>
          </template>
          <template v-else>
            <div class="help-title">How to fly through a tunnel</div>
            <ul class="help-keys">
              <li><span class="keys"><kbd>Space</kbd><kbd>↑</kbd></span> flap: a condor carries Billy, and each press makes it flap up.</li>
              <li><span class="keys">gravity</span> pulls him down in between. Holding the key does nothing.</li>
              <li><span class="keys">jungle</span> fly through the gaps between the spiders and the flytraps. Touch anything (the canopy and the swamp too) and the condor lets go.</li>
            </ul>
            <div class="help-note">The tunnel scrolls by itself. The first flap starts the flight. On a touch screen, tap Jump.</div>
          </template>
          <div class="help-buttons">
            <button type="button" class="again" @click="dismissHelp()">Dismiss</button>
            <button type="button" class="again again--quiet" @click="dismissHelp(true)">Dismiss, don't show again</button>
          </div>
          <div class="overlay-hint">or press Enter</div>
        </div>
        <div v-else-if="status.flight?.phase === 'ready'" class="flight-hint">
          <div class="flight-hint-title">Fly, Billy, fly!</div>
          <div>Press Space, ↑ or Jump to flap. Fly through the gaps, and don't touch anything.</div>
        </div>
      </div>
    </div>

    <div class="status" :style="{ width: WIDTH * scale + 'px' }">
      <div class="room-title">
        {{ status.roomTitle }}
        <span class="room-number">
          · {{ status.areaTitle }}
          <template v-if="status.flight">· gap {{ Math.min(status.flight.passed + 1, status.flight.total) }} of {{ status.flight.total }}</template>
          <template v-else>· room {{ status.roomNumber }} of {{ status.roomCount }}</template>
        </span>
      </div>
      <div class="room-description">{{ status.roomDescription }}</div>
      <button type="button" class="start-over" @click="askStartOver">Start over</button>
    </div>

    <div class="touch-controls">
      <button
        v-for="b in [{ action: 'left', label: '◀' }, { action: 'stop', label: '■' }, { action: 'jump', label: 'Jump' }, { action: 'right', label: '▶' }]"
        :key="b.action"
        type="button"
        class="touch-btn"
        @pointerdown.prevent="press(b.action, true)"
        @pointerup="press(b.action, false)"
        @pointercancel="press(b.action, false)"
        @pointerleave="press(b.action, false)"
        @contextmenu.prevent
      >{{ b.label }}</button>
    </div>
  </div>
</template>

<style scoped>
.game {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 0 16px 16px;
}

.stage {
  flex: 1;
  min-height: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.screen {
  position: relative;
  box-shadow: 0 0 0 3px #2a1850, 0 0 40px rgba(138, 45, 92, 0.35);
}

.canvas {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
}

.overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: rgba(11, 8, 32, 0.78);
  text-align: center;
}

/* Over the tunnel before the first flap: at the bottom, out of Billy's way. */
.flight-hint {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 14%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 0 12px;
  color: #f2ecd8;
  font-size: 14px;
  text-align: center;
  text-shadow: 0 1px 3px #000;
  pointer-events: none;
  animation: hint-pulse 1.2s ease-in-out infinite alternate;
}

.flight-hint-title {
  font-size: clamp(16px, 3vw, 28px);
  font-weight: 800;
  color: #ffe14d;
}

@keyframes hint-pulse {
  from { opacity: 0.65; }
  to   { opacity: 1; }
}

/* Leave the gravestone in view: dim the room only lightly. */
.overlay--dead {
  justify-content: flex-start;
  padding-top: 8%;
  background: rgba(11, 8, 32, 0.45);
}

.overlay--dead .overlay-title {
  color: #ff6b6b;
}

.overlay-title {
  font-size: clamp(20px, 4vw, 40px);
  font-weight: 800;
  color: #ffe14d;
  letter-spacing: 0.04em;
}

.overlay-text,
.overlay-hint {
  color: #b9b0d8;
  font-size: 14px;
}

.again {
  margin-top: 6px;
  padding: 8px 20px;
  font: inherit;
  font-weight: 700;
  color: #0b0820;
  background: #3fbf8f;
  border: none;
  border-radius: 6px;
  cursor: pointer;
}

.again:hover {
  background: #5fdfaf;
}

.again--quiet {
  color: #f2ecd8;
  background: #2a1850;
  border: 1px solid #4a3080;
}

.again--quiet:hover {
  background: #4a3080;
}

.help-dialog {
  /* On small screens the room is small: scroll rather than spill out. */
  justify-content: safe center;
  overflow-y: auto;
  padding: 12px 16px;
  background: rgba(11, 8, 32, 0.88);
}

.help-title {
  font-size: clamp(16px, 3vw, 26px);
  font-weight: 800;
  color: #ffe14d;
}

.help-keys {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: left;
  color: #f2ecd8;
  font-size: 14px;
}

.keys {
  display: inline-flex;
  justify-content: flex-end;
  gap: 4px;
  min-width: 96px;
  margin-right: 10px;
  color: #b9b0d8;
  font-style: italic;
}

kbd {
  min-width: 22px;
  padding: 1px 6px;
  font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace;
  font-style: normal;
  font-size: 13px;
  text-align: center;
  color: #0b0820;
  background: #f2ecd8;
  border-radius: 4px;
  box-shadow: 0 2px 0 #8a7fb0;
}

.help-note {
  max-width: 520px;
  color: #b9b0d8;
  font-size: 13px;
}

/* Phones: the room is too small to hold the help, so it covers the page. */
@media (max-width: 560px), (max-height: 420px) {
  .help-dialog {
    position: fixed;
    z-index: 10;
    background: rgba(11, 8, 32, 0.95);
  }
  .keys { min-width: 72px; margin-right: 8px; }
}

.help-buttons {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.status {
  max-width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace;
  font-size: 14px;
  color: #b9b0d8;
}

.room-title {
  color: #f2ecd8;
  font-weight: 700;
}

.room-number {
  font-weight: 400;
  opacity: 0.6;
}

.room-description {
  font-weight: 400;
}

.start-over {
  align-self: flex-start;
  margin-top: 2px;
  padding: 0;
  font: inherit;
  font-size: 12px;
  color: #b9b0d8;
  background: none;
  border: none;
  text-decoration: underline;
  opacity: 0.6;
  cursor: pointer;
}

.start-over:hover {
  opacity: 1;
}

.inventory {
  max-width: 100%;
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}

.inventory-label {
  margin-right: 4px;
  font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace;
  font-size: 13px;
  color: #b9b0d8;
}

.slot {
  width: 34px;
  height: 34px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #120d2e;
  border: 2px solid #2a1850;
  border-radius: 6px;
}

.slot-icon {
  width: 24px;
  height: 24px;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  animation: pop-in 0.35s ease-out;
}

@keyframes pop-in {
  0%   { transform: scale(2.2); }
  100% { transform: scale(1); }
}

/* On-screen buttons, only on touch screens. */
.touch-controls {
  display: none;
  gap: 12px;
  width: 100%;
  max-width: 480px;
}

@media (hover: none) and (pointer: coarse) {
  .touch-controls {
    display: flex;
  }
}

.touch-btn {
  flex: 1;
  height: 64px;
  font: inherit;
  font-size: 20px;
  font-weight: 700;
  color: #f2ecd8;
  background: #2a1850;
  border: 2px solid #4a3080;
  border-radius: 12px;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

.touch-btn:active {
  background: #4a3080;
}
</style>
