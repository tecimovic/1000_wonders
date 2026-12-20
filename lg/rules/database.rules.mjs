// The Firebase Realtime Database rules of the World of 1000 Wonders map
// (project lg-world), as code. Generates lg/database.rules.json (never edit
// that by hand): `npm run build:lg-rules`. The limits come from
// lg/src/places.js, which also documents the data layout.
//
// Firebase gotcha (learned in Zigbee Wars): a type error fails the WHOLE
// expression, hence the isNumber()/isString() guards.
import {
  DIMENSIONS, NAME_MAX, FEATURES_MAX, FEATURE_MAX, WHO_MAX, TYPE_MAX, COORD_MAX, Y_MIN, Y_MAX, POST_COOLDOWN_MS
} from '../src/places.js'

const str = (min, max) =>
  `newData.isString() && newData.val().length >= ${min} && newData.val().length <= ${max}`
const int = (min, max) =>
  `newData.isNumber() && newData.val() >= ${min} && newData.val() <= ${max} && newData.val() % 1 === 0`
const no = { '.validate': false }

export function buildRules() {
  // The new data's root, seen from places/$dim/$id.
  const NR = 'newData.parent().parent().parent()'
  const allowed = "root.child('allow').child(auth.uid).exists()"
  return {
    rules: {
      places: {
        // The map is public: anyone may read it, signed in or not.
        '.read': true,
        $dim: {
          $id: {
            // Only new places, only by someone on the allow-list. Editing and
            // deleting are for the owner (console, or ./p lg upload).
            '.write': `auth != null && ${allowed} && !data.exists() && newData.exists()`,
            '.validate': [
              `$dim.matches(/^(${DIMENSIONS.join('|')})$/)`,
              "newData.hasChildren(['name', 'x', 'y', 'z', 'type', 'by', 'who', 'at'])",
              // ...in the same write as the poster's cooldown stamp.
              `${NR}.child('last').child(auth.uid).val() === now`
            ].join(' && '),
            name: { '.validate': `${str(1, NAME_MAX)} && newData.val().matches(/[^ ]/)` },
            x: { '.validate': int(-COORD_MAX, COORD_MAX) },
            y: { '.validate': int(Y_MIN, Y_MAX) },
            z: { '.validate': int(-COORD_MAX, COORD_MAX) },
            // One of meta/types (a type with . # $ [ ] or / fails the lookup: refused).
            type: { '.validate': `${str(1, TYPE_MAX)} && root.child('meta').child('types').child(newData.val()).exists()` },
            features: {
              $i: { '.validate': `$i.matches(/^[0-${FEATURES_MAX - 1}]$/) && ${str(1, FEATURE_MAX)}` }
            },
            by: { '.validate': 'newData.val() === auth.uid' },
            who: { '.validate': str(1, WHO_MAX) },
            at: { '.validate': 'newData.val() === now' },
            $other: no
          }
        }
      },
      meta: {
        // The types: read by the mod; written only by the owner (deploy).
        '.read': true
      },
      allow: {
        // Written only by the owner (./p lg allow). You may see whether you're on it.
        $uid: { '.read': 'auth != null && auth.uid === $uid' }
      },
      last: {
        $uid: {
          '.write': 'auth != null && auth.uid === $uid && newData.exists()',
          '.validate': `newData.isNumber() && newData.val() === now && (!data.exists() || (data.isNumber() && data.val() <= now - ${POST_COOLDOWN_MS}))`
        }
      }
    }
  }
}
