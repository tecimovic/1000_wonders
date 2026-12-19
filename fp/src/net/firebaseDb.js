// The database backend on Firebase (Realtime Database + anonymous auth), in
// the fire pit's OWN Firebase project (not Zigbee Wars'). pit.js only uses the
// small interface returned here; localDb.js has the same.
import { initializeApp, deleteApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import {
  getDatabase, ref, get, set, update, onValue, onDisconnect, push, serverTimestamp, increment, connectDatabaseEmulator
} from 'firebase/database'

// `emulator` is only for tests (fp/test/): { host, port, uid } connects to the
// local Firebase emulator as user `uid`, without signing in.
export async function connectFirebase(config, emulator = null) {
  const app = initializeApp(config, emulator ? `emulated-${emulator.uid}` : 'fire-pit')
  const db = getDatabase(app)
  let uid
  if (emulator) {
    connectDatabaseEmulator(db, emulator.host, emulator.port, { mockUserToken: { sub: emulator.uid } })
    uid = emulator.uid
  } else {
    // Anonymous auth: no login, but every browser gets a stable uid, which
    // the rules use so that each man can only move himself.
    uid = (await signInAnonymously(getAuth(app))).user.uid
  }
  const r = (path) => ref(db, path)
  let offset = 0
  onValue(r('.info/serverTimeOffset'), (s) => (offset = s.val() || 0))

  return {
    mode: emulator ? 'emulator' : 'firebase',
    uid,
    // Placeholder for "the server's clock", filled in by the database.
    TIMESTAMP: serverTimestamp(),
    INCREMENT: increment(1),
    // The server's clock, as well as we know it.
    serverNow: () => Date.now() + offset,
    close: () => deleteApp(app),
    async get(path) {
      return (await get(r(path))).val()
    },
    // Multi-path update: { 'men/x/x': 1.5, 'men/y': null }.
    update(updates) {
      return update(ref(db), updates)
    },
    watch(path, cb) {
      return onValue(r(path), (snap) => cb(snap.val()))
    },
    // A push-style key (time-ordered, unique), made on the client.
    newKey(path) {
      return push(r(path)).key
    },
    // Keeps getValue() at `path` while this page is connected and removes it
    // when the connection drops. Re-arms (and rewrites the CURRENT value)
    // after every reconnect, so a network blip doesn't make you vanish.
    // Returns an async stop(), which also removes the value.
    presence(path, getValue) {
      const target = r(path)
      const stop = onValue(r('.info/connected'), async (snap) => {
        if (!snap.val()) return
        try {
          await onDisconnect(target).remove()
          await set(target, getValue())
        } catch (e) {
          console.warn('fire pit: presence failed', e)
        }
      })
      return async () => {
        stop()
        await onDisconnect(target).cancel().catch(() => {})
        await set(target, null).catch(() => {})
      }
    }
  }
}
