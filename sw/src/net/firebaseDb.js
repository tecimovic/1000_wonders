// The database backend on Firebase (Realtime Database + anonymous auth).
// game.js only uses the small interface returned here; localDb.js has the same.
import { initializeApp } from 'firebase/app'
import { getAuth, signInAnonymously } from 'firebase/auth'
import {
  getDatabase, ref, get, set, update, runTransaction, onValue, push, onDisconnect
} from 'firebase/database'

export async function connectFirebase(config) {
  const app = initializeApp(config)
  // Anonymous auth: no login screen, but every browser gets a stable uid,
  // which the rules use to keep each player's ship position private.
  const { user } = await signInAnonymously(getAuth(app))
  const db = getDatabase(app)
  const r = (path) => ref(db, path)

  return {
    mode: 'firebase',
    uid: user.uid,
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
