import config from '../firebaseConfig.js'
import { connectLocal } from './localDb.js'

export const firebaseConfigured = Boolean(config.apiKey && config.databaseURL)

// Firebase if configured, otherwise the localStorage fake (two tabs).
export async function connect() {
  if (!firebaseConfigured) return connectLocal()
  const { connectFirebase } = await import('./firebaseDb.js')
  return connectFirebase(config)
}
