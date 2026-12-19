// The Firebase Realtime Database rules of Greg's Virtual Fire Pit, as code. Generates
// fp/database.rules.json (never edit that by hand): `npm run build:fp-rules`.
// The numbers come from fp/src/config.js and the look lists from
// fp/src/looks.js, the same places the game reads them.
//
// Firebase gotcha (learned in Zigbee Wars): a type error fails the WHOLE
// expression, even the other side of an ||, hence the isNumber() guards.

import {
  X_MAX, Z_MIN, Z_MAX, NAME_MAX, STALE_MS, FIRE_KEEP_MS, THROW_COOLDOWN_MS, DRUNK_KEEP_MS, DRINK_COOLDOWN_MS, CIGAR_MS
} from '../src/config.js'
import { FACES, SKINS, HAIRS, PATTERNS } from '../src/looks.js'
import { DRINKS } from '../src/drinks.js'
import { GREETINGS } from '../src/greetings.js'

// The new data's root, seen from stats/$name.
const NR = 'newData.parent().parent()'
const str = (min, max) =>
  `newData.isString() && newData.val().length >= ${min} && newData.val().length <= ${max}`
const int = (min, max) =>
  `newData.isNumber() && newData.val() >= ${min} && newData.val() <= ${max} && newData.val() % 1 === 0`
const num = (min, max) => `newData.isNumber() && newData.val() >= ${min} && newData.val() <= ${max}`
const index = (list) => ({ '.validate': int(0, list.length - 1) })
const color = { '.validate': "newData.isString() && newData.val().matches(/^#[0-9a-f]{6}$/)" }
const no = { '.validate': false } // for $other: nothing else may be stored

export function buildRules() {
  const seen = "data.child('seen')"
  const ghost = `${seen}.isNumber() && ${seen}.val() < now - ${STALE_MS}`
  return {
    rules: {
      men: {
        '.read': 'auth != null',
        $uid: {
          // Yourself; or removing a ghost (no heartbeat for STALE_MS).
          '.write': `auth != null && (auth.uid === $uid || (!newData.exists() && ${ghost}))`,
          '.validate': "newData.hasChildren(['name', 'look', 'x', 'z', 'seen'])",
          name: { '.validate': str(1, NAME_MAX) },
          look: {
            '.validate': "newData.hasChildren(['face', 'skin', 'hair', 'pattern', 'shirt', 'pants', 'hat'])",
            face: index(FACES),
            skin: index(SKINS),
            hair: index(HAIRS),
            pattern: index(PATTERNS),
            shirt: color,
            pants: color,
            hat: color,
            $other: no
          },
          x: { '.validate': num(-X_MAX, X_MAX) },
          z: { '.validate': num(Z_MIN, Z_MAX) },
          seen: { '.validate': 'newData.isNumber() && newData.val() === now' },
          carry: { '.validate': "newData.isString() && (newData.val() === 'box' || newData.val() === 'water')" },
          // His last greeting: to a uid (any: he may greet a man who just
          // left), a line that exists, at the server's time.
          greet: {
            '.validate': "newData.hasChildren(['to', 'g', 'at'])",
            to: { '.validate': str(1, 128) },
            g: { '.validate': int(0, GREETINGS.length - 1) },
            at: { '.validate': 'newData.isNumber() && newData.val() === now' },
            $other: no
          },
          // When he lit his cigar: still burning (not in the future), and
          // not a new one while the old one burns (a rewrite of the same
          // value is fine: that's his record coming back after a blip).
          cigar: {
            '.validate': `newData.isNumber() && newData.val() <= now && newData.val() > now - ${CIGAR_MS} && ` +
              `(!data.exists() || newData.val() === data.val() || (data.isNumber() && data.val() <= now - ${CIGAR_MS}))`
          },
          $other: no
        }
      },
      fire: {
        '.read': 'auth != null',
        throws: {
          $key: {
            // A new throw: by a man at the fire, together with his cooldown
            // stamp (fire/last, whose rule enforces the cooldown). Or the
            // removal of one too old to matter.
            '.write': `auth != null && ((!data.exists() && newData.exists() && root.child('men').child(auth.uid).exists() && ` +
              `newData.parent().parent().child('last').child(auth.uid).val() === now) || ` +
              `(!newData.exists() && ${old("data.child('at')", FIRE_KEEP_MS)}))`,
            '.validate': "newData.hasChildren(['at', 'by'])",
            at: { '.validate': 'newData.isNumber() && newData.val() === now' },
            by: { '.validate': 'newData.isString() && newData.val() === auth.uid' },
            water: { '.validate': 'newData.isBoolean() && newData.val() === true' },
            $other: no
          }
        },
        last: {
          $uid: {
            // Your own, at most once per THROW_COOLDOWN_MS; or removing one
            // too old to matter.
            '.write': `auth != null && ((auth.uid === $uid && newData.exists() && (!data.exists() || ` +
              `(data.isNumber() && data.val() <= now - ${THROW_COOLDOWN_MS}))) || (!newData.exists() && ${old('data', FIRE_KEEP_MS)}))`,
            '.validate': 'newData.isNumber() && newData.val() === now'
          }
        },
        // When the fire was lit: written only together with a throw (your
        // cooldown stamp, written === now), at the server's time.
        started: {
          '.write': "auth != null && newData.parent().child('last').child(auth.uid).val() === now",
          '.validate': 'newData.isNumber() && newData.val() === now'
        },
        $other: no
      },
      booze: {
        '.read': 'auth != null',
        drinks: {
          $key: {
            // A new drink: by a man at the fire, together with his cooldown
            // stamp (booze/last). Or the removal of one too old to matter.
            '.write': `auth != null && ((!data.exists() && newData.exists() && root.child('men').child(auth.uid).exists() && ` +
              `newData.parent().parent().child('last').child(auth.uid).val() === now) || ` +
              `(!newData.exists() && ${old("data.child('at')", DRUNK_KEEP_MS)}))`,
            '.validate': "newData.hasChildren(['at', 'by', 'd'])",
            at: { '.validate': 'newData.isNumber() && newData.val() === now' },
            by: { '.validate': 'newData.isString() && newData.val() === auth.uid' },
            d: { '.validate': int(0, DRINKS.length - 1) },
            $other: no
          }
        },
        last: {
          $uid: {
            '.write': `auth != null && ((auth.uid === $uid && newData.exists() && (!data.exists() || ` +
              `(data.isNumber() && data.val() <= now - ${DRINK_COOLDOWN_MS}))) || (!newData.exists() && ${old('data', DRUNK_KEEP_MS)}))`,
            '.validate': 'newData.isNumber() && newData.val() === now'
          }
        },
        $other: no
      },
      // Counters that only grow, by exactly 1, in the same write as a real
      // event of yours, happening now (so they can't be pumped up faster than
      // you can really drink).
      stats: {
        '.read': 'auth != null',
        $name: {
          '.write': 'auth != null && newData.exists()', // never deleted
          '.validate': "newData.child('n').isNumber() && " +
            "((data.child('n').isNumber() && newData.child('n').val() === data.child('n').val() + 1) || " +
            "(!data.child('n').exists() && newData.child('n').val() === 1)) && (" +
            // joins: a man who wasn't there, written now
            `($name === 'joins' && !root.child('men').child(auth.uid).exists() && ${NR}.child('men').child(auth.uid).child('seen').val() === now) || ` +
            // cigars: his cigar, lit now
            `($name === 'cigars' && ${NR}.child('men').child(auth.uid).child('cigar').val() === now && root.child('men').child(auth.uid).child('cigar').val() !== now) || ` +
            `(newData.child('k').isString() && (` +
            `($name === 'drinks' && ${event('booze', 'drinks')}) || ` +
            `($name === 'boxes' && ${event('fire', 'throws')} && !${NR}.child('fire').child('throws').child(newData.child('k').val()).child('water').exists()) || ` +
            `($name === 'buckets' && ${event('fire', 'throws')} && ${NR}.child('fire').child('throws').child(newData.child('k').val()).child('water').val() === true))))`,
          n: { '.validate': 'newData.isNumber()' },
          k: { '.validate': str(1, 40) },
          $other: no
        }
      }
    }
  }
}

// The event that stats/$name/k points at (root/<events>/<k>): yours, written now.
function event(root, events) {
  const e = `${NR}.child('${root}').child('${events}').child(newData.child('k').val())`
  return `(${e}.child('by').val() === auth.uid && ${e}.child('at').val() === now)`
}

// `d` (a rules expression for a stored time) is older than keepMs (+ a minute).
function old(d, keepMs) {
  return `${d}.isNumber() && ${d}.val() < now - ${keepMs + 60 * 1000}`
}
