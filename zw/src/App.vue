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
      <p class="spec">IEEE 802.15.4 · 2.4 GHz · channels 11–26</p>

      <section class="news" aria-label="Newsflashes">
        <figure v-for="n in NEWSFLASHES" :key="n.quote" class="flash">
          <span class="flash-tag">Newsflash</span>
          <blockquote>“{{ n.quote }}”</blockquote>
          <figcaption>— {{ n.who }}</figcaption>
        </figure>
      </section>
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
      </form>
      <p class="tag">
        Up to {{ MAX_PLAYERS }} rocket-ships, sixteen channels (11 to 26), no turns:
        every missile hits everybody else's channel. Dodge, fire, reload, repeat.
        Last node standing wins.
      </p>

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
            v-model="roomName"
            :maxlength="NAME_MAX"
            :placeholder="`Name it (or it's ${defaultName})`"
            aria-label="Name of your public ether"
          />
          <button :disabled="busy">New public ether</button>
        </form>
        <button :disabled="busy" @click="newGame('private')">New private ether</button>
      </div>
      <p class="hint">
        Every ether is its own little universe: its missiles never leak into other ethers.
        A public ether is listed in the lobby below, under the name you give it, and anyone
        can join it, even mid-battle. A private ether gives you a link to send to your friends.
        Either kind vanishes when its last player leaves, unless you keep it around forever
        (then only the etherverse administration can delete it).
      </p>
      <p v-if="menuError" class="error">{{ menuError }}</p>

      <section class="lobby">
        <h2>Public ethers you can join</h2>
        <p v-if="!lobby.length" class="empty">Nobody is out there. Start a public ether and be the one.</p>
        <ul v-else>
          <li v-for="g in lobby" :key="g.id">
            <span class="room">
              <strong>{{ g.name || 'Ether ?' }}</strong>
              <small>
                {{ g.hostName || 'Someone' }} · {{ g.count ?? 1 }}/{{ MAX_PLAYERS }} nodes ·
                {{ g.count === 0 ? 'empty' : g.count === 1 ? 'one lonely node' : 'battle on' }}
                <template v-if="g.keep"> · kept forever</template> · opened {{ ago(g.createdAt) }}
              </small>
            </span>
            <button @click="openGame(g.id)">Join</button>
          </li>
        </ul>
      </section>
      <p class="issues">
        Do you think you found an issue? Do you have a suggestion for a feature?
        <a href="https://github.com/tecimovic/1000_wonders/issues" target="_blank" rel="noopener">Log it here</a>
        and we may address it, unless we ran out of tokens…
      </p>
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import GameView from './components/GameView.vue'
import AdminView from './components/AdminView.vue'
import { connect } from './net/connect.js'
import { createGame, defaultRoomName, defaultPlayerName, NAME_MAX, PLAYER_NAME_MAX, MAX_PLAYERS } from './game.js'
import { loadPlayerName, savePlayerName } from './playerName.js'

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
const keep = ref(false) // "Keep it around forever" instead of auto-delete
const defaultName = computed(() => defaultRoomName(lobbyRaw.value))
const now = ref(Date.now())

// Player name: the chosen one (cookie), or "Player N" assigned for this visit.
const nameInput = ref(loadPlayerName())
const assignedName = ref('')
const playerName = computed(() => nameInput.value.trim() || assignedName.value)
let stopOnline = null

function announce() {
  stopOnline?.()
  stopOnline = db.value.whileConnected(`online/${db.value.uid}`, { name: playerName.value })
}
function saveName() {
  nameInput.value = nameInput.value.trim().slice(0, PLAYER_NAME_MAX)
  savePlayerName(nameInput.value, BASE)
  announce()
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
}

async function newGame(visibility) {
  busy.value = true
  menuError.value = ''
  try {
    const name = roomName.value.trim().slice(0, NAME_MAX) || defaultName.value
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
}
let stopLobby = null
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
    stopLobby = db.value.watch('lobby', (v) => (lobbyRaw.value = v))
  } catch (e) {
    connectError.value = e.message
  }
})
onUnmounted(() => {
  window.removeEventListener('popstate', onPop)
  clearInterval(clock)
  stopLobby?.()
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
  display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: 0.7rem;
  max-width: 52rem; margin: 1.4rem auto 0.4rem; text-align: left;
}
.flash {
  margin: 0; padding: 0.7rem 0.9rem 0.6rem; position: relative;
  background: var(--panel); border: 1px solid var(--line); border-left: 3px solid var(--red);
  border-radius: 8px; transform: rotate(-0.6deg);
}
.flash:nth-child(2) { transform: rotate(0.5deg); }
.flash:nth-child(3) { transform: rotate(-0.3deg); }
.flash-tag {
  display: inline-block; padding: 0.05rem 0.45rem; border-radius: 3px;
  font: 700 0.7rem var(--heading); letter-spacing: 0.18em; text-transform: uppercase;
  color: #fff; background: var(--red); animation: blink-tag 1.6s steps(2, start) infinite;
}
.flash:nth-child(2) .flash-tag { animation-delay: 0.5s; }
.flash:nth-child(3) .flash-tag { animation-delay: 1s; }
@keyframes blink-tag { to { background: var(--red-deep); } }
@media (prefers-reduced-motion: reduce) { .flash-tag { animation: none; } }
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
.tag { font-size: 1.15rem; max-width: 34rem; margin: 0.8rem auto 1.5rem; }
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
.lobby { margin: 2.5rem auto 0; max-width: 30rem; text-align: left; }
.lobby h2 { font-size: 1.05rem; color: var(--dim); text-transform: uppercase; letter-spacing: 0.1em; }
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
