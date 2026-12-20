// The landing page. The list of apps lives in /apps.json:
//   [{ "icon": "/x.png", "title": "...", "subtitle": "...", "uri": "/app/" }, ...]
// Each card shows, in its bottom-right corner, how many times it was
// clicked (site/src/clicks.js), once the site's Firebase project is set up.
import config from './firebaseConfig.js'
import { CLICK_WAIT_MS } from './config.js'

// The app name in a uri: '/fp/' → 'fp' (as the counters and rules name it).
const appName = (uri) => uri.split('/')[1]

const status = document.getElementById('status')
start()

async function start() {
  let apps
  try {
    const res = await fetch('/apps.json', { cache: 'no-cache' })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    apps = await res.json()
  } catch (e) {
    status.textContent = 'Could not load the list of apps (' + e.message + ').'
    return
  }
  // If the server handed us this page for /<app> or /<app>/anything (no
  // trailing slash, or a 404 fallback), forward to that app.
  const first = location.pathname.split('/')[1]
  const match = first && apps.find((a) => appName(a.uri) === first)
  if (match) location.replace(match.uri + location.search + location.hash)
  else render(apps)
}

function render(apps) {
  const list = document.getElementById('apps')
  const counts = {}
  for (const app of apps) {
    const a = document.createElement('a')
    a.href = app.uri

    const icon = document.createElement('div')
    icon.className = 'icon'
    if (app.icon) {
      const img = document.createElement('img')
      img.src = app.icon
      img.alt = ''
      icon.appendChild(img)
    }

    const text = document.createElement('div')
    text.className = 'text'
    const title = document.createElement('strong')
    title.textContent = app.title
    const subtitle = document.createElement('span')
    subtitle.textContent = app.subtitle || ''
    text.append(title, subtitle)

    const uri = document.createElement('code')
    uri.textContent = app.uri.replace(/\/$/, '')

    const count = document.createElement('small')
    count.className = 'clicks'
    counts[appName(app.uri)] = count

    a.append(icon, text, uri, count)
    a.addEventListener('click', (e) => onClick(e, a, appName(app.uri)))
    const li = document.createElement('li')
    li.appendChild(a)
    list.appendChild(li)
  }
  status.remove()
  startCounters(counts)
}

// The counters: nothing at all until the site's Firebase project exists.
let clicks = null
async function startCounters(counts) {
  // In dev, ?emulator uses the rules tests' emulator (npx firebase-tools@16.0.0
  // emulators:start --config site/firebase.json --project demo-site --only database).
  const emulator = import.meta.env.DEV && new URLSearchParams(location.search).has('emulator')
  if (!emulator && (!config.apiKey || !config.databaseURL)) return
  try {
    const { connectClicks } = await import('./clicks.js')
    clicks = emulator
      ? connectClicks(
          { apiKey: 'demo', projectId: 'demo-site', databaseURL: 'http://127.0.0.1:9002?ns=demo-site-default-rtdb' },
          { host: '127.0.0.1', port: 9002, uid: 'dev-' + Math.random().toString(36).slice(2) })
      : connectClicks(config)
    clicks.ready.catch((e) => console.warn('click counters: sign-in failed', e))
    clicks.watch((all) => {
      for (const [name, el] of Object.entries(counts)) {
        const n = Number.isInteger(all[name]) ? all[name] : 0
        el.textContent = n.toLocaleString('en-US')
        el.title = `Entered ${n.toLocaleString('en-US')} time${n === 1 ? '' : 's'}`
      }
    })
  } catch (e) {
    console.warn('click counters unavailable', e)
  }
}

// A click counts, then goes on to the app. A plain click waits (at most
// CLICK_WAIT_MS) for the count to reach the server, since leaving the page
// would cancel it; a click that opens a new tab doesn't need to.
function onClick(e, a, name) {
  if (!clicks) return
  const count = clicks.click(name).catch(() => {}) // cooldown or offline: not counted
  const newTab = e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey
  if (newTab) return
  e.preventDefault()
  const go = () => (location.href = a.href)
  Promise.race([count, new Promise((r) => setTimeout(r, CLICK_WAIT_MS))]).then(go, go)
}
