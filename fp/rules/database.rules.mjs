// The Firebase Realtime Database rules of Virtual Fire Pit, as code. Generates
// fp/database.rules.json (never edit that by hand): `npm run build:fp-rules`.
// The numbers come from fp/src/config.js and the look lists from
// fp/src/looks.js, the same places the game reads them.
//
// Firebase gotcha (learned in Zigbee Wars): a type error fails the WHOLE
// expression, even the other side of an ||, hence the isNumber() guards.

import { X_MAX, Z_MIN, Z_MAX, NAME_MAX, STALE_MS } from '../src/config.js'
import { FACES, SKINS, HAIRS, PATTERNS } from '../src/looks.js'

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
          $other: no
        }
      }
    }
  }
}
