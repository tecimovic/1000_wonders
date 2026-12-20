// Tests site/database.rules.json with the real counter code
// (site/src/clicks.js), against the Firebase Realtime Database emulator.
// Run: npm run test:site-rules (starts the emulator, runs this, stops it;
// needs Java).
import { connectClicks } from '../src/clicks.js'
import { CLICK_COOLDOWN_MS } from '../src/config.js'
import { APP_NAMES } from '../rules/database.rules.mjs'

const NS = 'demo-site-default-rtdb'
const config = { apiKey: 'demo', projectId: 'demo-site', databaseURL: `http://127.0.0.1:9002?ns=${NS}` }
const as = (uid) => connectClicks({ ...config }, { host: '127.0.0.1', port: 9002, uid })
const owner = async (path) =>
  (await fetch(`http://127.0.0.1:9002/${path}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json()
const anon = async (path) => (await fetch(`http://127.0.0.1:9002/${path}.json?ns=${NS}`)).status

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

const alice = as('alice')
const bob = as('bob')
const mallory = as('mallory')
const [one, two] = APP_NAMES

console.log('Honest clicks')
await allowed(`Alice clicks ${one}`, () => alice.click(one))
check((await owner(`clicks/${one}`)) === 1, `${one} has 1 click`)
await allowed(`Bob clicks ${one} at the same time as...`, () => Promise.all([bob.click(one), mallory.click(two)]))
check((await owner(`clicks/${one}`)) === 2, `${one} has 2 clicks`)
check((await owner(`clicks/${two}`)) === 1, `...Mallory clicks ${two}: 1 click`)
check((await anon('clicks')) === 200, 'anyone may read the counts, signed in or not')
check((await anon('last')) !== 200, 'nobody may read the cooldown stamps')
let seen
const stop = alice.watch((all) => (seen = all))
await sleep(300)
check(seen && seen[one] === 2, 'watch() sees the counts')
stop()

console.log('Attacks')
await denied('Alice clicks again within the cooldown', () => alice.click(one))
await sleep(CLICK_COOLDOWN_MS + 200)
await allowed('...and after it, it counts again', () => alice.click(one))
await sleep(CLICK_COOLDOWN_MS + 200)
const n = await owner(`clicks/${one}`)
await denied('a counter bumped without the cooldown stamp', () => mallory.update({ [`clicks/${one}`]: mallory.INCREMENT }))
await denied('a counter set to a million', () =>
  mallory.update({ [`clicks/${one}`]: 1e6, 'last/mallory': mallory.TIMESTAMP }))
await denied('a counter bumped by 2', () =>
  mallory.update({ [`clicks/${one}`]: n + 2, 'last/mallory': mallory.TIMESTAMP }))
await denied('a counter reset to 0', () => mallory.update({ [`clicks/${one}`]: 0, 'last/mallory': mallory.TIMESTAMP }))
await denied('a counter deleted', () => mallory.update({ [`clicks/${one}`]: null }))
await denied('a counter for an app that doesn\'t exist', () => mallory.click('casino'))
await denied('a text counter', () => mallory.update({ [`clicks/${one}`]: 'lots', 'last/mallory': mallory.TIMESTAMP }))
await denied('a cooldown stamp from the past', () =>
  mallory.update({ [`clicks/${one}`]: mallory.INCREMENT, 'last/mallory': 1000 }))
await denied('someone else\'s cooldown stamp', () =>
  mallory.update({ [`clicks/${one}`]: mallory.INCREMENT, 'last/alice': mallory.TIMESTAMP }))
await denied('a cooldown stamp deleted', () => alice.update({ 'last/alice': null }))
await denied('junk elsewhere', () => mallory.update({ junk: 1 }))
check((await owner(`clicks/${one}`)) === n, `${one} still has ${n} clicks`)

for (const db of [alice, bob, mallory]) await db.close()
console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
