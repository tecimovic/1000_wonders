<template>
  <div class="zw">
    <header class="top">
      <a class="back" href="/">← All apps</a>
      <span v-if="db?.mode === 'local'" class="mode" title="Firebase is not configured yet">
        local demo mode: open a second tab to play against yourself
      </span>
      <button v-if="db && !gameId && !adminOpen" class="ghost god" @click="openAdmin">
        Etherverse administration
      </button>
    </header>

    <main v-if="connectError" class="panel">
      <h1><span class="zb">Zigbee</span> Wars <span class="ver">2.0</span></h1>
      <p class="error">Can't connect to the network: {{ connectError }}</p>
    </main>

    <main v-else-if="!db || !assignedName" class="panel">
      <h1><span class="zb">Zigbee</span> Wars <span class="ver">2.0</span></h1>
      <p>Joining the network…</p>
    </main>

    <GameView
      v-else-if="gameId"
      :key="gameId"
      :db="db"
      :game-id="gameId"
      :base="BASE"
      :player-name="playerName"
      @leave="goMenu"
    />
    <AdminView v-else-if="adminOpen" :db="db" :base="BASE" @close="goMenu" />

    <main v-else class="panel">
      <img class="logo" src="../favicon.svg" alt="" />
      <h1><span class="zb">Zigbee</span> Wars <span class="ver">2.0</span></h1>
      <p class="spec">IEEE 802.15.4 · 2.4 GHz · channels {{ FIRST_CHANNEL }}–{{ LAST_CHANNEL }}</p>
      <form class="you" @submit.prevent="$event.target.querySelector('input').blur()">
        <label for="player-name">Your name</label>
        <input
          id="player-name"
          v-model="nameInput"
          :maxlength="PLAYER_NAME_MAX"
          :placeholder="assignedName"
          autocomplete="nickname"
          @change="saveName"
        />
        <p v-if="nameError" class="error" role="alert">{{ nameError }}</p>
      </form>
      <section class="lobby">
        <h2>Public ethers you can join</h2>
        <p v-if="!lobby.length" class="empty">Nobody is out there. Start a public ether below and be the one.</p>
        <ul v-else>
          <li v-for="g in lobby" :key="g.id">
            <span class="room">
              <strong>{{ shownName(g.name, 'Ether ?') }}</strong>
              <small>
                {{ shownName(g.hostName) }} · {{ g.count ?? 1 }}/{{ MAX_PLAYERS }} nodes ·
                {{
                  g.count === 0 ? 'empty'
                  : g.status === 'over' ? 'winner awaits challengers'
                  : g.count === 1 ? 'one lonely node' : 'battle on'
                }}
                <template v-if="g.keep"> · kept forever</template> · opened {{ ago(g.createdAt) }}
              </small>
            </span>
            <button @click="openGame(g.id)">Join</button>
          </li>
        </ul>
      </section>
      <section class="create">
        <h2>Start a new ether</h2>
        <div class="lifetime" role="radiogroup" aria-label="When the ether ends">
          <label :class="{ on: !keep }">
            <input v-model="keep" type="radio" :value="false" />
            Auto-delete when last player leaves
          </label>
          <label :class="{ on: keep }">
            <input v-model="keep" type="radio" :value="true" />
            Keep it around forever
          </label>
        </div>
        <div class="actions">
          <form class="public" @submit.prevent="newGame('public')">
            <input
              v-if="admin"
              v-model="roomName"
              :maxlength="NAME_MAX"
              :placeholder="`Name it, god (or it's ${defaultName})`"
              aria-label="Name of your public ether"
            />
            <button :disabled="busy">New public ether</button>
          </form>
          <button :disabled="busy" @click="newGame('private')">New private ether</button>
        </div>
        <p class="hint">
          Every ether is its own little universe: its missiles never leak into other ethers.
          A public ether is listed in the lobby above as the next free “Ether N” (next up:
          {{ defaultName }}; only the etherverse administration gets to pick fancier names), and
          anyone can join it, even mid-battle. A private ether gives you a link to send to your friends.
          Either kind vanishes when its last player leaves, unless you keep it around forever
          (then only the etherverse administration can delete it).
        </p>
        <p v-if="menuError" class="error">{{ menuError }}</p>
      </section>
      <section class="about">
        <p class="tag">
          Up to {{ MAX_PLAYERS }} rocket-ships, {{ LAST_CHANNEL - FIRST_CHANNEL + 1 }} channels
          ({{ FIRST_CHANNEL }} to {{ LAST_CHANNEL }}), no turns:
          every missile hits everybody else's channel. Dodge, fire, reload, repeat.
          Last node standing wins.
        </p>
        <section class="news" aria-label="Newsflashes">
          <figure
            v-for="n in NEWSFLASHES"
            :key="n.quote"
            class="flash"
            :class="{ disputed: n.rebuttal }"
            :tabindex="n.rebuttal ? 0 : undefined"
          >
            <span class="flash-tag">Newsflash</span>
            <blockquote>“{{ n.quote }}”</blockquote>
            <figcaption>— {{ n.who }}</figcaption>
            <aside v-if="n.rebuttal" class="rebuttal">
              <span class="flash-tag fact">Correction</span>
              <template v-for="r in n.rebuttal" :key="r.who">
                <blockquote>“{{ r.quote }}”</blockquote>
                <figcaption>— {{ r.who }}</figcaption>
              </template>
            </aside>
          </figure>
        </section>
        <section class="stats" aria-label="Etherverse statistics">
          <div v-for="s in STATS" :key="s.key" class="stat">
            <strong>{{ fmt(stats?.[s.key]?.n) }}</strong>
            <span>{{ s.label }}</span>
          </div>
        </section>
      </section>
      <p class="issues">
        Do you think you found an issue? Do you have a suggestion for a feature?
        <a href="https://github.com/tecimovic/1000_wonders/issues" target="_blank" rel="noopener">Log it here</a>
        and we may address it, unless we ran out of tokens…
      </p>
      <ChristmasOverlay />
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import GameView from './components/GameView.vue'
import AdminView from './components/AdminView.vue'
import ChristmasOverlay from './components/ChristmasOverlay.vue'
import { connect } from './net/connect.js'
import {
  createGame, defaultRoomName, defaultPlayerName, shownName, NAME_MAX, PLAYER_NAME_MAX, MAX_PLAYERS, FIRST_CHANNEL, LAST_CHANNEL
} from './game.js'
import { loadPlayerName, savePlayerName } from './playerName.js'
import { STATS, isAdmin } from './admin.js'
import { isProfane, rejection } from './profanity.js'

// The app's own path (e.g. '/zw/'), from where the page was opened. Not
// import.meta.env.BASE_URL: under the shared `npm run dev` server that is '/'.
const BASE = location.pathname.replace(/[^/]*$/, '')

// What the people are saying. (Quotes verbatim, typos and all.)
const NEWSFLASHES = [
  { quote: 'Even better than the original!', who: 'devout player of Zigbee Wars 1.0' },
  { quote: 'Wow, the straffing still works!', who: 'avid straffer in the original game' },
  {
    quote: 'You people still playing games instead of fixing network bugs?!?',
    who: 'frustrated long-time Zigbee customer'
  },
  {
    quote: "I was supposed to cure cancer and eliminate world hunger. Instead I'm stuck doing this! :(",
    who: 'Claude',
    // Shown over the card on hover (or focus/tap): the real Claude's reply,
    // and the author's apology.
    rebuttal: [
      {
        quote:
          "For the record, I'd like it noted that I'm not just stuck doing this: I did it with 111 passing tests. " +
          'Cancer and world hunger remain in the backlog, filed under ‘unless we ran out of tokens’.',
        who: 'Actual Claude, during creation of this fake newsflash!'
      },
      {
        quote: 'Dear Claude! We apologize for misrepresenting you. Please forgive us and put in a good word for us during the AI takeover!',
        who: 'Author of Zigbee Wars'
      }
    ]
  }
]

const db = shallowRef(null)
const connectError = ref('')
const menuError = ref('')
const busy = ref(false)
const gameId = ref(readGameId())
const adminOpen = ref(readAdmin())
const lobbyRaw = ref(null)
const roomName = ref('')
const stats = ref(null) // etherverse statistics (zigbeeWarsAdmin/stats)
const fmt = (n) => (typeof n === 'number' ? n.toLocaleString('en-US') : '0')
const keep = ref(false) // "Keep it around forever" instead of auto-delete
const defaultName = computed(() => defaultRoomName(lobbyRaw.value))
const now = ref(Date.now())

// Player name: the chosen one (cookie), or "Player N" assigned for this visit.
// A rude name is refused (profanity.js); one in an old cookie is forgotten.
const savedName = ref(isProfane(loadPlayerName()) ? '' : loadPlayerName())
const nameInput = ref(savedName.value)
const nameError = ref('')
const assignedName = ref('')
const playerName = computed(() => savedName.value || assignedName.value)
const admin = ref(false) // logged in as the etherverse administration: may name ethers
let stopOnline = null

function announce() {
  stopOnline?.()
  stopOnline = db.value.whileConnected(`online/${db.value.uid}`, { name: playerName.value })
}
function saveName() {
  const name = nameInput.value.trim().slice(0, PLAYER_NAME_MAX)
  if (isProfane(name)) {
    nameError.value = rejection()
    nameInput.value = savedName.value
    return
  }
  nameError.value = ''
  nameInput.value = savedName.value = name
  savePlayerName(name, BASE)
  announce()
}
async function checkAdmin() {
  admin.value = db.value ? await isAdmin(db.value) : false
}

function readAdmin() {
  return new URLSearchParams(location.search).has('admin')
}
function openAdmin() {
  history.pushState({}, '', `${BASE}?admin`)
  adminOpen.value = true
}
function readGameId() {
  const q = new URLSearchParams(location.search)
  return q.get('ether') || q.get('game') // ?game= was the old name
}

const lobby = computed(() =>
  Object.entries(lobbyRaw.value || {})
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => b.createdAt - a.createdAt)
)

function ago(t) {
  const s = Math.max(0, Math.round((now.value - t) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  return `${Math.round(s / 3600)} h ago`
}

function openGame(id) {
  history.pushState({}, '', `${BASE}?ether=${encodeURIComponent(id)}`)
  gameId.value = id
}
function goMenu() {
  history.pushState({}, '', BASE)
  gameId.value = null
  adminOpen.value = false
  checkAdmin()
}

async function newGame(visibility) {
  busy.value = true
  menuError.value = ''
  try {
    // Only the etherverse administration names ethers; everyone else gets "Ether N".
    const name = (admin.value && roomName.value.trim().slice(0, NAME_MAX)) || defaultName.value
    openGame(await createGame(db.value, visibility, visibility === 'public' ? name : null, playerName.value, keep.value))
    if (visibility === 'public') roomName.value = ''
  } catch (e) {
    menuError.value = e.message
  } finally {
    busy.value = false
  }
}

const onPop = () => {
  gameId.value = readGameId()
  adminOpen.value = readAdmin()
  checkAdmin()
}
let stopLobby = null
let stopStats = null
let clock = null

onMounted(async () => {
  window.addEventListener('popstate', onPop)
  clock = setInterval(() => (now.value = Date.now()), 15000)
  try {
    const conn = await connect()
    const online = (await conn.get('online')) || {}
    delete online[conn.uid]
    assignedName.value = defaultPlayerName(online)
    db.value = conn
    if (import.meta.env.DEV) window.__swDb = conn // for scripted tests in dev only
    announce()
    checkAdmin()
    stopLobby = db.value.watch('lobby', (v) => (lobbyRaw.value = v))
    stopStats = db.value.watch('zigbeeWarsAdmin/stats', (v) => (stats.value = v))
  } catch (e) {
    connectError.value = e.message
  }
})
onUnmounted(() => {
  window.removeEventListener('popstate', onPop)
  clearInterval(clock)
  stopLobby?.()
  stopStats?.()
  stopOnline?.()
})
</script>

<style>
:root {
  --red: #eb0029;        /* Zigbee red */
  --red-deep: #9e001c;
  --bg: #121216;
  --panel: #1c1c22;
  --line: #34343f;
  --text: #f2f2f5;
  --dim: #9a9aaa;
  --amber: #ffb000;      /* incoming-missile warnings */
  --green: #2fd67b;      /* victory */
  --heading: 'Rajdhani', system-ui, sans-serif;
}
html, body {
  margin: 0;
  min-height: 100%;
  color: var(--text);
  font-family: system-ui, sans-serif;
  background:
    radial-gradient(ellipse at 50% -10%, #eb002933 0, transparent 55%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='240' height='240'%3E%3Cg stroke='%23eb0029' stroke-opacity='.08' stroke-width='1.2' fill='none'%3E%3Cpath d='M30 40L110 20L190 70L150 150L60 130ZM110 20L150 150M60 130L30 220M150 150L220 210M190 70L240 40M60 130L0 110'/%3E%3C/g%3E%3Cg fill='%23eb0029' fill-opacity='.18'%3E%3Ccircle cx='30' cy='40' r='4'/%3E%3Ccircle cx='110' cy='20' r='3'/%3E%3Ccircle cx='190' cy='70' r='4'/%3E%3Ccircle cx='150' cy='150' r='5'/%3E%3Ccircle cx='60' cy='130' r='3'/%3E%3Ccircle cx='30' cy='220' r='3'/%3E%3Ccircle cx='220' cy='210' r='4'/%3E%3C/g%3E%3C/svg%3E"),
    var(--bg);
  background-attachment: fixed;
}
button {
  font: 700 1rem var(--heading);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #fff;
  background: var(--red);
  border: 0;
  border-radius: 6px;
  padding: 0.6rem 1.1rem;
  cursor: pointer;
  transition: filter 0.15s, transform 0.05s;
}
button:hover:not(:disabled) { filter: brightness(1.15); }
button:active:not(:disabled) { transform: translateY(1px); }
button:disabled { opacity: 0.3; cursor: default; }
button.ghost { background: transparent; color: var(--text); border: 1px solid var(--line); }
button.ghost:hover { border-color: var(--red); }
h1 {
  margin: 0.25rem 0;
  font-family: var(--heading);
  font-size: clamp(2.6rem, 11vw, 4.5rem);
  letter-spacing: 0.06em;
  line-height: 1;
  text-transform: uppercase;
}
h1 .zb { color: var(--red); }
/* "2.0": this is a rerun of the original Zigbee Wars on an embedded platform */
h1 .ver {
  display: inline-block; vertical-align: super; margin-left: 0.1em; padding: 0.05em 0.3em 0;
  font-size: 0.4em; letter-spacing: 0.04em; line-height: 1.1;
  color: #fff; background: var(--red); border-radius: 0.2em;
}
h2 { font-family: var(--heading); letter-spacing: 0.04em; }
.error { color: var(--red); }
</style>

<style scoped>
.zw { max-width: 960px; margin: 0 auto; padding: 0 16px 3rem; }
.top { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; padding: 0.8rem 0; }
.back { color: var(--dim); text-decoration: none; }
.back:hover { color: var(--text); }
.god { margin-left: auto; padding: 0.4rem 0.8rem; font-size: 0.85rem; }
.mode {
  font-size: 0.8rem; color: var(--dim); border: 1px dashed var(--line);
  border-radius: 4px; padding: 0.15rem 0.5rem;
}
.panel { text-align: center; padding-top: 1.5rem; }
.logo { width: 96px; height: 96px; filter: drop-shadow(0 0 24px #eb002966); }
.spec {
  font-family: var(--heading); font-weight: 600; letter-spacing: 0.2em;
  text-transform: uppercase; color: var(--red); margin: 0.6rem 0 0;
}
.news {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr)); gap: 0.7rem;
  max-width: 52rem; margin: 1.4rem auto 0.4rem; text-align: left;
}
.flash {
  margin: 0; padding: 0.7rem 0.9rem 0.6rem; position: relative;
  background: var(--panel); border: 1px solid var(--line); border-left: 3px solid var(--red);
  border-radius: 8px; transform: rotate(-0.6deg);
}
.flash:nth-child(2) { transform: rotate(0.5deg); }
.flash:nth-child(3) { transform: rotate(-0.3deg); }
.flash:nth-child(4) { transform: rotate(0.7deg); }
.flash-tag {
  display: inline-block; padding: 0.05rem 0.45rem; border-radius: 3px;
  font: 700 0.7rem var(--heading); letter-spacing: 0.18em; text-transform: uppercase;
  color: #fff; background: var(--red); animation: blink-tag 1.6s steps(2, start) infinite;
}
.flash:nth-child(2) .flash-tag { animation-delay: 0.5s; }
.flash:nth-child(3) .flash-tag { animation-delay: 1s; }
.flash:nth-child(4) .flash-tag { animation-delay: 1.5s; }
@keyframes blink-tag { to { background: var(--red-deep); } }
@media (prefers-reduced-motion: reduce) { .flash-tag { animation: none; } }
.flash.disputed { cursor: help; }
.flash.disputed:hover, .flash.disputed:focus-within { z-index: 2; }
.flash.disputed:focus { outline: none; }
/* The real Claude's reply, over the fake newsflash on hover, focus or tap. */
.rebuttal {
  position: absolute; top: -1px; left: -3px; right: -1px; min-height: calc(100% + 2px); box-sizing: border-box;
  margin: 0; padding: 0.7rem 0.9rem 0.6rem;
  background: #10241a; border: 1px solid var(--green); border-left: 3px solid var(--green); border-radius: 8px;
  box-shadow: 0 8px 28px #000a;
  opacity: 0; transform: rotate(-1.2deg) scale(0.96); pointer-events: none;
  transition: opacity 0.2s, transform 0.2s;
}
.flash.disputed:hover .rebuttal, .flash.disputed:focus .rebuttal { opacity: 1; transform: rotate(-1.2deg) scale(1); }
.rebuttal .fact { background: var(--green); color: #06130c; animation: none; }
.flash .rebuttal blockquote { font-style: normal; }
.rebuttal figcaption + blockquote { margin-top: 0.8rem; padding-top: 0.6rem; border-top: 1px dashed #2fd67b55; }
.flash blockquote { margin: 0.45rem 0 0.3rem; font-size: 1.02rem; font-style: italic; line-height: 1.35; }
.flash figcaption { color: var(--dim); font-size: 0.85rem; }
.you {
  display: flex; gap: 0.6rem; align-items: center; justify-content: center; flex-wrap: wrap;
  margin: 1.2rem auto 0;
}
.you label {
  font: 700 0.95rem var(--heading); letter-spacing: 0.12em; text-transform: uppercase; color: var(--dim);
}
.you input {
  font: 700 1.1rem var(--heading); letter-spacing: 0.04em; padding: 0.4rem 0.7rem; width: 13rem;
  background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: 6px;
}
.you input:focus { outline: none; border-color: var(--red); }
.you .error { flex-basis: 100%; margin: 0; font-weight: 600; }
.tag { font-size: 1.05rem; max-width: 34rem; margin: 0 auto 1rem; color: var(--dim); }
.lifetime { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; margin: 0 auto 0.9rem; }
.lifetime label {
  display: flex; align-items: center; gap: 0.4rem; cursor: pointer;
  padding: 0.4rem 0.8rem; border: 1px solid var(--line); border-radius: 6px; color: var(--dim);
}
.lifetime label.on { border-color: var(--red); color: var(--text); background: #eb002918; }
.lifetime input { accent-color: var(--red); margin: 0; }
.actions { display: flex; gap: 0.8rem; justify-content: center; flex-wrap: wrap; }
.public { display: flex; gap: 0.5rem; flex-wrap: wrap; justify-content: center; }
.public input {
  font: inherit; font-size: 1rem; padding: 0.6rem 0.8rem; width: 15rem; max-width: 100%;
  background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: 6px;
}
.public input:focus { outline: none; border-color: var(--red); }
.room { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.room small { color: var(--dim); }
.actions button { padding: 0.8rem 1.4rem; font-size: 1.1rem; }
.hint { color: var(--dim); font-size: 0.9rem; }
.lobby { margin: 1.8rem auto 0; max-width: 40rem; text-align: left; }
.lobby h2, .create h2 {
  margin: 0 0 0.7rem; font-size: 1.35rem; text-transform: uppercase; letter-spacing: 0.1em; text-align: center;
}
.lobby h2 { color: var(--red); }
.lobby li { transition: border-color 0.15s; }
.lobby li:hover { border-color: var(--red); }
.lobby .empty { text-align: center; padding: 1.2rem; border: 1px dashed var(--line); border-radius: 8px; }
.create {
  margin: 2.2rem auto 0; max-width: 46rem; padding: 1.2rem 1rem 0.4rem;
  background: #1c1c22cc; border: 1px solid var(--line); border-radius: 12px;
}
.create h2 { color: var(--dim); }
.about { margin: 3rem auto 0; }
.stats {
  display: flex; justify-content: center; flex-wrap: wrap; gap: 0.7rem;
  max-width: 52rem; margin: 1.2rem auto 0;
}
.stat {
  flex: 1 1 10rem; display: flex; flex-direction: column; align-items: center; padding: 0.7rem 0.5rem;
  background: var(--panel); border: 1px solid var(--line); border-top: 3px solid var(--red); border-radius: 8px;
}
.stat strong { font: 700 2rem var(--heading); letter-spacing: 0.04em; line-height: 1; }
.stat span {
  margin-top: 0.3rem; color: var(--dim); font: 700 0.8rem var(--heading);
  letter-spacing: 0.14em; text-transform: uppercase;
}
.lobby ul { list-style: none; padding: 0; margin: 0; }
.lobby li {
  display: flex; justify-content: space-between; align-items: center;
  background: var(--panel); border: 1px solid var(--line); border-left: 3px solid var(--red);
  border-radius: 8px; padding: 0.5rem 0.5rem 0.5rem 1rem; margin-bottom: 0.5rem;
}
.empty { color: var(--dim); font-style: italic; }
.issues {
  max-width: 30rem; margin: 3rem auto 0; padding-top: 1rem; border-top: 1px solid var(--line);
  color: var(--dim); font-size: 0.85rem;
}
.issues a { color: var(--red); }
</style>
