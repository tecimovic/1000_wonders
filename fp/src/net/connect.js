import config from '../firebaseConfig.js'
import { connectLocal } from './localDb.js'

export const firebaseConfigured = Boolean(config.apiKey && config.databaseURL)

// Firebase if configured, otherwise the local fake (tabs of one browser).
// In dev, ?localdb forces the fake for this tab's session.
export async function connect() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('localdb')) {
    sessionStorage.setItem('fp-force-local', '1')
  }
  const forceLocal = import.meta.env.DEV && sessionStorage.getItem('fp-force-local')
  if (!firebaseConfigured || forceLocal) return connectLocal()
  const { connectFirebase } = await import('./firebaseDb.js')
  return connectFirebase(config)
}
