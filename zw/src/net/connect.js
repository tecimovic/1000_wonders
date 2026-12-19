import config from '../firebaseConfig.js'
import { connectLocal } from './localDb.js'

export const firebaseConfigured = Boolean(config.apiKey && config.databaseURL)

// Firebase if configured, otherwise the local fake (two tabs). In dev,
// opening the page with ?localdb forces the fake for this tab's session, so
// you can test without touching the real database.
export async function connect() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('localdb')) {
    sessionStorage.setItem('zw-force-local', '1')
  }
  const forceLocal = import.meta.env.DEV && sessionStorage.getItem('zw-force-local')
  if (!firebaseConfigured || forceLocal) return connectLocal()
  const { connectFirebase } = await import('./firebaseDb.js')
  return connectFirebase(config)
}
