// Tests fp/database.rules.json with the real pit code (fp/src/pit.js),
// against the Firebase Realtime Database emulator. Run: npm run test:fp-rules
// (it starts the emulator, runs this, and stops it; needs Java).
import { connectFirebase } from '../src/net/firebaseDb.js'
import { join, sweepGhosts, X_MAX, Z_MIN, Z_MAX, NAME_MAX, STALE_MS } from '../src/pit.js'
import { randomLook, FACES, SKINS } from '../src/looks.js'

const NS = 'demo-fp-default-rtdb'
const config = { apiKey: 'demo', projectId: 'demo-fp', databaseURL: `http://127.0.0.1:9001?ns=${NS}` }
const users = {}
async function as(uid) {
  users[uid] ||= await connectFirebase({ ...config }, { host: '127.0.0.1', port: 9001, uid })
  return users[uid]
}
// As the database owner (bypassing the rules), like the Firebase console.
const owner = async (path, method = 'GET', body) =>
  (await fetch(`http://127.0.0.1:9001/${path}.json?ns=${NS}`, {
    method, headers: { Authorization: 'Bearer owner' }, body: body && JSON.stringify(body)
  })).json()

let passed = 0
let failed = 0
function check(ok, what) {
  if (ok) passed++
  else failed++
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

const alice = await as('alice')
const bob = await as('bob')
const mallory = await as('mallory')
const good = (db, extra = {}) => ({ name: 'Mallory', look: randomLook(), x: 1, z: 1, seen: db.TIMESTAMP, ...extra })

console.log('Honest flow')
let a, b
await allowed('Alice joins the fire', async () => (a = await join(alice, { name: 'Alice', look: randomLook() })))
await allowed('Bob joins without a name (gets his face\'s name)', async () => (b = await join(bob, { name: '  ', look: randomLook() })))
check(FACES.some((f) => f.name === b.state.name), `Bob is called ${b.state.name}`)
check((await bob.get('men/alice'))?.name === 'Alice', 'Bob sees Alice')
await allowed('Alice walks to a corner', async () => {
  a.move(X_MAX, Z_MAX)
  await sleep(400)
})
const at = await bob.get('men/alice')
check(at.x === X_MAX && at.z === Z_MAX, `Bob sees Alice in the corner (${at.x}, ${at.z})`)
await allowed('Alice sends a heartbeat', () => alice.update({ 'men/alice/seen': alice.TIMESTAMP }))

console.log('Attacks')
await denied('Mallory moves Alice', () => mallory.update({ 'men/alice/x': 0 }))
await denied('Mallory renames Alice', () => mallory.update({ 'men/alice/name': 'Loser' }))
await denied('Mallory removes Alice (not a ghost)', () => mallory.update({ 'men/alice': null }))
await denied('Mallory writes outside men/', () => mallory.update({ 'junk/x': 1 }))
await denied('Mallory walks off the map (x)', () => mallory.update({ 'men/mallory': good(mallory, { x: X_MAX + 0.1 }) }))
await denied('Mallory walks off the map (z)', () => mallory.update({ 'men/mallory': good(mallory, { z: Z_MIN - 0.1 }) }))
await denied('Mallory walks off the map later', async () => {
  await mallory.update({ 'men/mallory': good(mallory) })
  await mallory.update({ 'men/mallory/z': Z_MAX + 1 })
})
await denied('Name too long', () => mallory.update({ 'men/mallory': good(mallory, { name: 'x'.repeat(NAME_MAX + 1) }) }))
await denied('Empty name', () => mallory.update({ 'men/mallory': good(mallory, { name: '' }) }))
await denied('Face that does not exist', () => mallory.update({ 'men/mallory': good(mallory, { look: { ...randomLook(), face: FACES.length } }) }))
await denied('Fractional skin', () => mallory.update({ 'men/mallory': good(mallory, { look: { ...randomLook(), skin: SKINS.length - 1.5 } }) }))
await denied('Shirt that is not a color', () => mallory.update({ 'men/mallory': good(mallory, { look: { ...randomLook(), shirt: 'url(x)' } }) }))
await denied('Extra field in the look', () => mallory.update({ 'men/mallory': good(mallory, { look: { ...randomLook(), cape: '#ff0000' } }) }))
await denied('Extra field in the man', () => mallory.update({ 'men/mallory': good(mallory, { hp: 9000 }) }))
await denied('Missing field (no x)', () => {
  const m = good(mallory)
  delete m.x
  return mallory.update({ 'men/mallory': m })
})
await denied('Forged seen (far future: an immortal ghost)', () => mallory.update({ 'men/mallory/seen': Date.now() + 1e9 }))
await denied('Forged seen (past)', () => mallory.update({ 'men/mallory/seen': 1 }))
await denied('Mallory makes a man for someone else', () => mallory.update({ 'men/zed': good(mallory) }))

console.log('Ghosts')
await owner('men/ghost', 'PUT', { name: 'Ghost', look: randomLook(), x: 0, z: 3, seen: Date.now() - STALE_MS - 5000 })
await allowed('Anyone may remove a ghost', async () => {
  sweepGhosts(bob, await bob.get('men'))
  await sleep(300)
})
check((await owner('men/ghost')) === null, 'the ghost is gone')
await denied('A ghost may not be rewritten by others', async () => {
  await owner('men/ghost2', 'PUT', { name: 'Ghost', look: randomLook(), x: 0, z: 3, seen: Date.now() - STALE_MS - 5000 })
  await mallory.update({ 'men/ghost2/name': 'Boo' })
})

console.log('Leaving')
await allowed('Alice leaves', () => a.leave())
check((await bob.get('men/alice')) === null, 'Alice is gone')
await allowed('Bob leaves', () => b.leave())

console.log(`\n${passed} passed, ${failed} failed`)
await Promise.all(Object.values(users).map((u) => u.close()))
process.exit(failed ? 1 : 0)
