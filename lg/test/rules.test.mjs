// Tests lg/database.rules.json and the places.json sync (lg/scripts/sync.mjs)
// against the Firebase Realtime Database emulator, writing places the way
// the Map Marker mod does (lg/mod/: one PATCH with the place and the
// cooldown stamp). Run: npm run test:lg-rules (starts the emulator, runs
// this, stops it; needs Java).
import { readFileSync } from 'node:fs'
import { initializeApp, deleteApp } from 'firebase/app'
import { getDatabase, ref, update, get, serverTimestamp, connectDatabaseEmulator } from 'firebase/database'
import { uploadUpdates, toFile, formatFile, fromFile, toLists, DIMENSIONS, POST_COOLDOWN_MS, NAME_MAX, FEATURES_MAX, FEATURE_MAX } from '../src/places.js'

const NS = 'demo-lg-default-rtdb'
const URL_ = `http://127.0.0.1:9003`
const config = { apiKey: 'demo', projectId: 'demo-lg', databaseURL: `${URL_}?ns=${NS}` }
const owner = async (path, method = 'GET', body) =>
  (await fetch(`${URL_}/${path}.json?ns=${NS}`, {
    method, headers: { Authorization: 'Bearer owner' }, body: body && JSON.stringify(body)
  })).json()
const anon = async (path) => (await fetch(`${URL_}/${path}.json?ns=${NS}`)).status

const apps = []
function as(uid) {
  const app = initializeApp(config, `u-${uid}`)
  apps.push(app)
  const db = getDatabase(app)
  connectDatabaseEmulator(db, '127.0.0.1', 9003, { mockUserToken: { sub: uid } })
  return { uid, write: (updates) => update(ref(db), updates), read: async (p) => (await get(ref(db, p))).val() }
}

let passed = 0
let failed = 0
function check(ok, what) {
  ok ? passed++ : failed++
  console.log(`${ok ? '  ok ' : 'FAIL '} ${what}`)
}
async function allowed(what, fn) {
  try {
    await fn()
    check(true, what)
  } catch (e) {
    check(false, `${what}  (refused: ${e.message.split('\n')[0]})`)
  }
}
async function denied(what, fn) {
  try {
    await fn()
    check(false, `${what}  (was ALLOWED)`)
  } catch (e) {
    check(/permission/i.test(e.message), `${what}${/permission/i.test(e.message) ? '' : `  (other error: ${e.message})`}`)
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// What lg/scripts/sync.mjs does, with the emulator's REST API in place of
// firebase-tools (whose database commands don't work against the emulator).
const dbPlaces = async () => (await owner('places')) ?? {}
async function upload(file) {
  const r = uploadUpdates(file, await dbPlaces())
  await owner('', 'PATCH', r.updates)
  return r
}
const download = async (old) => toFile(await dbPlaces(), old)
const countDb = (data) => DIMENSIONS.reduce((n, d) => n + Object.keys(data?.[d] ?? {}).length, 0)

const placesJson = JSON.parse(readFileSync(new URL('../places.json', import.meta.url), 'utf8'))
const total = DIMENSIONS.reduce((n, d) => n + placesJson[d].length, 0)

console.log('Upload into the empty database (the first deploy)')
const first = await upload(placesJson)
check(first.written === total && first.removed.length === 0 && first.kept.length === 0, `${total} places written`)
const all = await dbPlaces()
check(countDb(all) === total, `the database has them all (${countDb(all)})`)
const lists = toLists(all)
for (const dim of DIMENSIONS) {
  const want = placesJson[dim].map((p) => JSON.stringify([p.name, p.x, p.y, p.z, p.type, p.features])).sort()
  const got = lists[dim].map((p) => JSON.stringify([p.name, p.x, p.y, p.z, p.type, p.features])).sort()
  check(JSON.stringify(want) === JSON.stringify(got), `${dim}: the map reads back exactly places.json (${got.length} places)`)
}
check(Object.keys(await owner('meta/types')).length === first.types.length, `meta/types has the ${first.types.length} types`)
check(JSON.stringify(await download(placesJson)) === JSON.stringify(placesJson), 'downloading right away gives back places.json exactly')
check(JSON.stringify(JSON.parse(formatFile(placesJson))) === JSON.stringify(placesJson), 'the file format reads back the same')

console.log('Reading')
check((await anon('places')) === 200, 'anyone may read the places, signed in or not')
check((await anon('meta/types')) === 200, 'anyone may read the types')
check((await anon('allow')) !== 200, 'nobody may list the allow-list')
check((await anon('last')) !== 200, 'nobody may read the cooldown stamps')

await owner('allow/steve', 'PUT', { name: 'Steve', at: 1 })
const steve = as('steve')
const alex = as('alex') // not on the allow-list
check((await steve.read('allow/steve'))?.name === 'Steve', 'Steve may see that he is on the allow-list')
await denied('Alex may not see Steve\'s entry', () => alex.read('allow/steve'))

let n = 0
const place = (who, extra = {}) => ({
  name: 'Gary\'s Questionable Tower', x: 120, y: 70, z: -340, type: 'house', features: ['portal', 'farm'],
  by: who.uid, who: 'Steve', at: serverTimestamp(), ...extra
})
const post = (who, p = place(who), dim = 'overworld', id = `-post${++n}`) =>
  who.write({ [`places/${dim}/${id}`]: p, [`last/${who.uid}`]: serverTimestamp() })

console.log('Posting')
await allowed('Steve posts a place', () => post(steve))
check((await owner('places/overworld/-post1'))?.features?.length === 2, 'it is there, features and all')
await denied('Steve posts again within the cooldown', () => post(steve))
await sleep(POST_COOLDOWN_MS + 300)
await allowed('...and after it, in the nether, without features', () => {
  const p = place(steve)
  delete p.features
  return post(steve, p, 'nether')
})
const wait = () => sleep(POST_COOLDOWN_MS + 300)

console.log('Attacks')
await wait()
await denied('Alex (not on the allow-list) posts', () => post(alex))
await denied('a post without the cooldown stamp', () => steve.write({ 'places/overworld/-x1': place(steve) }))
await denied('a place in the twilight forest', () => post(steve, place(steve), 'twilight'))
await denied('overwriting an existing place', () => post(steve, place(steve), 'overworld', '-post1'))
await denied('overwriting a place from places.json', () => post(steve, place(steve), 'overworld', Object.keys(all.overworld).find((k) => k.startsWith('s-'))))
await denied('deleting a place', () => steve.write({ 'places/overworld/-post1': null }))
await denied('a place in someone else\'s name', () => post(steve, place(steve, { by: 'alex' })))
await denied('a place from the past', () => post(steve, place(steve, { at: 1000 })))
await denied('a type that doesn\'t exist', () => post(steve, place(steve, { type: 'casino' })))
await denied('a type with a slash', () => post(steve, place(steve, { type: 'house/../x' })))
await denied('a blank name', () => post(steve, place(steve, { name: '   ' })))
await denied('a name too long', () => post(steve, place(steve, { name: 'x'.repeat(NAME_MAX + 1) })))
await denied('a fractional coordinate', () => post(steve, place(steve, { x: 1.5 })))
await denied('a coordinate off the world', () => post(steve, place(steve, { z: 40_000_000 })))
await denied('a height under the bedrock', () => post(steve, place(steve, { y: -100 })))
await denied('too many features', () => post(steve, place(steve, { features: Array(FEATURES_MAX + 1).fill('x') })))
await denied('a feature too long', () => post(steve, place(steve, { features: ['x'.repeat(FEATURE_MAX + 1)] })))
await denied('a missing field (who)', () => {
  const p = place(steve)
  delete p.who
  return post(steve, p)
})
await denied('an extra field', () => post(steve, place(steve, { evil: true })))
await denied('writing the types', () => steve.write({ 'meta/types/casino': true }))
await denied('putting yourself on the allow-list', () => alex.write({ 'allow/alex': { name: 'Alex' } }))
await denied('someone else\'s cooldown stamp', () => steve.write({ 'last/alex': serverTimestamp() }))
await denied('junk elsewhere', () => steve.write({ junk: 1 }))
await allowed('after all that, Steve can still post', () => post(steve))

console.log('Download and upload (the backup)')
const before = await dbPlaces()
const backup = await download(placesJson)
const posted = backup.overworld.find((p) => p.name === "Gary's Questionable Tower")
check(posted && posted.id && posted.who === 'Steve' && posted.by === 'steve' && Number.isInteger(posted.at),
  'the download has the places posted from the game, with id, who, by and at')
check(DIMENSIONS.reduce((n, d) => n + backup[d].length, 0) === countDb(before), `...and all ${countDb(before)} places`)
check(JSON.stringify(backup.overworld.slice(0, 5)) === JSON.stringify(placesJson.overworld.slice(0, 5)), 'the places it had keep their order in the file')
const again = await upload(backup)
check(again.removed.length === 0 && again.kept.length === 0, 'uploading the download removes and skips nothing')
check(JSON.stringify(await dbPlaces()) === JSON.stringify(before), '...and changes nothing in the database')

// Someone edits places.json, while someone else posts from the game.
const edited = JSON.parse(JSON.stringify(backup))
edited.overworld.push({ name: 'New From The File', x: 5, y: 70, z: 5, type: 'farm', features: ['wheat'] })
edited.overworld[0].y = 99
const dropped = edited.nether.shift()
edited.end[0].type = 'brand new type'
await owner('places/overworld/-AfterDownload1', 'PUT', { name: 'Posted later', x: 2, y: 64, z: 2, type: 'house', by: 'steve', who: 'Steve', at: 2 })
const up = await upload(edited)
const now = await dbPlaces()
check(Object.values(now.overworld).some((p) => p.name === 'New From The File' && p.features?.[0] === 'wheat'), 'upload: a place added to the file is in the database')
check(Object.values(now.overworld).some((p) => p.name === edited.overworld[0].name && p.y === 99), 'upload: a changed place is changed')
check(!Object.values(now.nether).some((p) => p.name === dropped.name), `upload: a place removed from the file is removed (${up.removed.join(', ')})`)
check(now.overworld['-AfterDownload1'] && up.kept.includes('overworld/-AfterDownload1'), 'upload: a place posted after the download is kept, and reported')
check((await owner('meta/types'))['brand new type'] === true, 'upload: a new type is added to meta/types')

// Restore: the database lost everything; the backup brings it back.
const restoreFrom = await download(edited)
await owner('places', 'DELETE')
await upload(restoreFrom)
check(JSON.stringify(await dbPlaces()) === JSON.stringify(now), 'restore: uploading the backup into an empty database gives the same data back')

let bad = ''
try {
  fromFile({ overworld: [{ name: '', x: 1.5, y: 2, z: 3, type: 'a/b', zz: 1 }], mars: [] })
} catch (e) {
  bad = e.message
}
check(/mars/.test(bad) && /x must/.test(bad) && /zz/.test(bad), 'a broken places.json is refused, with every problem listed')

for (const app of apps) await deleteApp(app)
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
