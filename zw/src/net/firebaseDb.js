// The database backend on Firebase (Realtime Database + anonymous auth).
// game.js only uses the small interface returned here; localDb.js has the same.
import { initializeApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import {
  getDatabase, ref, get, set, update, runTransaction, onValue, push, onDisconnect,
  serverTimestamp, increment, connectDatabaseEmulator
} from 'firebase/database'

// `emulator` is only for tests (zw/test/): { host, port, uid } connects to the
// local Firebase emulator as user `uid`, without signing in.
export async function connectFirebase(config, emulator = null) {
  const app = initializeApp(config, emulator ? `emulated-${emulator.uid}` : undefined)
  const db = getDatabase(app)
  let uid
  if (emulator) {
    connectDatabaseEmulator(db, emulator.host, emulator.port, { mockUserToken: { sub: emulator.uid } })
    uid = emulator.uid
  } else {
    // Anonymous auth: no login screen, but every browser gets a stable uid,
    // which the rules use to keep each player's ship position private.
    uid = (await signInAnonymously(getAuth(app))).user.uid
  }
  const r = (path) => ref(db, path)

  return {
    mode: emulator ? 'emulator' : 'firebase',
    uid,
    // Placeholder for "the server's clock", filled in by the database.
    TIMESTAMP: serverTimestamp(),
    // Placeholder for "the old value plus one", computed by the database.
    INCREMENT: increment(1),
    close: () => import('firebase/app').then(({ deleteApp }) => deleteApp(app)),
    async get(path) {
      return (await get(r(path))).val()
    },
    // Multi-path update: { 'games/x/status': 'over', 'lobby/x': null }.
    update(updates) {
      return update(ref(db), updates)
    },
    // fn gets the current value and returns the new one, or undefined to abort.
    async transaction(path, fn) {
      const res = await runTransaction(r(path), fn)
      return { committed: res.committed, value: res.snapshot.val() }
    },
    watch(path, cb) {
      return onValue(r(path), (snap) => cb(snap.val()))
    },
    newKey(path) {
      return push(r(path)).key
    },
    // Applies `updates` ({ path: value or null }) when this page disconnects,
    // re-armed on every reconnect. Each path is registered (and checked by
    // the rules) on its own, in order: Firebase checks a disconnect update
    // path by path, not as one write. The rules check it again when it runs,
    // so it's safe to leave armed. Stopping only stops re-arming; cancelling
    // would also cancel other disconnect handlers under the same paths.
    onDisconnectUpdate(updates) {
      return onValue(ref(db, '.info/connected'), async (snap) => {
        if (!snap.val()) return
        for (const [path, value] of Object.entries(updates)) {
          const od = onDisconnect(r(path))
          await (value === null ? od.remove() : od.set(value)).catch(() => {})
        }
      })
    },
    // Keeps `value` at `path` while this page is connected, and puts
    // `offValue` there (null = delete) when it disconnects. Survives network
    // blips: it re-arms on every reconnect. Returns a stop function.
    whileConnected(path, value, offValue = null) {
      const target = r(path)
      const stop = onValue(ref(db, '.info/connected'), async (snap) => {
        if (!snap.val()) return
        const od = onDisconnect(target)
        await (offValue === null ? od.remove() : od.set(offValue))
        await set(target, value)
      })
      return () => {
        stop()
        onDisconnect(target).cancel()
      }
    }
  }
}
