// Tests fp/database.rules.json with the real pit code (fp/src/pit.js),
// against the Firebase Realtime Database emulator. Run: npm run test:fp-rules
// (it starts the emulator, runs this, and stops it; needs Java).
import { connectFirebase } from '../src/net/firebaseDb.js'
import {
  join, sweepGhosts, throwOnFire, watchStats, bump, cigarLeft, CIGAR_MS, CIGAR_STEPS, drink, drinkList, drunkLevel, sweepBooze, DRUNK_MAX, DRUNK_STEP, DRUNK_DECAY_MS, DRUNK_KEEP_MS, DRINK_COOLDOWN_MS, throwList, fireLevel, fireState, sweepFire,
  X_MAX, Z_MIN, Z_MAX, NAME_MAX, STALE_MS, FIRE_MAX, FIRE_STEP, FIRE_DECAY_MS, FIRE_KEEP_MS, THROW_COOLDOWN_MS
} from '../src/pit.js'
import { randomLook, FACES, SKINS } from '../src/looks.js'
import { DRINKS } from '../src/drinks.js'
import { GREETINGS } from '../src/greetings.js'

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

console.log('The fire')
check(fireLevel([], Date.now()) === 0, 'no throws: no fire')
{
  const t0 = 1e12
  const at = (n, dt = 0) => Array.from({ length: n }, (_, i) => ({ at: t0 + i + dt }))
  const lvl = fireLevel(at(3), t0 + 2)
  check(Math.abs(lvl - 3 * FIRE_STEP) < 1, `3 throws: level ${lvl.toFixed(1)}`)
  check(fireLevel(at(50), t0 + 50) <= FIRE_MAX, 'capped at FIRE_MAX')
  check(Math.abs(fireLevel(at(50), t0 + 50 + FIRE_DECAY_MS / 2) - FIRE_MAX / 2) < 1, 'a full fire is at half after half the decay time')
  check(fireLevel(at(50), t0 + 50 + FIRE_DECAY_MS) === 0, 'and out after the whole decay time')
  const step = FIRE_DECAY_MS / FIRE_MAX // ms to lose 1 point
  const lit = fireState([{ at: t0 }, { at: t0 + 10 * step }], t0 + 20 * step)
  check(lit.since === t0, 'burning since the first throw')
  const relit = fireState([{ at: t0 }, { at: t0 + 200 * step }, { at: t0 + 210 * step }], t0 + 220 * step, t0 - 1)
  check(relit.since === t0 + 200 * step, 'went out and was lit again: since the relighting (the stored start is older)')
  const long = fireState([{ at: t0 + FIRE_KEEP_MS - 50 * step }], t0 + FIRE_KEEP_MS, t0 - 3 * FIRE_KEEP_MS)
  check(long.since === t0 - 3 * FIRE_KEEP_MS, 'burning longer than the kept throws: since the stored start')
  check(fireState([], t0, t0 - 1000).since === null, 'out: no start')
  const doused = fireState([{ at: t0 }, { at: t0 + 1 }, { at: t0 + 2, water: true }], t0 + 3)
  check(Math.abs(doused.level - FIRE_STEP) < 1, `2 boxes and a bucket: ${doused.level.toFixed(1)}`)
  check(fireState([{ at: t0, water: true }], t0 + 1).level === 0, 'water on no fire: still no fire')
  const out = fireState([{ at: t0 }, { at: t0 + 1, water: true }, { at: t0 + 2 }], t0 + 3, t0 - 1)
  check(out.since === t0 + 2, 'put out with water and lit again: since the relighting')
}
await allowed('Bob lights the fire (and records when)', () => throwOnFire(bob, 'box', true))
const started = (await alice.get('fire'))?.started
check(typeof started === 'number' && Math.abs(started - alice.serverNow()) < 5000, 'the start is recorded, in server time')
await allowed('Bob carries a box on his head', () => b.carry('box'))
check((await alice.get('men/bob'))?.carry === 'box', 'Alice sees Bob carrying a box')
await allowed('Bob carries a bucket', () => b.carry('water'))
await allowed('Bob puts it down', () => b.carry(null))
await denied('Bob carries a cat', () => bob.update({ 'men/bob/carry': 'cat' }))
await denied('Bob throws again right away (cooldown)', () => throwOnFire(bob))
await allowed(`Alice throws in a box`, () => throwOnFire(alice))
let list = throwList((await bob.get('fire'))?.throws)
check(list.length === 2, `2 throws stored (${list.length})`)
const level = fireLevel(list, bob.serverNow())
check(level > 2 * FIRE_STEP - 5 && level <= 2 * FIRE_STEP, `level ~ ${2 * FIRE_STEP} (${level.toFixed(1)})`)
await denied('Nobody (not at the fire) throws a box', async () => throwOnFire(await as('nobody')))
await denied('Nobody (not at the fire) throws water', async () => throwOnFire(await as('nobody2'), 'water'))
await denied('Alice throws a box in Bob\'s name', async () => {
  await new Promise((r) => setTimeout(r, THROW_COOLDOWN_MS + 200))
  await alice.update({ 'fire/throws/x1': { at: alice.TIMESTAMP, by: 'bob' }, 'fire/last/alice': alice.TIMESTAMP })
})
await denied('Alice throws a box from the past', () =>
  alice.update({ 'fire/throws/x2': { at: Date.now() - 1000, by: 'alice' }, 'fire/last/alice': alice.TIMESTAMP }))
await denied('Alice throws "water: false" (junk)', () =>
  alice.update({ 'fire/throws/x5': { at: alice.TIMESTAMP, by: 'alice', water: false }, 'fire/last/alice': alice.TIMESTAMP }))
await denied('Alice throws without the cooldown stamp', () => alice.update({ 'fire/throws/x3': { at: alice.TIMESTAMP, by: 'alice' } }))
await denied('Alice throws a box with a hidden payload', () =>
  alice.update({ 'fire/throws/x4': { at: alice.TIMESTAMP, by: 'alice', x: 1 }, 'fire/last/alice': alice.TIMESTAMP }))
await denied('Alice resets her cooldown by deleting it', () => alice.update({ 'fire/last/alice': null }))
await denied('Alice rewrites a throw', () => alice.update({ [`fire/throws/${list[0].key}/at`]: 1 }))
await denied('Mallory puts out the fire (deletes a fresh throw)', () => mallory.update({ [`fire/throws/${list[0].key}`]: null }))
await denied('Mallory writes junk into fire/', () => mallory.update({ 'fire/level': 1000 }))
await denied('Mallory resets the start without a throw', () => mallory.update({ 'fire/started': mallory.TIMESTAMP }))
await denied('Alice forges an ancient start (with a throw)', async () => {
  await new Promise((r) => setTimeout(r, THROW_COOLDOWN_MS + 200))
  await alice.update({ [`fire/throws/${alice.newKey('fire/throws')}`]: { at: alice.TIMESTAMP, by: 'alice' }, 'fire/last/alice': alice.TIMESTAMP, 'fire/started': 1 })
})
await owner('fire/throws/ancient', 'PUT', { at: Date.now() - FIRE_KEEP_MS - 120000, by: 'zed' })
await owner('fire/last/zed', 'PUT', Date.now() - FIRE_KEEP_MS - 120000)
await allowed('Anyone may sweep throws too old to matter', async () => {
  sweepFire(mallory, await mallory.get('fire'))
  await sleep(300)
})
check((await owner('fire/throws/ancient')) === null && (await owner('fire/last/zed')) === null, 'the ancient throw is gone')
check(throwList((await owner('fire'))?.throws).length === 2, 'the fresh throws are still there')
await allowed('Bob throws a bucket of water', () => throwOnFire(bob, 'water'))
list = throwList((await bob.get('fire'))?.throws)
const wet = fireLevel(list, bob.serverNow())
check(list.some((t) => t.water) && wet > FIRE_STEP - 5 && wet <= FIRE_STEP, `the fire went down to ~${FIRE_STEP} (${wet.toFixed(1)})`)
await denied('Bob throws water again right away (cooldown)', () => throwOnFire(bob, 'water'))

console.log('Greetings')
await allowed('Alice greets Bob', () => a.greet('bob', 3))
const hi = (await bob.get('men/alice'))?.greet
check(hi?.to === 'bob' && hi?.g === 3 && typeof hi?.at === 'number', 'Bob sees the greeting')
await allowed('Alice thinks (greets herself)', () => a.greet('alice', 0))
await denied('Alice greets with a line that does not exist', () => alice.update({ 'men/alice/greet': { to: 'bob', g: GREETINGS.length, at: alice.TIMESTAMP } }))
await denied('Alice greets from the past', () => alice.update({ 'men/alice/greet': { to: 'bob', g: 0, at: 5 } }))
await denied('Alice greets with extras', () => alice.update({ 'men/alice/greet': { to: 'bob', g: 0, at: alice.TIMESTAMP, insult: 'x' } }))
await denied('Alice greets nobody', () => alice.update({ 'men/alice/greet': { to: '', g: 0, at: alice.TIMESTAMP } }))
await denied('Mallory puts words in Alice\'s mouth', () => mallory.update({ 'men/alice/greet': { to: 'bob', g: 0, at: mallory.TIMESTAMP } }))

console.log('Cigars')
{
  const t0 = 1e12
  check(cigarLeft(t0, t0) === CIGAR_STEPS, 'just lit: whole')
  check(cigarLeft(t0, t0 + CIGAR_MS / CIGAR_STEPS) === CIGAR_STEPS - 1, 'a step shorter after a minute')
  check(cigarLeft(t0, t0 + CIGAR_MS - 1) === 1, 'a stub in its last minute')
  check(cigarLeft(t0, t0 + CIGAR_MS) === 0 && cigarLeft(undefined, t0) === 0, 'then gone (and no cigar is no cigar)')
}
await allowed('Alice lights a cigar', () => a.light())
check(cigarLeft((await bob.get('men/alice'))?.cigar, bob.serverNow()) === CIGAR_STEPS, 'Bob sees Alice smoking a whole cigar')
check(await a.light().then(() => 'lit', (e) => e.code) === 'two-cigars', 'Alice lights a second cigar: the client says no')
await denied('Alice lights a second cigar (rules say no)', () => alice.update({ 'men/alice/cigar': alice.TIMESTAMP }))
await allowed('Alice\'s record comes back with the same cigar (a blip)', async () =>
  alice.update({ 'men/alice/cigar': await alice.get('men/alice/cigar') }))
await denied('Bob lights a cigar from the future', () => bob.update({ 'men/bob/cigar': Date.now() + 3600000 }))
await denied('Bob lights a cigar that burnt out long ago', () => bob.update({ 'men/bob/cigar': Date.now() - CIGAR_MS - 60000 }))
await denied('Bob lights "yes"', () => bob.update({ 'men/bob/cigar': 'yes' }))
await denied('Mallory lights a cigar for Alice', () => mallory.update({ 'men/alice/cigar': mallory.TIMESTAMP }))
await allowed('Alice throws her cigar away (and may light a new one)', async () => {
  await alice.update({ 'men/alice/cigar': null })
  await alice.update({ 'men/alice/cigar': alice.TIMESTAMP })
})
await owner('men/bob/cigar', 'PUT', Date.now() - CIGAR_MS - 5000)
await allowed('Bob lights a new one after the old one burnt out', () => bob.update({ 'men/bob/cigar': bob.TIMESTAMP }))

console.log('Booze')
{
  const t0 = 1e12
  const at = (n) => Array.from({ length: n }, (_, i) => ({ at: t0 + i }))
  check(Math.abs(drunkLevel(at(3), t0 + 2) - 3 * DRUNK_STEP) < 1, 'three drinks')
  check(drunkLevel(at(30), t0 + 30) <= DRUNK_MAX, 'capped at DRUNK_MAX')
  check(Math.abs(drunkLevel(at(30), t0 + 30 + DRUNK_DECAY_MS / 2) - DRUNK_MAX / 2) < 1, 'half sober after half the decay time')
  check(drunkLevel(at(30), t0 + 30 + DRUNK_DECAY_MS) === 0, 'sober after the whole decay time')
}
await allowed('Alice has a drink', async () => {
  await sleep(DRINK_COOLDOWN_MS + 100)
  await drink(alice, 1)
})
await denied('Alice drinks again right away (cooldown)', () => drink(alice, 0))
await allowed('Bob has a drink', () => drink(bob))
let drinks = drinkList((await alice.get('booze'))?.drinks)
check(drinks.length === 2 && drinks.some((x) => x.by === 'alice' && x.d === 1), `2 drinks, Alice's is rakija (${drinks.length})`)
const drunk = drunkLevel(drinks, alice.serverNow())
check(drunk > 2 * DRUNK_STEP - 2 && drunk <= 2 * DRUNK_STEP, `drunkenness ~ ${2 * DRUNK_STEP} (${drunk.toFixed(1)})`)
await denied('Nobody (not at the fire) drinks', async () => drink(await as('nobody3')))
await denied('A drink that is not in the stack', async () => {
  await sleep(DRINK_COOLDOWN_MS + 100)
  await drink(alice, DRINKS.length)
})
await denied('A drink in someone else\'s name', () =>
  alice.update({ 'booze/drinks/y1': { at: alice.TIMESTAMP, by: 'bob', d: 0 }, 'booze/last/alice': alice.TIMESTAMP }))
await denied('A drink from the past', () =>
  alice.update({ 'booze/drinks/y2': { at: 1, by: 'alice', d: 0 }, 'booze/last/alice': alice.TIMESTAMP }))
await denied('A drink without the cooldown stamp', () => alice.update({ 'booze/drinks/y3': { at: alice.TIMESTAMP, by: 'alice', d: 0 } }))
await denied('A drink with extras', () =>
  alice.update({ 'booze/drinks/y4': { at: alice.TIMESTAMP, by: 'alice', d: 0, liters: 9 }, 'booze/last/alice': alice.TIMESTAMP }))
await denied('Mallory sobers everyone up (deletes a fresh drink)', () => mallory.update({ [`booze/drinks/${drinks[0].key}`]: null }))
await denied('Mallory writes junk into booze/', () => mallory.update({ 'booze/level': 0 }))
await owner('booze/drinks/ancient', 'PUT', { at: Date.now() - DRUNK_KEEP_MS - 120000, by: 'zed', d: 0 })
await allowed('Anyone may sweep drinks too old to matter', async () => {
  sweepBooze(mallory, await mallory.get('booze'))
  await sleep(300)
})
check((await owner('booze/drinks/ancient')) === null && drinkList((await owner('booze'))?.drinks).length === 2, 'the ancient drink is gone, the fresh ones stay')

console.log('Statistics')
{
  const stats = await new Promise((res) => { const stop = watchStats(bob, (s) => { stop?.(); res(s) }) })
  check(stats.joins >= 2, `joins counted (${stats.joins})`)
  check(stats.boxes >= 1 && stats.buckets >= 1, `boxes and buckets counted (${stats.boxes}, ${stats.buckets})`)
  check(stats.drinks >= 2, `drinks counted (${stats.drinks})`)
  check(stats.cigars >= 1, `cigars counted (${stats.cigars})`)
  const n = (name) => owner(`stats/${name}/n`)
  const before = { boxes: await n('boxes'), joins: await n('joins'), drinks: await n('drinks'), buckets: await n('buckets') }
  await denied('Mallory bumps boxes without a throw', () => mallory.update(bump(mallory, 'boxes', 'nothing')))
  await denied('Mallory bumps joins while already at the fire', () => mallory.update({ 'men/mallory/seen': mallory.TIMESTAMP, ...bump(mallory, 'joins') }))
  await denied('Mallory sets boxes to a million', () => mallory.update({ 'stats/boxes/n': 1e6 }))
  await denied('Mallory resets drinks', () => mallory.update({ 'stats/drinks': null }))
  await denied('Mallory deletes the drinks count', () => mallory.update({ 'stats/drinks/n': null }))
  await denied('Mallory adds a counter', () => mallory.update({ 'stats/hugs/n': 1 }))
  await allowed('Mallory throws a box (counted)', async () => {
    await sleep(THROW_COOLDOWN_MS + 100)
    await throwOnFire(mallory)
  })
  check((await n('boxes')) === before.boxes + 1, 'one box more')
  await denied('Mallory counts a bucket for a box', async () => {
    await sleep(THROW_COOLDOWN_MS + 100)
    const key = mallory.newKey('fire/throws')
    await mallory.update({ [`fire/throws/${key}`]: { at: mallory.TIMESTAMP, by: 'mallory' }, 'fire/last/mallory': mallory.TIMESTAMP, ...bump(mallory, 'buckets', key) })
  })
  await denied("Mallory counts Alice's old drink as hers", async () => {
    const key = Object.keys((await owner('booze/drinks')) || {})[0]
    await mallory.update(bump(mallory, 'drinks', key))
  })
  check((await n('buckets')) === before.buckets && (await n('drinks')) === before.drinks, 'no bucket or drink more')
  const carl = await as('carl')
  await allowed('Carl joins (counted)', () => join(carl, { name: 'Carl', look: randomLook() }))
  check((await n('joins')) === before.joins + 1, 'one join more')
}

console.log('Leaving')
await allowed('Alice leaves', () => a.leave())
check((await bob.get('men/alice')) === null, 'Alice is gone')
await allowed('Bob leaves', () => b.leave())

console.log(`\n${passed} passed, ${failed} failed`)
await Promise.all(Object.values(users).map((u) => u.close()))
process.exit(failed ? 1 : 0)
