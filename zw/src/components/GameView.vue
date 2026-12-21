<template>
  <main class="game">
    <template v-if="error">
      <div v-if="error === NUKED" class="nuked" role="alert">
        <span class="boom" aria-hidden="true"></span>
        <p class="error big">{{ error }}</p>
        <p class="dim">The etherverse administration deleted this ether, battle and all.</p>
      </div>
      <p v-else class="error big">{{ error }}</p>
      <button class="ghost" @click="leave">Back to menu</button>
    </template>
    <p v-else-if="!game || !me">Tuning in…</p>

    <template v-else>
      <p v-if="game.name" class="roomname">{{ shownName(game.name) }}</p>
      <p class="nodes">
        <strong>{{ players.length }}</strong>/{{ MAX_PLAYERS }} nodes ·
        <strong>{{ alivePlayers.length }}</strong> alive ·
        <span :title="game.keep ? 'Stays until the etherverse administration deletes it' : 'Deleted when the last node leaves'">
          {{ game.keep ? 'kept forever' : 'auto-delete' }}
        </span>
      </p>

      <!-- Status line -->
      <section class="status" :class="statusClass">
        <template v-if="game.status === 'over'">
          <h2>{{ won ? 'Victory!' : `${winnerName} wins.` }}</h2>
          <p v-if="won">Last node standing. The ether is yours, until the next challenger shows up.</p>
          <p v-else>{{ myDeathText || 'Better luck next time.' }}</p>
          <button v-if="!me.alive" class="again" :disabled="respawning" @click="flyAgain">Fly again</button>
        </template>
        <template v-else-if="!me.alive">
          <h2>Your ship is space dust.</h2>
          <p>{{ myDeathText }} Watch the rest of the battle, or get back in.</p>
          <button class="again" :disabled="respawning" @click="flyAgain">Fly again</button>
        </template>
        <template v-else>
          <h2 v-if="incomingSlots.length" class="alarm">Incoming on CH {{ incomingSlots.join(', ') }}!</h2>
          <h2 v-else-if="ammo === 0">Magazine empty! Reloading…</h2>
          <h2 v-else-if="players.length === 1">All alone in the ether.</h2>
          <h2 v-else>Line up and fire!</h2>
          <p v-if="players.length === 1" class="last">
            {{ game.visibility === 'public'
              ? 'Your ether is in the public lobby: anyone can drop in.'
              : 'Send the invite link below to your friends.' }}
            Meanwhile, fly around and shoot at nothing. Nobody's judging.
          </p>
          <p v-else-if="abandonAt" class="offline">
            Everybody else went offline. You win in {{ abandonLeft }} s unless they come back.
          </p>
          <p v-else-if="note" class="last">{{ note }}</p>
        </template>
      </section>

      <!-- The 16 channels -->
      <section class="arena">
        <div class="band"><span>2.4 GHz band</span><span>MHz</span></div>
        <div class="lane">
          <div
            v-for="slot in SLOTS"
            :key="slot"
            class="cell"
            :class="{ here: ship === slot, danger: incomingSlots.includes(slot) }"
            :data-slot="slot"
          >
            <div class="sky">
              <span v-if="incomingSlots.includes(slot)" class="missile incoming"></span>
              <span v-for="key in outgoingAt(slot)" :key="key" class="missile outgoing"></span>
            </div>
            <div class="pad">
              <span v-if="ship === slot && !me.alive" class="boom">💥</span>
              <svg v-else-if="ship === slot" class="ship" viewBox="0 0 24 40" aria-label="your ship">
                <path class="flame" d="M8.5 27 12 38 15.5 27z" />
                <path d="M6 19 1 30l5-2zM18 19l5 11-5-2z" fill="var(--red)" />
                <path d="M12 1c5 6 6.5 14 6 27H6C5.5 15 7 7 12 1z" fill="#fff" />
                <path d="M12 1c2.4 2.8 3.8 5.6 4.6 9H7.4C8.2 6.6 9.6 3.8 12 1z" fill="var(--red)" />
                <path d="M9.5 14h5l-5 6h5" fill="none" stroke="var(--red)" stroke-width="1.8" stroke-linejoin="round" />
              </svg>
            </div>
            <div class="ch">{{ slot }}<small>{{ 2405 + 5 * (slot - 11) }}</small></div>
          </div>
        </div>

        <template v-if="canAct">
          <div class="mag" :class="{ empty: ammo === 0 }">
            <span class="maglabel">Magazine</span>
            <span
              v-for="i in MAX_MISSILE"
              :key="i"
              class="round"
              :class="{ full: i <= ammo, filling: i === ammo + 1 }"
              :style="i === ammo + 1 ? { '--p': refillProgress } : null"
            ></span>
            <span class="magcount">{{ ammo }}/{{ MAX_MISSILE }}</span>
          </div>

          <div class="controls">
            <button class="move" :disabled="ship === SLOTS[0]" @click="move(-1)">◀ Left</button>
            <button class="firebtn" :disabled="!canFire" @click="onFire">{{ ammo ? 'Fire' : 'Empty' }}</button>
            <button class="move" :disabled="ship === SLOTS[SLOTS.length - 1]" @click="move(1)">Right ▶</button>
          </div>
          <p class="legend">
            Keys: <kbd>←</kbd> <kbd>→</kbd> move, <kbd>Space</kbd> fires.
            Your missile goes to every other player, on the channel you're on.
            {{ MAX_MISSILE }} missiles per magazine, fire them as fast as you like;
            it refills one every {{ MISSILE_RELOAD_RATE / 1000 }} s. An incoming missile shows up {{ MISSILE_WARNING_MS / 1000 }} s before it strikes: move!
          </p>
        </template>
      </section>

      <!-- Who's in -->
      <h3 class="section-title">Nodes in this ether</h3>
      <div class="chips">
        <span
          v-for="p in players"
          :key="p.uid"
          class="chip"
          :class="{ me: p.uid === uid, dead: !p.alive, offline: !p.online, winner: p.uid === game.winner }"
          :title="!p.alive ? 'blown up' : p.online ? 'online' : 'offline'"
        >{{ shownName(p.name) }}{{ p.uid === uid ? ' (you)' : '' }}</span>
      </div>

      <template v-if="feed.length">
        <h3 class="section-title">Casualties</h3>
        <ul class="feed">
          <li v-for="k in feed" :key="k.at + k.victim">
            <strong>{{ shownName(k.byName) }}</strong> blew up <strong>{{ shownName(k.victimName) }}</strong> on CH {{ k.slot }}
          </li>
        </ul>
      </template>

      <template v-if="game.status === 'playing' && players.length < MAX_PLAYERS">
        <h3 class="section-title">Invite more nodes</h3>
        <div class="invite">
          <input :value="link" readonly @focus="$event.target.select()" />
          <button @click="copy">{{ copied ? 'Copied!' : 'Copy' }}</button>
        </div>
      </template>

      <div class="bottom">
        <button class="ghost" @click="leave">
          Leave ether
        </button>
      </div>
    </template>
  </main>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  SLOTS, MISSILE_HIDDEN_MS, MISSILE_WARNING_MS, MAX_MISSILE, MISSILE_RELOAD_RATE, MAX_PLAYERS, ABANDON_MS,
  playerList, flatten, firstBlood, lastOneOut, etherRemoval, isSlot, respawn, enterGame, leaveGame, ensureShip, moveShip, fire, die, claimVictory, shownName
} from '../game.js'
import { NUKED } from '../admin.js'

// At most this many incoming missiles are tracked at once (32 players with
// full magazines is 155); anything beyond is ignored, so a flood of forged
// missiles can't freeze the page.
const MAX_TRACKED = 200

const props = defineProps({ db: Object, gameId: String, base: String, playerName: String })
const emit = defineEmits(['leave'])

const uid = props.db.uid
const game = ref(null)
const missiles = ref({})
const ship = ref(null)
const incoming = ref({}) // key -> channel, for incoming missiles now visible
const ammo = ref(MAX_MISSILE)
const refillProgress = ref(0) // 0..1, how far the next round is
const note = ref('') // what happened to the last missile that came our way
const error = ref('')
const copied = ref(false)
const abandonAt = ref(null)
const now = ref(Date.now())

const link = computed(() => `${location.origin}${props.base}?ether=${props.gameId}`)
const players = computed(() => playerList(game.value))
const alivePlayers = computed(() => players.value.filter((p) => p.alive))
const me = computed(() => game.value?.players?.[uid] || null)
const nameOf = (id) => game.value?.players?.[id]?.name || 'Someone'
const playing = computed(() => game.value?.status === 'playing')
const canAct = computed(() => playing.value && me.value?.alive)
const canFire = computed(() => canAct.value && ammo.value > 0)
const won = computed(() => game.value?.status === 'over' && game.value.winner === uid)
const winnerName = computed(() => (game.value?.winner ? shownName(nameOf(game.value.winner)) : 'Nobody'))
const feed = computed(() =>
  Object.values(game.value?.kills || {}).sort((a, b) => b.at - a.at).slice(0, 8)
)
const myDeathText = computed(() => {
  // The latest one: after a respawn, you may have died more than once.
  const k = Object.values(game.value?.kills || {})
    .filter((k) => k.victim === uid)
    .sort((a, b) => b.at - a.at)[0]
  return k ? `${shownName(k.byName)} blew you up on CH ${k.slot}.` : ''
})
const statusClass = computed(() => ({
  won: won.value,
  lost: game.value?.status === 'over' && !won.value,
  dead: playing.value && !me.value?.alive,
  ready: canFire.value,
  alarm: incomingSlots.value.length > 0
}))
const incomingSlots = computed(() => [...new Set(Object.values(incoming.value))].sort((a, b) => a - b))
const outgoingAt = (slot) =>
  Object.entries(missiles.value || {})
    .filter(([, m]) => m?.by === uid && m.slot === slot)
    .map(([key]) => key)
const abandonLeft = computed(() => Math.max(0, Math.ceil((abandonAt.value - now.value) / 1000)))

async function move(dir) {
  if (!canAct.value || ship.value == null) return
  const next = Math.min(SLOTS[SLOTS.length - 1], Math.max(SLOTS[0], ship.value + dir))
  if (next === ship.value) return
  ship.value = next
  try {
    await moveShip(props.db, props.gameId, next)
  } catch (e) {
    error.value = e.message
  }
}

// The magazine, counted here: refills one round per MISSILE_RELOAD_RATE while not full.
let refillFrom = null
let raf = null
function tick() {
  const t = performance.now()
  while (ammo.value < MAX_MISSILE && t - refillFrom >= MISSILE_RELOAD_RATE) {
    ammo.value++
    refillFrom += MISSILE_RELOAD_RATE
  }
  if (ammo.value >= MAX_MISSILE) {
    refillFrom = null
    refillProgress.value = 0
    raf = null
    return
  }
  refillProgress.value = (t - refillFrom) / MISSILE_RELOAD_RATE
  raf = requestAnimationFrame(tick)
}
function takeRound() {
  if (ammo.value <= 0) return false
  if (ammo.value === MAX_MISSILE) refillFrom = performance.now()
  ammo.value--
  if (!raf) raf = requestAnimationFrame(tick)
  return true
}

async function onFire() {
  if (!canFire.value || !takeRound()) return
  try {
    await fire(props.db, props.gameId, ship.value, ammo.value)
  } catch {
    // The database refused it (e.g. the rules think the magazine is empty).
    note.value = 'Your missile jammed in the launcher. Try again.'
  }
}

function onKey(e) {
  if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return
  if (e.key === 'ArrowLeft' || e.key === 'a') move(-1)
  else if (e.key === 'ArrowRight' || e.key === 'd') move(1)
  else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowUp') onFire()
  else return
  e.preventDefault()
}

async function copy() {
  try {
    await navigator.clipboard.writeText(link.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 1500)
  } catch {
    /* the input is selectable anyway */
  }
}

let unwatchGame = null
let unwatchMissiles = null
let stopPresence = null
let stopLobby = null
let stopAutoDelete = null
let rejoined = false
const respawning = ref(false)

// Dead (or watching a won battle): back in with a full magazine.
async function flyAgain() {
  respawning.value = true
  try {
    await respawn(props.db, props.gameId)
    dying = false // can be blown up again
    ammo.value = MAX_MISSILE
    note.value = ''
  } catch (e) {
    error.value = e.message
  } finally {
    respawning.value = false
  }
}
let leaving = false
let firstMissiles = true
const seen = new Set() // keys of missiles we've looked at (tracked or ignored)
let flights = [] // incoming missiles in the air: { key, by, slot, appear, strike, wasThere, shown }
let loop = null
let abandonTimer = null
let clock = null
let dying = false

function clearFlights() {
  flights = []
  incoming.value = {}
  if (loop) clearInterval(loop)
  loop = null
}

// One loop for all incoming missiles (not a timer each): every missile flies
// unseen until `appear`, is visible until `strike`, then strikes wherever our
// ship is at that moment. Only we know where that is, so we report a hit.
function stepFlights() {
  const t = performance.now()
  let changed = false
  const landed = []
  for (const f of flights) {
    if (!f.shown && t >= f.appear) {
      f.shown = true
      f.wasThere = ship.value === f.slot
      changed = true
    }
    if (t >= f.strike) landed.push(f)
  }
  if (landed.length) {
    flights = flights.filter((f) => t < f.strike)
    changed = true
  }
  if (changed) {
    incoming.value = Object.fromEntries(flights.filter((f) => f.shown).map((f) => [f.key, f.slot]))
  }
  for (const f of landed) strike(f)
  if (!flights.length) clearFlights()
}

async function strike(f) {
  if (!canAct.value || dying) return
  const who = nameOf(f.by)
  if (ship.value === f.slot) {
    dying = true
    try {
      await die(props.db, props.gameId, f.by, who, me.value.name, f.slot)
    } catch (e) {
      error.value = e.message
    }
  } else if (f.wasThere) {
    note.value = `You dodged ${who}'s missile on CH ${f.slot}. Smooth.`
  } else {
    note.value = `${who}'s missile on CH ${f.slot} missed you.`
  }
}

function onMissiles(ms) {
  missiles.value = ms && typeof ms === 'object' ? ms : {}
  if (firstMissiles) {
    // Missiles already in the air when we arrived aren't aimed at us.
    Object.keys(missiles.value).forEach((k) => seen.add(k))
    firstMissiles = false
    return
  }
  if (!canAct.value) return
  const t = performance.now()
  for (const [key, m] of Object.entries(missiles.value)) {
    if (seen.has(key)) continue
    seen.add(key)
    // Only well-formed missiles from someone else in this ether count.
    if (!m || m.by === uid || !isSlot(m.slot) || !game.value?.players?.[m.by]) continue
    if (flights.length >= MAX_TRACKED) continue
    flights.push({ key, by: m.by, slot: m.slot, appear: t + MISSILE_HIDDEN_MS, strike: t + MISSILE_HIDDEN_MS + MISSILE_WARNING_MS, shown: false })
  }
  if (flights.length && !loop) loop = setInterval(stepFlights, 30)
}

// If every other living player is offline, win after ABANDON_MS.
function checkAbandoned() {
  const others = alivePlayers.value.filter((p) => p.uid !== uid)
  const abandoned = canAct.value && firstBlood(game.value) && others.length > 0 && others.every((p) => !p.online)
  if (abandoned && !abandonTimer) {
    abandonAt.value = Date.now() + ABANDON_MS
    abandonTimer = setTimeout(() => {
      abandonTimer = null
      abandonAt.value = null
      claimVictory(props.db, props.gameId).catch((e) => (error.value = e.message))
    }, ABANDON_MS)
  } else if (!abandoned && abandonTimer) {
    clearTimeout(abandonTimer)
    abandonTimer = null
    abandonAt.value = null
  }
}

function onGame(raw) {
  if (leaving) return
  const g = flatten(raw)
  if (!g) {
    // Ethers are never deleted, except by the etherverse administration.
    error.value = NUKED
    game.value = null
    cleanup() // stop listening and stop the "I'm online" writes
    return
  }
  game.value = g
  if (!g.players?.[uid]) {
    // Cleared out as a ghost while offline (or left from another tab): get
    // back in, once; if that fails, say so.
    if (!rejoined) {
      rejoined = true
      enterGame(props.db, props.gameId, props.playerName).catch((e) => (error.value = e.message))
    } else {
      error.value = 'You are no longer in this ether.'
    }
    return
  }
  rejoined = false

  // While the host sits alone in a public ether, it's listed only while the
  // host is connected (closing the tab unlists it). Once others are in, the
  // lobby entry is kept up to date as players come and go.
  const listed = g.host === uid && g.count === 1 && g.status === 'playing' && g.visibility === 'public' && !g.keep
  if (listed && !stopLobby) {
    stopLobby = props.db.whileConnected(`lobby/${props.gameId}`, {
      name: g.name,
      hostName: g.hostName,
      host: g.host,
      createdAt: g.createdAt,
      count: 1,
      status: 'playing'
    })
  } else if (!listed && stopLobby) {
    stopLobby()
    stopLobby = null
  }

  // The last one online in an auto-delete ether deletes it on disconnect
  // (closing the tab, losing the network) too, not only with "Leave ether".
  const last = lastOneOut(g, uid)
  if (last && !stopAutoDelete) {
    stopAutoDelete = props.db.onDisconnectUpdate(etherRemoval(props.gameId))
  } else if (!last && stopAutoDelete) {
    stopAutoDelete()
    stopAutoDelete = null
  }

  if (g.status !== 'playing' || !g.players[uid].alive) clearFlights()
  checkAbandoned()
}

async function cleanup() {
  if (leaving) return
  leaving = true
  clearFlights()
  clearTimeout(abandonTimer)
  clearInterval(clock)
  if (raf) cancelAnimationFrame(raf)
  window.removeEventListener('keydown', onKey)
  unwatchGame?.()
  unwatchMissiles?.()
  stopPresence?.()
  stopLobby?.()
  stopAutoDelete?.()
  if (!game.value?.players?.[uid]) return
  try {
    await leaveGame(props.db, props.gameId)
  } catch {
    /* leaving anyway */
  }
}

async function leave() {
  await cleanup()
  emit('leave')
}

onMounted(async () => {
  window.addEventListener('keydown', onKey)
  clock = setInterval(() => (now.value = Date.now()), 500)
  try {
    await enterGame(props.db, props.gameId, props.playerName)
    ship.value = await ensureShip(props.db, props.gameId)
    stopPresence = props.db.whileConnected(`games/${props.gameId}/players/${uid}/online`, true, false)
    unwatchGame = props.db.watch(`games/${props.gameId}`, onGame)
    unwatchMissiles = props.db.watch(`missiles/${props.gameId}`, onMissiles)
  } catch (e) {
    error.value = e.message
  }
})
onUnmounted(cleanup)
</script>

<style scoped>
.game { text-align: center; padding-top: 1rem; }
.big { font-size: 1.3rem; margin-top: 3rem; }
.again { margin-top: 0.4rem; }
.nuked .big { margin-top: 1rem; font: 700 2rem var(--heading); letter-spacing: 0.06em; text-transform: uppercase; }
.dim { color: var(--dim); }
.boom {
  display: block; width: 9rem; height: 9rem; margin: 2rem auto 0;
  background: radial-gradient(circle closest-side, #fff 0 14%, var(--amber) 34%, var(--red) 68%, var(--red-deep));
  clip-path: polygon(50% 0, 61% 30%, 95% 15%, 72% 45%, 100% 60%, 68% 66%, 78% 100%, 50% 76%, 22% 100%, 32% 66%, 0 60%, 28% 45%, 5% 15%, 39% 30%);
  animation: boom 0.6s ease-out;
}
@keyframes boom { from { transform: scale(0.1) rotate(-40deg); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .boom { animation: none; } }
.roomname {
  margin: 0 0 0.6rem; font: 700 1.1rem var(--heading); letter-spacing: 0.12em;
  text-transform: uppercase; color: var(--dim); overflow-wrap: anywhere;
}
.status {
  background: var(--panel); border: 1px solid var(--line); border-top: 3px solid var(--line);
  border-radius: 10px; padding: 1rem; margin-bottom: 1.2rem; min-height: 6.5rem; box-sizing: border-box;
}
.status h2 { margin: 0 0 0.3rem; font-size: 1.6rem; text-transform: uppercase; }
.status p { margin: 0.3rem 0; }
.status.ready { border-top-color: var(--red); box-shadow: 0 0 24px #eb002933; }
.status.ready h2 { color: var(--red); }
.status.alarm { border-color: var(--amber); box-shadow: 0 0 28px #ffb00055; }
.status h2.alarm { color: var(--amber); }
.status.won { border-top-color: var(--green); }
.status.won h2 { color: var(--green); }
.status.lost { border-top-color: var(--red); }
.status.lost h2 { color: var(--red); }
.status.dead { border-top-color: var(--line); }
.last { color: var(--dim); font-size: 0.9rem; }
.online, .offline { font-size: 0.9rem; }
.online { color: var(--green); }
.offline { color: var(--amber); }
.online::before, .offline::before {
  content: ''; display: inline-block; width: 0.5rem; height: 0.5rem; border-radius: 50%;
  background: currentColor; margin-right: 0.4rem; vertical-align: 0.05rem;
}
.link { display: flex; gap: 0.5rem; max-width: 32rem; margin: 0.5rem auto 0; }
.link input {
  flex: 1; min-width: 0; font: inherit; padding: 0.5rem;
  background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 6px;
}

.band {
  display: flex; justify-content: space-between; padding: 0 0.4rem 0.3rem;
  font: 600 0.75rem var(--heading); letter-spacing: 0.2em; text-transform: uppercase; color: var(--dim);
}
.lane {
  display: grid; grid-template-columns: repeat(16, minmax(0, 1fr)); gap: 3px;
  background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 6px;
}
.cell {
  display: flex; flex-direction: column; border-radius: 6px;
  /* faint radio waves rising from each channel */
  background-image:
    repeating-radial-gradient(circle at 50% 100%, transparent 0 14px, #ffffff05 14px 15px),
    linear-gradient(#0e0e12, #18181f);
}
.cell.here {
  background-image:
    repeating-radial-gradient(circle at 50% 100%, transparent 0 14px, #eb002930 14px 15px),
    linear-gradient(#0e0e12, #3a0d16);
}
.cell.danger {
  background-image:
    repeating-radial-gradient(circle at 50% 0%, transparent 0 10px, #ffb00030 10px 11px),
    linear-gradient(#3a2a0a, #18181f);
}
.sky { position: relative; height: 9rem; overflow: hidden; }
.pad { height: 3rem; padding-bottom: 0.3rem; display: flex; align-items: center; justify-content: center; }
.ship { width: min(85%, 2.1rem); height: auto; filter: drop-shadow(0 0 6px #eb002999); }
.ship .flame { fill: var(--amber); transform-origin: 12px 27px; animation: flicker 0.15s infinite alternate; }
.boom { font-size: clamp(1rem, 3.5vw, 2rem); line-height: 1; animation: boom 0.8s ease-out; }
.ch {
  display: flex; flex-direction: column; padding: 2px 0 4px;
  font: 700 clamp(0.65rem, 2vw, 0.95rem) var(--heading); color: var(--dim);
}
.ch small { font-size: 0.6rem; font-weight: 600; opacity: 0.7; }
.cell.here .ch { color: var(--red); }
@media (max-width: 600px) { .ch small { display: none; } .band span:last-child { display: none; } }

.missile { position: absolute; left: 50%; width: 6px; height: 26px; margin-left: -3px; border-radius: 3px; }
.missile.incoming {
  background: linear-gradient(#fff3c4, var(--amber));
  box-shadow: 0 0 12px var(--amber);
  animation: drop 0.5s linear forwards;
}
.missile.outgoing {
  background: linear-gradient(#ffffff, var(--red));
  box-shadow: 0 0 12px var(--red);
  animation: rise 0.7s ease-in forwards;
}

.mag {
  display: flex; align-items: center; justify-content: center; gap: 6px; margin-top: 1rem;
  font: 700 0.95rem var(--heading); letter-spacing: 0.12em; text-transform: uppercase; color: var(--dim);
}
.maglabel { margin-right: 0.4rem; }
.magcount { margin-left: 0.4rem; min-width: 2.2rem; text-align: left; color: var(--text); }
.round {
  width: 10px; height: 28px; border-radius: 5px 5px 2px 2px;
  border: 1px solid var(--line); background: #0e0e12;
}
.round.full { background: linear-gradient(#ffffff, var(--red) 45%); border-color: var(--red); box-shadow: 0 0 6px #eb002988; }
.round.filling {
  /* fills from the bottom as the next round reloads */
  background: linear-gradient(to top, #eb002999 calc(var(--p) * 100%), #0e0e12 calc(var(--p) * 100%));
}
.mag.empty .magcount, .mag.empty .maglabel { color: var(--amber); }
.controls { display: flex; gap: 0.6rem; justify-content: center; margin-top: 1rem; }
.controls button { padding: 0.9rem 1.2rem; font-size: 1.15rem; min-width: 6rem; white-space: nowrap; }
.controls .move { background: var(--panel); color: var(--text); border: 1px solid var(--line); }
.controls .firebtn {
  min-width: 9rem;
  background: radial-gradient(circle at 50% 30%, #ff3355, var(--red) 55%, var(--red-deep));
  box-shadow: 0 0 20px #eb002988;
}
.controls .firebtn:disabled { box-shadow: none; }
@media (max-width: 420px) { .controls button { padding: 0.9rem 0.6rem; min-width: 0; flex: 1; } }
.legend { color: var(--dim); font-size: 0.9rem; }
kbd {
  border: 1px solid var(--line); border-radius: 4px; padding: 0 0.35rem;
  background: var(--panel); color: var(--text); font-size: 0.85em;
}
.bottom { margin-top: 1.5rem; }
@keyframes drop { from { top: -26px; } to { top: calc(100% - 26px); } }
@keyframes rise { from { top: calc(100% - 26px); opacity: 1; } to { top: -26px; opacity: 0; } }
@keyframes boom { 0% { transform: scale(0.3); } 60% { transform: scale(1.8); } 100% { transform: scale(1); } }
@keyframes flicker { from { transform: scaleY(0.7); } to { transform: scaleY(1.15); } }

.nodes {
  margin: 0 0 0.8rem; font: 700 1rem var(--heading); letter-spacing: 0.1em;
  text-transform: uppercase; color: var(--dim);
}
.nodes strong { color: var(--text); }
.section-title {
  margin: 1.6rem 0 0.5rem; font: 700 0.95rem var(--heading); letter-spacing: 0.12em;
  text-transform: uppercase; color: var(--dim);
}
.chips { display: flex; flex-wrap: wrap; gap: 0.4rem; justify-content: center; max-height: 12rem; overflow-y: auto; }
.chip {
  display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.2rem 0.6rem;
  border: 1px solid var(--line); border-radius: 999px; background: var(--panel);
  font: 600 0.95rem var(--heading); letter-spacing: 0.03em; overflow-wrap: anywhere;
}
.chip::before { content: ''; width: 0.45rem; height: 0.45rem; border-radius: 50%; background: var(--green); flex: none; }
.chip.offline { opacity: 0.55; }
.chip.offline::before { background: var(--amber); }
.chip.dead { text-decoration: line-through; color: var(--dim); }
.chip.dead::before { background: var(--line); }
.chip.me { border-color: var(--red); color: var(--red); }
.chip.winner { border-color: var(--green); color: var(--green); }
.feed { list-style: none; padding: 0; margin: 0 auto; max-width: 32rem; color: var(--dim); font-size: 0.9rem; }
.feed li { padding: 0.15rem 0; }
.feed strong { color: var(--text); }
.invite { display: flex; gap: 0.5rem; max-width: 32rem; margin: 0.5rem auto 0; }
.invite input {
  flex: 1; min-width: 0; font: inherit; font-size: 0.9rem; padding: 0.45rem;
  background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 6px;
}
</style>
