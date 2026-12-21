// Tests zw/database.rules.json with the real game code (zw/src/game.js),
// against the Firebase Realtime Database emulator. Run: npm run test:zw-rules
// (it starts the emulator, runs this, and stops it; needs Java).
import { connectFirebase } from '../src/net/firebaseDb.js'
import { adminRecord, adminLogin, isAdmin, nukeEther, renameEther, wipeEtherverse, resetStats } from '../src/admin.js'
import {
  MAX_MISSILE, MISSILE_RELOAD_RATE,
  createGame, enterGame, leaveGame, respawn, firstBlood, etherRemoval, lastOneOut, ensureShip, fire, die, flatten, MAX_PLAYERS, CONGESTION
} from '../src/game.js'

const config = { apiKey: 'demo', projectId: 'demo-zw', databaseURL: 'http://127.0.0.1:9000?ns=demo-zw-default-rtdb' }
const users = {}
async function as(uid) {
  users[uid] ||= await connectFirebase({ ...config }, { host: '127.0.0.1', port: 9000, uid })
  return users[uid]
}
// As the database owner (bypassing the rules), like the Firebase console.
const owner = async (path, method = 'GET', body) =>
  (await fetch(`http://127.0.0.1:9000/${path}.json?ns=demo-zw-default-rtdb`, {
    method, headers: { Authorization: 'Bearer owner' }, body: body && JSON.stringify(body)
  })).json()
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

const alice = await as('alice')
const bob = await as('bob')
const carol = await as('carol')
const mallory = await as('mallory') // not in the ether: an outsider

console.log('Honest flow')
let g
await allowed('Alice creates a public ether', async () => (g = await createGame(alice, 'public', 'Ether 1', 'Alice')))
await allowed('Bob joins', () => enterGame(bob, g, 'Bob'))
await allowed('Carol joins mid-battle', () => enterGame(carol, g, 'Carol'))
const state = flatten(await alice.get(`games/${g}`))
check(state.status === 'playing' && state.count === 3, `the battle is on with 3 nodes (${state.status}, ${state.count})`)
check((await alice.get(`lobby/${g}`))?.count === 3, 'the lobby says 3 nodes')
await allowed('everyone places a ship', async () => { for (const u of [alice, bob, carol]) await ensureShip(u, g) })
await allowed(`Alice fires a burst of ${MAX_MISSILE} (full magazine)`, async () => {
  for (let n = MAX_MISSILE - 1; n >= 0; n--) await fire(alice, g, 15, n)
})

console.log('Magazine is enforced by the server')
await denied(`missile number ${MAX_MISSILE + 1} right away`, () => fire(alice, g, 15, 0))
await sleep(MISSILE_RELOAD_RATE + 100)
await allowed(`one more after one reload (${MISSILE_RELOAD_RATE} ms)`, () => fire(alice, g, 15, 0))
await denied(`claiming a magazine of ${MAX_MISSILE + 1}`, () => fire(carol, g, 15, MAX_MISSILE))
await denied('Bob claims a full magazine on every shot', async () => {
  await fire(bob, g, 12, MAX_MISSILE - 1)
  await fire(bob, g, 12, MAX_MISSILE - 1)
})

console.log('Forged missiles')
const key = () => alice.newKey('x')
// A forged missile written straight to the database, with valid magazine
// bookkeeping (so it's refused for the forgery, not for the bookkeeping).
const shot = (u, m, k = key()) => u.update({
  [`missiles/${g}/${k}`]: m,
  [`mag/${g}/${u.uid}`]: { n: 0, t: u.TIMESTAMP, k }
})
await sleep(MAX_MISSILE * MISSILE_RELOAD_RATE + 100) // refill everyone
await denied('Bob fires a missile in Alice\'s name', () => shot(bob, { by: 'alice', slot: 14, at: bob.TIMESTAMP }))
await denied('channel 99', () => shot(bob, { by: 'bob', slot: 99, at: bob.TIMESTAMP }))
await denied('channel "<img onerror>"', () => shot(bob, { by: 'bob', slot: '<img src=x onerror=alert(1)>', at: bob.TIMESTAMP }))
await denied('an extra field', () => shot(bob, { by: 'bob', slot: 14, at: bob.TIMESTAMP, evil: 'x'.repeat(1000) }))
await denied('a made-up timestamp', () => shot(bob, { by: 'bob', slot: 14, at: 1 }))
await denied('a missile without the magazine bookkeeping', () =>
  bob.update({ [`missiles/${g}/${key()}`]: { by: 'bob', slot: 14, at: bob.TIMESTAMP } }))
await denied('an outsider fires into the ether', () => shot(mallory, { by: 'mallory', slot: 14, at: mallory.TIMESTAMP }))
await denied('a flood of 1,000 missiles in one write', () => {
  const keys = Array.from({ length: 1000 }, key)
  const u = { [`mag/${g}/bob`]: { n: 0, t: bob.TIMESTAMP, k: keys[0] } }
  keys.forEach((k, i) => (u[`missiles/${g}/${k}`] = { by: 'bob', slot: 11 + (i % 16), at: bob.TIMESTAMP }))
  return bob.update(u)
})
await allowed('Bob fires one honest missile', () => fire(bob, g, 14, MAX_MISSILE - 1))
const someKey = Object.entries(await bob.get(`missiles/${g}`) || {}).find(([, m]) => m.by === 'alice')?.[0]
await denied('Bob deletes Alice\'s missile', () => bob.update({ [`missiles/${g}/${someKey}`]: null }))

console.log('Rewriting the ether')
await denied('Bob renames Alice', () => bob.update({ [`games/${g}/players/alice/name`]: 'Loser' }))
await denied('Bob kills Alice', () => bob.update({ [`games/${g}/players/alice/alive`]: false }))
await denied('Bob removes Carol', () => bob.update({ [`games/${g}/players/carol`]: null }))
await denied('Bob records a fake kill of Alice', () =>
  bob.update({ [`games/${g}/kills/${key()}`]: { by: 'bob', byName: 'Bob', victim: 'alice', victimName: 'Alice', slot: 12, at: bob.TIMESTAMP } }))
await denied('Bob renames the ether', () => bob.update({ [`games/${g}/meta/name`]: 'Bob rules' }))
await denied('Bob resets the battle to "waiting"', () => bob.update({ [`games/${g}/state`]: { status: 'waiting' } }))
await denied('Bob crowns a dead or absent winner', () => bob.update({ [`games/${g}/state`]: { status: 'over', winner: 'mallory' } }))
await denied('Bob deletes the whole ether', () => bob.update({ [`games/${g}`]: null }))
await denied('Bob grabs extra seats', () => bob.update({ [`games/${g}/seats/7`]: 'bob' }))
await denied('Bob takes Carol\'s seat', async () => {
  const s = (await bob.get(`games/${g}/players/carol`)).seat
  await bob.update({ [`games/${g}/seats/${s}`]: 'bob', [`games/${g}/players/bob/seat`]: s })
})
await denied('an outsider squats a seat', () => mallory.update({ [`games/${g}/seats/9`]: 'mallory' }))
await denied('Bob stores junk in the ether', () => bob.update({ [`games/${g}/junk`]: 'x'.repeat(10000) }))
await denied('Bob stores junk at the top level', () => bob.update({ junk: 'x' }))
await denied('Bob gives himself a 10,000-character name', () => bob.update({ [`games/${g}/players/bob/name`]: 'B'.repeat(10000) }))
await denied('Bob reads Alice\'s ship position', () => bob.get(`ships/${g}/alice`))
await denied('Bob puts his ship on channel 42', () => bob.update({ [`ships/${g}/bob`]: 42 }))
await denied('an outsider forges a lobby entry', () =>
  mallory.update({ [`lobby/${g}`]: { name: 'Free stuff', hostName: 'x', host: 'x', createdAt: 1, count: 1, status: 'playing' } }))
await denied('Mallory opens a public ether with a rude name', () => createGame(mallory, 'public', 'Bob is a loser', 'Mallory'))
await denied('Mallory opens one called "Ether 1 sucks"', () => createGame(mallory, 'public', 'Ether 1 sucks', 'Mallory'))
await denied('Alice renames her own ether', () => alice.update({ [`games/${g}/meta/name`]: 'Ether 99' }))
await denied('Alice gives the lobby entry a name of her own', () => alice.update({ [`lobby/${g}/name`]: 'Free stuff' }))
await denied('Alice lists her ether as "Ether 2"', () => alice.update({ [`lobby/${g}/name`]: 'Ether 2' }))
await denied('an outsider deletes the lobby entry', () => mallory.update({ [`lobby/${g}`]: null }))
await allowed('Bob renames himself (his own entry)', () => bob.update({ [`games/${g}/players/bob/name`]: 'Bobby' }))
await allowed('Bob goes offline and back online', async () => {
  await bob.update({ [`games/${g}/players/bob/online`]: false })
  await bob.update({ [`games/${g}/players/bob/online`]: true })
})
await denied('Bob marks Alice offline', () => bob.update({ [`games/${g}/players/alice/online`]: false }))
await allowed('Bob says who he is on the site', () => bob.update({ ['online/bob']: { name: 'Bobby' } }))
await denied('Bob speaks for Alice on the site', () => bob.update({ ['online/alice']: { name: 'Hacked' } }))

console.log('Death and victory')
await allowed('Carol is hit and records her own death', () => die(carol, g, 'bob', 'Bobby', 'Carol', 14))
await denied('Carol records a second death', () =>
  carol.update({ [`games/${g}/kills/${key()}`]: { by: 'bob', byName: 'Bobby', victim: 'carol', victimName: 'Carol', slot: 14, at: carol.TIMESTAMP } }))
await denied('dead Carol fires', () => fire(carol, g, 14, MAX_MISSILE - 1))
await allowed('Alice is hit: Bob is the last node standing', () => die(alice, g, 'bob', 'Bobby', 'Alice', 15))
const end = flatten(await bob.get(`games/${g}`))
check(end.status === 'over' && end.winner === 'bob', `the ether is over, Bob won (${end.status}, ${end.winner})`)
await allowed('everyone leaves', async () => {
  await leaveGame(carol, g)
  await leaveGame(alice, g)
  await leaveGame(bob, g)
})
check((await owner(`games/${g}`)) === null && (await owner(`missiles/${g}`)) === null && (await owner(`mag/${g}`)) === null,
  'the last one out deleted the (auto-delete) ether, missiles and magazines included')
try {
  await enterGame(mallory, g, 'Mallory')
  check(false, 'an empty ether counts as gone')
} catch (e) {
  check(/does not exist/.test(e.message), `joining it says: "${e.message}"`)
}

console.log(`The ${MAX_PLAYERS}-node cap is enforced by the server`)
const p = await createGame(alice, 'private', null, 'Alice')
for (let i = 1; i < MAX_PLAYERS; i++) {
  const u = await as(`bot${i}`)
  await enterGame(u, p, `Bot ${i}`)
}
check(flatten(await alice.get(`games/${p}`)).count === MAX_PLAYERS, `${MAX_PLAYERS} nodes in`)
await denied('a 33rd node writes itself in directly (seat 33)', () =>
  mallory.update({ [`games/${p}/players/mallory`]: { name: 'M', joinedAt: 1, alive: true, seat: 33 }, [`games/${p}/seats/33`]: 'mallory' }))
await denied('a 33rd node writes itself in without a seat', () =>
  mallory.update({ [`games/${p}/players/mallory`]: { name: 'M', joinedAt: 1, alive: true } }))
try {
  await enterGame(mallory, p, 'Mallory')
  check(false, 'the game code refuses a 33rd node')
} catch (e) {
  check(e.message === CONGESTION, `the game code says: "${e.message}"`)
}

console.log('Solo ethers')
const s1 = await createGame(alice, 'public', 'Ether 2', 'Alice')
check(flatten(await alice.get(`games/${s1}`)).status === 'playing', 'a new ether is on right away')
await allowed('Alice fires, all alone', () => fire(alice, s1, 15, MAX_MISSILE - 1))
await enterGame(bob, s1, 'Bob')
await leaveGame(bob, s1)
const solo = flatten(await alice.get(`games/${s1}`))
check(solo.status === 'playing' && solo.count === 1 && !solo.winner && !firstBlood(solo),
  `Bob drops in and out before first blood: no victory, the ether goes on (${solo.status}, ${solo.count})`)
check((await alice.get(`lobby/${s1}`))?.count === 1, 'and it stays in the lobby')
await denied('an ether created in the old "waiting" state', () => {
  const x = alice.newKey('games')
  return alice.update({
    [`games/${x}/meta`]: { visibility: 'private', host: 'alice', hostName: 'Alice', createdAt: 1 },
    [`games/${x}/state`]: { status: 'waiting' },
    [`games/${x}/players/alice`]: { name: 'Alice', joinedAt: 1, alive: true, seat: 1 },
    [`games/${x}/seats/1`]: 'alice'
  })
})

console.log('Forever ethers: finished battles reopen, the dead fly again, ghosts go')
const [lily, mike, nina, oscar] = await Promise.all(['lily', 'mike', 'nina', 'oscar'].map(as))
const fe = await createGame(lily, 'public', 'Ether 3', 'Lily', true)
await enterGame(mike, fe, 'Mike')
await ensureShip(mike, fe)
await fire(mike, fe, 12, MAX_MISSILE - 1)
await allowed('Mike is blown up', () => die(mike, fe, 'lily', 'Lily', 'Mike', 12))
let fg = flatten(await owner(`games/${fe}`))
check(fg.status === 'over' && fg.winner === 'lily', 'Lily is the last node standing')
check((await owner(`lobby/${fe}`))?.status === 'over', 'the finished battle stays in the lobby')
await allowed('a newcomer joins the finished battle', () => enterGame(nina, fe, 'Nina'))
check(flatten(await owner(`games/${fe}`)).status === 'playing', 'and it is on again')
await allowed('Mike flies again', () => respawn(mike, fe))
check(flatten(await owner(`games/${fe}`)).players.mike.alive === true, 'Mike is back in the game')
await denied('Nina renames Mike', () => nina.update({ [`games/${fe}/players/mike/name`]: 'Mikey' }))
await denied('Nina clears out Lily, who is online', () => {
  const s = fg.players.lily.seat
  return nina.update({ [`games/${fe}/players/lily`]: null, [`games/${fe}/seats/${s}`]: null })
})
await mike.update({ [`games/${fe}/players/mike/online`]: false }) // Mike closed his tab
await denied('an outsider clears out the ghost', () => mallory.update({ [`games/${fe}/players/mike`]: null }))
await allowed('Oscar joins, clearing out the ghost Mike', () => enterGame(oscar, fe, 'Oscar'))
fg = flatten(await owner(`games/${fe}`))
check(!fg.players.mike && !Object.values(fg.seats).includes('mike') && (await owner(`ships/${fe}/mike`)) === null &&
  (await owner(`mag/${fe}/mike`)) === null, 'the ghost is gone: entry, seat, ship and magazine')
await owner(`games/${fe}/kills/ancient`, 'PUT', { by: 'lily', byName: 'Lily', victim: 'x', victimName: 'X', slot: 11, at: Date.now() - 2 * 3600 * 1000 })
const fresh = Object.keys(fg.kills)[0]
await denied('pruning a fresh kill', () => nina.update({ [`games/${fe}/kills/${fresh}`]: null }))
await denied('an outsider prunes an old kill', () => mallory.update({ [`games/${fe}/kills/ancient`]: null }))
await allowed('a player prunes a 2-hour-old kill', () => nina.update({ [`games/${fe}/kills/ancient`]: null }))

console.log('Ether lifetime')
const [frank, gina, hank, ivy] = await Promise.all(['frank', 'gina', 'hank', 'ivy'].map(as))
const a1 = await createGame(frank, 'public', 'Ether 4', 'Frank')
await enterGame(gina, a1, 'Gina')
await denied('Gina deletes the ether while Frank is online', () => gina.update(etherRemoval(a1)))
await denied('an outsider deletes an ether', () => mallory.update(etherRemoval(a1)))
await gina.update({ [`games/${a1}/players/gina/online`]: false }) // Gina closed her tab
const ga1 = flatten(await frank.get(`games/${a1}`))
check(lastOneOut(ga1, 'frank') && !lastOneOut(ga1, 'gina'), 'Frank is the last one online')
frank.onDisconnectUpdate(etherRemoval(a1)) // what GameView arms
await sleep(300)
await frank.close() // Frank closes his tab
await sleep(500)
check((await owner(`games/${a1}`)) === null && (await owner(`lobby/${a1}`)) === null,
  'closing the tab of the last one online deletes the ether, lobby entry included')
const a2 = await createGame(hank, 'private', null, 'Hank')
await enterGame(ivy, a2, 'Ivy')
hank.onDisconnectUpdate(etherRemoval(a2)) // armed while Ivy is still online (stale)
await sleep(300)
await hank.close()
await sleep(500)
check((await owner(`games/${a2}/meta`)) !== null, 'a stale disconnect handler can\'t delete an ether someone is still in')
const k1 = await createGame(ivy, 'public', 'Ether 5', 'Ivy', true)
await leaveGame(ivy, k1)
const gk = flatten(await owner(`games/${k1}`))
check(gk && gk.keep && gk.count === 0, 'a kept-forever ether survives its last player leaving')
check((await owner(`lobby/${k1}`))?.count === 0, 'and stays in the lobby, empty')
await allowed('someone joins the empty kept ether', () => enterGame(gina, k1, 'Gina'))
await denied('its last player can\'t delete a kept ether', () => gina.update(etherRemoval(k1)))
const a3 = await createGame(gina, 'public', 'Ether 6', 'Gina')
await denied('an empty lobby entry for an auto-delete ether', () =>
  gina.update({ [`lobby/${a3}`]: { name: 'x', hostName: 'x', host: 'gina', createdAt: 1, count: 0, status: 'playing' } }))

console.log('Etherverse statistics')
const stat = async (name) => (await owner(`zigbeeWarsAdmin/stats/${name}/n`)) ?? 0
const [jack, kate] = await Promise.all(['jack', 'kate'].map(as))
const before = { ethers: await stat('ethers'), kills: await stat('kills'), missiles: await stat('missiles') }
const st = await createGame(jack, 'public', 'Ether 7', 'Jack')
await enterGame(kate, st, 'Kate')
check((await stat('ethers')) === before.ethers + 1, 'creating an ether counts one')
await Promise.all([fire(jack, st, 12, MAX_MISSILE - 1), fire(kate, st, 13, MAX_MISSILE - 1)])
check((await stat('missiles')) === before.missiles + 2, 'two missiles fired at the same moment count two')
const someMissile = Object.keys((await owner(`missiles/${st}`)) || {})[0]
const fake = (u, name, val) => u.update({ [`zigbeeWarsAdmin/stats/${name}`]: val })
await denied('bumping the missile counter without a missile', () => fake(kate, 'missiles', { n: kate.INCREMENT, g: st, k: 'nope' }))
await denied('bumping it by citing an old missile', () => fake(kate, 'missiles', { n: kate.INCREMENT, g: st, k: someMissile }))
await denied('bumping it by 1,000', async () => {
  const k = kate.newKey('x')
  await kate.update({
    [`missiles/${st}/${k}`]: { by: 'kate', slot: 13, at: kate.TIMESTAMP },
    [`mag/${st}/kate`]: { n: 0, t: kate.TIMESTAMP, k },
    ['zigbeeWarsAdmin/stats/missiles']: { n: (await stat('missiles')) + 1000, g: st, k }
  })
})
await denied('bumping the ether counter by citing an existing ether', () => fake(kate, 'ethers', { n: kate.INCREMENT, g: st }))
await denied('bumping the kill counter without a kill', () => fake(kate, 'kills', { n: kate.INCREMENT, g: st, k: 'nope' }))
await denied('a made-up statistic', () => fake(kate, 'highscore', { n: kate.INCREMENT, g: st }))
await denied('junk next to the counter', () => fake(kate, 'missiles', { n: kate.INCREMENT, g: st, k: someMissile, spam: 'x' }))
await denied('a non-admin resets the counters', () => resetStats(kate))
await allowed('Kate is blown up', () => die(kate, st, 'jack', 'Jack', 'Kate', 13))
check((await stat('kills')) === before.kills + 1, 'a kill counts one')
check(typeof (await kate.get('zigbeeWarsAdmin/stats')) === 'object', 'everyone can read the statistics')

console.log('Etherverse administration')
await owner('zigbeeWarsAdmin', 'PATCH', await adminRecord('test-password', 1000)) // merge: keep the statistics
globalThis.document = { cookie: '' } // admin.js keeps a cookie; Node has none
globalThis.location = { protocol: 'http:' }
const dave = await as('dave')
const e1 = await createGame(alice, 'public', 'Ether 8', 'Alice')
await enterGame(bob, e1, 'Bob')
const e2 = await createGame(carol, 'private', null, 'Carol')
// Bob's browser marks him offline when it disconnects (like GameView does).
bob.whileConnected(`games/${e1}/players/bob/online`, true, false)
await sleep(300)
await denied('a non-admin lists all ethers', () => mallory.get('games'))
await denied('a non-admin reads the admin key', () => mallory.get('zigbeeWarsAdmin/key'))
await denied('a non-admin nukes an ether', () => nukeEther(mallory, e1))
await denied('a non-admin wipes the etherverse', () => wipeEtherverse(mallory))
try {
  await adminLogin(mallory, 'emberNever', '/zw/')
  check(false, 'a wrong password logs in')
} catch (e) {
  check(e.message === 'Wrong password.', `a wrong password is refused: "${e.message}"`)
}
await denied('a forged session without the right proof', () =>
  mallory.update({ ['zigbeeWarsAdmin/sessions/mallory']: { proof: 'guess', at: mallory.TIMESTAMP } }))
await denied('a forged session with a missing proof', () =>
  mallory.update({ ['zigbeeWarsAdmin/sessions/mallory']: { at: mallory.TIMESTAMP } }))
await allowed('the right password logs in', () => adminLogin(dave, 'test-password', '/zw/'))
check(await isAdmin(dave), 'the admin is recognized')
await denied('the admin can\'t read the key either', () => dave.get('zigbeeWarsAdmin/key'))
await denied('someone reads the admin\'s session (and its proof)', () => mallory.get('zigbeeWarsAdmin/sessions/dave'))
await denied('someone takes over the admin\'s session', () => mallory.update({ ['zigbeeWarsAdmin/sessions/dave']: null }))
await denied('the admin edits an ether\'s host', () => dave.update({ [`games/${e1}/meta/host`]: 'dave' }))
await allowed('the admin renames a public ether (lobby included)', () => renameEther(dave, e1, 'The Thunderdome'))
check((await dave.get(`games/${e1}/meta/name`)) === 'The Thunderdome' && (await dave.get(`lobby/${e1}/name`)) === 'The Thunderdome',
  'the new name is in the ether and in the lobby')
await allowed('a player still updates the lobby entry after the rename', () => enterGame(carol, e1, 'Carol'))
await allowed('the admin names a private ether', () => renameEther(dave, e2, 'Secret lair'))
await denied('the admin gives the lobby a name that isn\'t the ether\'s', () => dave.update({ [`lobby/${e1}/name`]: 'Something else' }))
await denied('the admin renames to a 1,000-character name', () => renameEther(dave, e1, 'x'.repeat(1000)))
await denied('a non-admin renames an ether', () => renameEther(mallory, e1, 'Pwned'))
let named
await allowed('the admin opens an ether with a name of their own', async () => (named = await createGame(dave, 'public', 'Gods only', 'Dave')))
check((await dave.get(`lobby/${named}/name`)) === 'Gods only', 'and it is listed under that name')
check(Object.keys((await dave.get('games')) || {}).includes(e2), 'the admin sees private ethers too')
await allowed('the admin nukes an ether', () => nukeEther(dave, e1))
check((await dave.get(`games/${e1}`)) === null && (await dave.get(`lobby/${e1}`)) === null, 'the ether and its lobby entry are gone')
await bob.close() // Bob's tab closes after his ether was nuked
await sleep(500)
check((await owner(`games/${e1}`)) === null, 'Bob\'s goodbye ("offline") doesn\'t leave a ghost of the nuked ether')
await allowed('the admin wipes the etherverse', () => wipeEtherverse(dave))
check((await owner('zigbeeWarsAdmin/stats/missiles/n')) > 0, 'the statistics survive the wipe')
await allowed('the admin resets the counters', () => resetStats(dave))
check((await owner('zigbeeWarsAdmin/stats/missiles/n')) === 0 && (await owner('zigbeeWarsAdmin/stats/ethers/n')) === 0, 'the counters are back to zero')
await denied('the admin sets a counter to 1,000,000', () => dave.update({ ['zigbeeWarsAdmin/stats/kills']: { n: 1000000 } }))
const left2 = Object.keys((await owner('')) || {})
check(left2.length === 1 && left2[0] === 'zigbeeWarsAdmin', `only zigbeeWarsAdmin is left (${left2.join(', ')})`)
await owner('zigbeeWarsAdmin/sessions/dave/at', 'PUT', Date.now() - 6 * 3600 * 1000 - 1000)
const e3 = await createGame(alice, 'public', 'Ether 9', 'Alice')
await denied('6 hours later, the admin login has expired', () => nukeEther(dave, e3))
const eve = await as('eve')
await enterGame(eve, e3, 'Eve')
eve.whileConnected(`games/${e3}/players/eve/online`, true, false)
await sleep(300)
await eve.close()
await sleep(500)
check((await owner(`games/${e3}/players/eve/online`)) === false, 'control: in a living ether, the same goodbye does land')

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
