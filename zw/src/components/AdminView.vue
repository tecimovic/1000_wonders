<template>
  <main class="admin">
    <h1><span class="zb">Etherverse</span> administration</h1>

    <p v-if="state === 'checking'">Consulting the gods…</p>

    <form v-else-if="state === 'login'" class="login" @submit.prevent="login">
      <p>Only the etherverse god may pass. Prove it.</p>
      <input
        v-model="password"
        type="password"
        autocomplete="current-password"
        placeholder="Password"
        aria-label="Administration password"
        autofocus
      />
      <button :disabled="busy || !password">{{ busy ? 'Checking…' : 'Enter' }}</button>
      <p v-if="message" class="error">{{ message }}</p>
      <button type="button" class="ghost" @click="emit('close')">Back to menu</button>
    </form>

    <template v-else>
      <div class="bar">
        <span class="count">{{ ethers.length }} {{ ethers.length === 1 ? 'ether' : 'ethers' }} in the etherverse</span>
        <button class="ghost" @click="emit('close')">Back to menu</button>
        <button class="ghost" @click="logout">Log out</button>
      </div>
      <p v-if="message" class="error">{{ message }}</p>

      <p v-if="!ethers.length" class="empty">The etherverse is empty. Peaceful. Suspiciously so.</p>
      <table v-else>
        <thead>
          <tr><th>Ether</th><th>Kind</th><th>Nodes</th><th>Status</th><th>Opened</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="e in ethers" :key="e.id">
            <td class="name">
              <strong>{{ e.name }}</strong>
              <small>{{ e.id }}<template v-if="e.hostName"> · by {{ e.hostName }}</template></small>
            </td>
            <td>{{ e.visibility }}<small class="life">{{ e.keep ? 'forever' : 'auto-delete' }}</small></td>
            <td>{{ e.count }}<template v-if="e.count"> ({{ e.alive }} alive)</template></td>
            <td>{{ e.status }}</td>
            <td>{{ e.createdAt ? ago(e.createdAt) : '?' }}</td>
            <td class="acts">
              <button class="small ghost" :disabled="busy || !e.canRename" @click="rename(e)">Rename</button>
              <button class="small" :disabled="busy" @click="nuke(e)">Delete</button>
            </td>
          </tr>
        </tbody>
      </table>

      <section class="counters">
        <h2>Etherverse statistics</h2>
        <p>
          <span v-for="s in STATS" :key="s.key"><strong>{{ (stats?.[s.key]?.n ?? 0).toLocaleString('en-US') }}</strong> {{ s.label }}</span>
        </p>
        <button class="ghost" :disabled="busy" @click="reset">Reset the counters</button>
        <p class="note">They keep counting through a wipe; only this button sets them back to zero.</p>
      </section>

      <div class="doom">
        <button class="wipe" :disabled="busy" @click="wipe">Wipe the etherverse!</button>
        <p>Deletes every ether, every lobby entry, every missile in flight, and who's online.
          Players still in an ether are told that the etherverse god nuked it.</p>
      </div>
    </template>
  </main>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { isAdmin, adminLogin, adminLogout, nukeEther, renameEther, wipeEtherverse, resetStats, STATS } from '../admin.js'
import { flatten, playerList, NAME_MAX } from '../game.js'

const props = defineProps({ db: { type: Object, required: true }, base: { type: String, required: true } })
const emit = defineEmits(['close'])

const state = ref('checking') // checking | login | admin
const password = ref('')
const message = ref('')
const busy = ref(false)
const games = ref({})
const stats = ref(null)
let unwatchStats = null
const now = ref(Date.now())
let unwatch = null
let clock = null

const ethers = computed(() =>
  Object.entries(games.value || {})
    .map(([id, raw]) => {
      const g = flatten(raw)
      if (!g) return { id, name: '(broken leftovers)', visibility: '?', count: 0, alive: 0, status: '?', canRename: false }
      const players = playerList(g)
      return {
        id,
        name: g.name || (g.visibility === 'private' ? 'Private ether' : 'Unnamed ether'),
        hostName: g.hostName,
        visibility: g.visibility,
        canRename: true,
        keep: Boolean(g.keep),
        createdAt: g.createdAt,
        count: players.length,
        alive: players.filter((p) => p.alive).length,
        status: players.length ? g.status : g.keep ? 'empty' : 'empty (leftovers)'
      }
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
)

function ago(t) {
  const s = Math.max(0, Math.round((now.value - t) / 1000))
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} days ago`
}

function enter() {
  state.value = 'admin'
  password.value = ''
  message.value = ''
  unwatch = props.db.watch('games', (v) => (games.value = v || {}))
}

function reset() {
  if (!confirm('Reset all the statistics to zero?')) return
  act(() => resetStats(props.db))
}

async function login() {
  busy.value = true
  message.value = ''
  try {
    await adminLogin(props.db, password.value, props.base)
    enter()
  } catch (e) {
    message.value = e.message
  } finally {
    busy.value = false
  }
}

async function logout() {
  unwatch?.()
  unwatch = null
  await adminLogout(props.db, props.base)
  state.value = 'login'
}

// Runs an admin action; if it's refused, the 6 hours are probably up.
async function act(fn) {
  busy.value = true
  message.value = ''
  try {
    await fn()
  } catch (e) {
    if (!(await isAdmin(props.db))) {
      unwatch?.()
      unwatch = null
      state.value = 'login'
      message.value = 'Your 6 hours of godhood are up. Password, please.'
    } else {
      message.value = e.message
    }
  } finally {
    busy.value = false
  }
}

function nuke(e) {
  const who = e.count ? ` ${e.count} ${e.count === 1 ? 'node is' : 'nodes are'} still in it.` : ''
  if (!confirm(`Delete "${e.name}"?${who}`)) return
  act(() => nukeEther(props.db, e.id))
}

// Only the etherverse administration names ethers (players get "Ether N").
function rename(e) {
  const name = prompt(`New name for "${e.name}" (up to ${NAME_MAX} characters):`, e.name)?.trim().slice(0, NAME_MAX)
  if (!name || name === e.name) return
  act(() => renameEther(props.db, e.id, name))
}

function wipe() {
  if (!confirm('Wipe the whole etherverse? Every ether goes, and there is no undo.')) return
  act(() => wipeEtherverse(props.db))
}

onMounted(async () => {
  clock = setInterval(() => (now.value = Date.now()), 15000)
  unwatchStats = props.db.watch('zigbeeWarsAdmin/stats', (v) => (stats.value = v))
  if (await isAdmin(props.db)) enter()
  else state.value = 'login'
})
onUnmounted(() => {
  unwatch?.()
  unwatchStats?.()
  clearInterval(clock)
})
</script>

<style scoped>
.admin { text-align: center; padding-top: 1rem; }
.admin h1 { font-size: clamp(2rem, 7vw, 3rem); }
.login { display: flex; flex-direction: column; align-items: center; gap: 0.7rem; margin-top: 1.5rem; }
.login input {
  font: inherit; font-size: 1.1rem; padding: 0.6rem 0.8rem; width: 16rem; max-width: 100%;
  background: var(--panel); color: var(--text); border: 1px solid var(--line); border-radius: 6px;
}
.login input:focus { outline: none; border-color: var(--red); }
.bar { display: flex; gap: 0.6rem; align-items: center; justify-content: flex-end; flex-wrap: wrap; margin: 1.2rem 0 0.8rem; }
.count { margin-right: auto; color: var(--dim); font: 700 1rem var(--heading); letter-spacing: 0.1em; text-transform: uppercase; }
table { width: 100%; border-collapse: collapse; text-align: left; background: var(--panel); border-radius: 8px; overflow: hidden; }
th, td { padding: 0.5rem 0.7rem; border-bottom: 1px solid var(--line); vertical-align: middle; }
th { font: 700 0.85rem var(--heading); letter-spacing: 0.12em; text-transform: uppercase; color: var(--dim); }
td.name { display: flex; flex-direction: column; overflow-wrap: anywhere; }
td.name small { color: var(--dim); }
.life { display: block; color: var(--dim); }
td.acts { white-space: nowrap; }
td.acts button + button { margin-left: 0.4rem; }
button.small { padding: 0.35rem 0.7rem; font-size: 0.85rem; }
.empty { color: var(--dim); font-style: italic; margin: 2rem 0; }
.counters { margin: 2.5rem auto 0; max-width: 40rem; }
.counters h2 { font-size: 1.1rem; color: var(--dim); text-transform: uppercase; letter-spacing: 0.1em; }
.counters p span { margin: 0 0.8rem; white-space: nowrap; }
.counters strong { font: 700 1.4rem var(--heading); }
.note { color: var(--dim); font-size: 0.85rem; }
.doom { margin: 3rem auto 0; max-width: 32rem; }
.doom p { color: var(--dim); font-size: 0.9rem; }
.wipe {
  font-size: 1.5rem; padding: 1rem 2rem; border-radius: 10px;
  background: radial-gradient(circle at 50% 30%, #ff3355, var(--red) 55%, var(--red-deep));
  box-shadow: 0 0 0 4px #eb002944, 0 0 36px #eb002988;
}
</style>
