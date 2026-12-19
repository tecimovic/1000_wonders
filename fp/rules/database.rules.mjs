// The Firebase Realtime Database rules of Virtual Fire Pit, as code. Generates
// fp/database.rules.json (never edit that by hand): `npm run build:fp-rules`.
// The numbers come from fp/src/config.js and the look lists from
// fp/src/looks.js, the same places the game reads them.
//
// Firebase gotcha (learned in Zigbee Wars): a type error fails the WHOLE
// expression, even the other side of an ||, hence the isNumber() guards.

import {
  X_MAX, Z_MIN, Z_MAX, NAME_MAX, STALE_MS, FIRE_KEEP_MS, THROW_COOLDOWN_MS, DRUNK_KEEP_MS, DRINK_COOLDOWN_MS
} from '../src/config.js'
import { FACES, SKINS, HAIRS, PATTERNS } from '../src/looks.js'
import { DRINKS } from '../src/drinks.js'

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
      }
    }
  }
}

// `d` (a rules expression for a stored time) is older than keepMs (+ a minute).
function old(d, keepMs) {
  return `${d}.isNumber() && ${d}.val() < now - ${keepMs + 60 * 1000}`
}
