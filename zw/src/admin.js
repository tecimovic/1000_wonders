// Etherverse administration: log in with the admin password, list every ether, nuke
// one, or wipe the whole etherverse.
//
// How the password works. The database can't run code, so it can't decrypt
// or hash anything: it can only compare values. So the password is stretched
// in the browser into a "proof" (PBKDF2-SHA256, many iterations, with a salt),
// and the database keeps the expected proof where nobody can read it:
//
//   zigbeeWarsAdmin/public    { salt, iterations }   readable by everyone
//   zigbeeWarsAdmin/key       the expected proof     readable by NOBODY (the
//                             rules may compare against it, clients can't read it)
//   zigbeeWarsAdmin/sessions/<uid>  { proof, at }    you're an admin for 6 hours
//                             after `at` (server time); the rules only accept
//                             it if proof === key
//
// The password itself is stored nowhere. zigbeeWarsAdmin is set up once by
// zw/scripts/admin-setup.mjs (see AGENTS.md). Admins may delete ethers and,
// in a wipe, everything except zigbeeWarsAdmin.

import { etherRemoval } from './game.js'

import { ADMIN_MS } from './config.js'
export const NUKED = 'Etherverse god nuked your ether!'
const COOKIE = 'zwAdmin'

const bytesToB64 = (bytes) => btoa(String.fromCharCode(...bytes))

// The password → its proof. Same in the browser and in Node (scripts, tests).
export async function proofFor(password, salt, iterations) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits'
  ])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations },
    base,
    256
  )
  return bytesToB64(new Uint8Array(bits))
}

// What admin-setup.mjs puts into the database.
export async function adminRecord(password, iterations = 600000) {
  const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)))
  return { public: { salt, iterations }, key: await proofFor(password, salt, iterations) }
}

// The cookie only remembers *when* this browser's login expires (so the page
// knows whether to ask for the password). What actually counts is the
// session in the database, which the rules expire after 6 hours too.
function cookieUntil() {
  const m = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=(\\d+)`))
  return m ? Number(m[1]) : 0
}
function setCookie(until, path) {
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  const age = Math.max(0, Math.round((until - Date.now()) / 1000))
  document.cookie = `${COOKIE}=${until}; Path=${path}; Max-Age=${age}; SameSite=Strict${secure}`
}

// Is this browser logged in as admin right now?
export async function isAdmin(db) {
  if (cookieUntil() <= Date.now()) return false
  const s = await db.get(`zigbeeWarsAdmin/sessions/${db.uid}`).catch(() => null)
  return Boolean(s?.at && s.at + ADMIN_MS > Date.now())
}

export async function adminLogin(db, password, path) {
  const pub = await db.get('zigbeeWarsAdmin/public')
  if (!pub?.salt) throw new Error('The etherverse has no god yet: zigbeeWarsAdmin is not set up in the database.')
  const proof = await proofFor(password, pub.salt, pub.iterations)
  if (db.mode === 'local' && proof !== (await db.get('zigbeeWarsAdmin/key'))) {
    // The local fake has no rules: check here what the rules check.
    throw new Error('Wrong password.')
  }
  try {
    await db.update({ [`zigbeeWarsAdmin/sessions/${db.uid}`]: { proof, at: db.TIMESTAMP } })
  } catch {
    throw new Error('Wrong password.')
  }
  setCookie(Date.now() + ADMIN_MS, path)
}

export async function adminLogout(db, path) {
  setCookie(0, path)
  await db.update({ [`zigbeeWarsAdmin/sessions/${db.uid}`]: null }).catch(() => {})
}

export function nukeEther(db, id) {
  return db.update(etherRemoval(id))
}

// Names (or renames) an ether, any name the admin likes; the lobby entry,
// if it has one, follows.
export async function renameEther(db, id, name) {
  const updates = { [`games/${id}/meta/name`]: name }
  if (await db.get(`lobby/${id}`)) updates[`lobby/${id}/name`] = name
  return db.update(updates)
}

// Sets the etherverse statistics back to zero.
export function resetStats(db) {
  return db.update(Object.fromEntries(STATS.map((s) => [`zigbeeWarsAdmin/stats/${s.key}`, { n: 0 }])))
}

// The statistics, in display order.
export const STATS = [
  { key: 'ethers', label: 'ethers created' },
  { key: 'kills', label: 'nodes blown up' },
  { key: 'missiles', label: 'missiles fired' }
]

// Deletes everything but zigbeeWarsAdmin (so the statistics survive).
export function wipeEtherverse(db) {
  return db.update({ games: null, missiles: null, mag: null, lobby: null, ships: null, online: null })
}
