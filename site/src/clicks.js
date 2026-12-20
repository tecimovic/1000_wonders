// The landing page's click counters on Firebase (Realtime Database +
// anonymous auth). Data layout:
//   clicks/<app>   how many times the app's card was clicked (<app> = its
//                  folder, from the uri in public/apps.json)
//   last/<uid>     the server time of that browser's last counted click
//                  (the rules make it the cooldown)
// Each click is one write: clicks/<app> + 1 (a server-side increment, so
// simultaneous clicks all count) together with last/<uid> = now.
import { initializeApp, deleteApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import { getDatabase, ref, update, onValue, serverTimestamp, increment, connectDatabaseEmulator } from 'firebase/database'

// `emulator` is only for tests (site/test/): { host, port, uid } connects to
// the local emulator as user `uid`, without signing in.
export function connectClicks(config, emulator = null) {
  const app = initializeApp(config, emulator ? `emulated-${emulator.uid}` : 'site-clicks')
  const db = getDatabase(app)
  let ready
  if (emulator) {
    connectDatabaseEmulator(db, emulator.host, emulator.port, { mockUserToken: { sub: emulator.uid } })
    ready = Promise.resolve(emulator.uid)
  } else {
    ready = signInAnonymously(getAuth(app)).then((c) => c.user.uid)
  }
  return {
    ready,
    // Counts one click on `name`. Resolves when the server has it.
    async click(name) {
      const uid = await ready
      return update(ref(db), { [`clicks/${name}`]: increment(1), [`last/${uid}`]: serverTimestamp() })
    },
    // cb({ <app>: n, ... }) now and on every change; returns stop().
    watch(cb) {
      return onValue(ref(db, 'clicks'), (s) => cb(s.val() || {}), () => {})
    },
    // Raw multi-path update, for the tests' attacks.
    async update(updates) {
      await ready
      return update(ref(db), updates)
    },
    TIMESTAMP: serverTimestamp(),
    INCREMENT: increment(1),
    close: () => deleteApp(app)
  }
}
