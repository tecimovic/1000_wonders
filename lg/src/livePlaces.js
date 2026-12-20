// The map's places, live: from the lg-world database when it's configured
// (no sign-in needed: places are public), else from lg/places.json. If the
// database can't be read, falls back to lg/places.json too.
import { ref } from 'vue'
import config from './firebaseConfig.js'
import { toLists } from './places.js'

export function livePlaces() {
  const places = ref({ overworld: [], nether: [], end: [] })
  const source = ref('loading') // loading | live | built-in
  const fallback = async () => {
    places.value = (await import('../places.json')).default
    source.value = 'built-in'
  }
  // In dev, ?emulator reads the rules tests' emulator instead (npx -y
  // firebase-tools@16.0.0 emulators:start --config lg/firebase.json
  // --project demo-lg --only database).
  const emulator = import.meta.env.DEV && new URLSearchParams(location.search).has('emulator')
  if (!emulator && (!config.apiKey || !config.databaseURL)) {
    fallback()
    return { places, source }
  }
  ;(async () => {
    try {
      const { initializeApp } = await import('firebase/app')
      const { getDatabase, ref: dbRef, onValue } = await import('firebase/database')
      const db = getDatabase(initializeApp(emulator
        ? { apiKey: 'demo', projectId: 'demo-lg', databaseURL: 'http://127.0.0.1:9003?ns=demo-lg-default-rtdb' }
        : config, 'lg-world'))
      onValue(dbRef(db, 'places'), (snap) => {
        places.value = toLists(snap.val())
        source.value = 'live'
      }, (e) => {
        console.warn('lg: reading the places failed, showing lg/places.json', e)
        fallback()
      })
    } catch (e) {
      console.warn('lg: no database, showing lg/places.json', e)
      fallback()
    }
  })()
  return { places, source }
}
