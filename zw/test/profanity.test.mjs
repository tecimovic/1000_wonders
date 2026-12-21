// node zw/test/profanity.test.mjs: the player-name filter, on names it must
// stop and names it must leave alone.
import { isProfane } from '../src/profanity.js'

const bad = ['fuck', 'FUCK', 'F u c k', 'f.u.c.k', 'fuuuuck', 'Fück', '$h1t', 'xXfuckerXx', 'BigDick', 'big ass', 'B1g 4ss',
  'kurva', 'pička', 'Jebem ti', 'C0ck', 'kys', 'KYS', 'k y s', 'KillYourself', 'kill your self', 'K1ll y0urs3lf',
  'go kys now', 'neck yourself', 'Loser', 'u r a loser', 'Stupid Bob', 'idiot', 'Fatso', 'retard3d', 'n1gger',
  'Hitler Youth', 'Sieg Heil', 'white power', 'gas the', 'Subhuman', 'Nobody loves you', 'everyone hates you',
  'drink bleach', 'kkk', 'Ugly', 'xX_Moron_Xx', 'buzi', 'hülye']
const good = ['Alice', 'Bob', 'Player 7', 'Cassidy', 'Dickens', 'Hancock', 'Scunthorpe', 'Grape Ape', 'Cucumber',
  'Titanic', 'Analyst Nigel', 'Skyscraper', 'Montenegro', 'Killer Bee', 'Kill Bill', 'Die Hard', 'Straffer 1.0',
  'Hateful Eight Fan', 'Zigbee Lord', 'Dummy Node', 'Sky Walker', 'Keys', 'Kyser', 'Cyclone', 'Gay Paree',
  'Mesh Router', 'Coordinator', 'Homo Sapiens', 'Ugolino', 'Diesel', 'Timotej', 'Gábor', 'Ljubljana']

let failed = 0
for (const n of bad) if (!isProfane(n)) { failed++; console.log(`  MISSED  ${n}`) }
for (const n of good) if (isProfane(n)) { failed++; console.log(`  WRONGLY STOPPED  ${n}`) }
console.log(failed ? `${failed} failed` : `all ${bad.length + good.length} passed`)
process.exit(failed ? 1 : 0)
