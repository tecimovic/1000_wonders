// node fp/test/profanity.test.mjs: the name filter, on names it must stop
// and names it must leave alone.
import { isProfane } from '../src/profanity.js'

const bad = ['fuck', 'FUCK', 'F u c k', 'f.u.c.k', 'fuuuuck', 'Fück', 'phuck', '$h1t', 'xXfuckerXx', 'BigDick',
  'big ass', 'Big_Ass', 'B1g 4ss', 'shithead', 'Mr Asshole', 'kurva', 'pička', 'Jebem ti', 'tits', 'C0ck', 'Assss']
const good = ['Gary', 'Dennis', 'Cassidy', 'Dickens', 'Hancock', 'Scunthorpe', 'Grape Ape', 'Canal Joe', 'Cucumber',
  'Classic Rolf', 'Bassist Keith', 'Grassy Doug', 'Titanic', 'Peacock', 'Shiitake Sam', 'Analyst Nigel', 'Uncle Bob',
  'Lars 1987', 'Glasses', 'Associate', 'Therapist', 'Butters', 'Sussex Barry', 'Spice Girl', 'Matsushita', 'Mr. Pissarro?']

let failed = 0
for (const n of bad) if (!isProfane(n)) { failed++; console.log(`  MISSED  ${n}`) }
for (const n of good) if (isProfane(n)) { failed++; console.log(`  WRONGLY STOPPED  ${n}`) }
console.log(failed ? `${failed} failed` : `all ${bad.length + good.length} passed`)
process.exit(failed ? 1 : 0)
