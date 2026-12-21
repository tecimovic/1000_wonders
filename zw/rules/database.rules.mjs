// The Firebase Realtime Database rules of Zigbee Wars, as code. Generates
// zw/database.rules.json (never edit that by hand): run `npm run
// build:zw-rules`. The rules tests and ./p deploy run it first, too.
//
// Why code: the numbers (magazine size, reload rate, player cap, name
// lengths, ...) come from zw/src/config.js, the same place the game reads
// them, and some checks must be spelled out once per seat (rules have no
// loops or numChildren()), which is better written as a loop here.
//
// Two Firebase gotchas to keep in mind (see AGENTS.md): a type error fails
// the WHOLE expression, even the other side of an ||; and a disconnect
// handler is checked path by path, not as one write.

import {
  MAX_MISSILE, MISSILE_RELOAD_RATE, RELOAD_SLACK, MAX_PLAYERS, FIRST_CHANNEL, LAST_CHANNEL,
  NAME_MAX, PLAYER_NAME_MAX, ADMIN_MS, KILL_FEED_KEEP_MS, ETHER_NAME_PATTERN
} from '../src/config.js'

const SEATS = Array.from({ length: MAX_PLAYERS }, (_, i) => i + 1)

// ── Building blocks ────────────────────────────────────────────────────────
const signedIn = 'auth != null'

// An admin: a login session (zigbeeWarsAdmin/sessions/<uid>) younger than
// ADMIN_MS. The isNumber() guard matters: without a session, `null > n` is a
// type error, which would fail the whole expression it's part of.
const adminAt = "root.child('zigbeeWarsAdmin').child('sessions').child(auth.uid).child('at')"
const isAdmin = `${adminAt}.isNumber() && ${adminAt}.val() > now - ${ADMIN_MS}`
const adminDeletes = `${signedIn} && !newData.exists() && ${isAdmin}`

const str = (min, max) =>
  `newData.isString() && newData.val().length >= ${min} && newData.val().length <= ${max}`
const shortStr = (max) => `newData.isString() && newData.val().length <= ${max}`
const int = (min, max) =>
  `newData.isNumber() && newData.val() >= ${min} && newData.val() <= ${max} && newData.val() % 1 === 0`
const channel = int(FIRST_CHANNEL, LAST_CHANNEL)
const no = { '.validate': false } // for $other: nothing else may be stored

// `base` is an ether (games/<id>) as a rules expression. Deleting it is the
// job of the last player still online: every seat must be empty, yours, or
// held by a player whose `online` is false. (`+ ''`: no child(null) errors.)
function lastOneOut(base) {
  const seat = (n) => `${base}.child('seats').child('${n}')`
  const seats = SEATS.map(
    (n) =>
      `(!${seat(n)}.exists() || ${seat(n)}.val() === auth.uid || ` +
      `${base}.child('players').child(${seat(n)}.val() + '').child('online').val() === false)`
  )
  return (
    `${signedIn} && !newData.exists() && ${base}.child('meta').child('keep').val() !== true && ` +
    `${base}.child('players').child(auth.uid).exists() && ${seats.join(' && ')}`
  )
}
const ether = "root.child('games').child($g)"
// Leftovers of an ether that's gone (or going, in this very write) may be
// deleted by anyone.
const etherGone = `${signedIn} && !newData.exists() && !newData.parent().parent().child('games').child($g).child('meta').exists()`
const either = (...xs) => xs.map((x) => `(${x})`).join(' || ')

// Is the writer a player of ether $g, before or after this write (joining)?
const playerOf = (gamesBefore, gamesAfter) =>
  `(${gamesBefore}.child('players').child(auth.uid).exists() || ${gamesAfter}.child('players').child(auth.uid).exists())`
// For ships/$g/$uid and mag/$g/$uid: a player of the ether tidies away the
// record of someone who's no longer in it (an evicted ghost).
const tidyGone = (up) =>
  `${signedIn} && !newData.exists() && !newData${up}.child('games').child($g).child('players').child($uid).exists() && ` +
  playerOf(ether, `newData${up}.child('games').child($g)`)

// Seat numbers as a regex: /^(1|2|...|32)$/.
const seatKey = `/^(${SEATS.join('|')})$/`

// An ether's name: "Ether N", unless an admin writes it (see config.js).
const etherName = `${str(1, NAME_MAX)} && (newData.val().matches(/${ETHER_NAME_PATTERN}/) || (${isAdmin}))`
// An admin renames an ether that exists.
const adminRenames = (meta) => `${signedIn} && ${isAdmin} && ${meta}.exists() && newData.exists()`

// ── The rules ──────────────────────────────────────────────────────────────
export function buildRules() {
  // Statistics: n goes up by exactly 1, in the same write as the event, and
  // g/k point at it (see game.js). Only an admin may reset n to 0.
  const NR = 'newData.parent().parent().parent()'
  const g = "newData.child('g').val()"
  const k = "newData.child('k').val()"
  const plusOne =
    "((data.child('n').isNumber() && newData.child('n').val() === data.child('n').val() + 1) || " +
    "(!data.child('n').exists() && newData.child('n').val() === 1))"
  const realEvent =
    `(newData.child('g').isString() && (` +
    `($name === 'ethers' && !root.child('games').child(${g}).child('meta').exists() && ${NR}.child('games').child(${g}).child('meta').child('host').val() === auth.uid) || ` +
    `(newData.child('k').isString() && (` +
    `($name === 'missiles' && ${NR}.child('missiles').child(${g}).child(${k}).child('by').val() === auth.uid && ${NR}.child('missiles').child(${g}).child(${k}).child('at').val() === now) || ` +
    `($name === 'kills' && ${NR}.child('games').child(${g}).child('kills').child(${k}).child('victim').val() === auth.uid && ${NR}.child('games').child(${g}).child('kills').child(${k}).child('at').val() === now)))))`

  return {
    rules: {
      games: {
        '.read': `${signedIn} && ${isAdmin}`,
        '.write': adminDeletes,
        $g: {
          '.write': either(adminDeletes, lastOneOut('data')),
          '.read': signedIn,
          meta: {
            '.write': `${signedIn} && !data.exists() && newData.child('host').val() === auth.uid`,
            '.validate': "newData.hasChildren(['visibility', 'host', 'hostName', 'createdAt'])",
            visibility: { '.validate': "newData.val() === 'public' || newData.val() === 'private'" },
            name: { '.write': adminRenames('data.parent()'), '.validate': etherName },
            host: { '.validate': 'newData.val() === auth.uid' },
            hostName: { '.validate': str(1, PLAYER_NAME_MAX) },
            createdAt: { '.validate': 'newData.isNumber()' },
            keep: { '.validate': 'newData.isBoolean()' },
            $other: no
          },
          state: {
            '.write': `${signedIn} && (data.parent().child('players').child(auth.uid).exists() || newData.parent().child('players').child(auth.uid).exists())`,
            // playing → over (the last one standing waits for challengers) →
            // playing again (someone joined or respawned).
            '.validate':
              "newData.hasChild('status') && ((!data.exists() && newData.child('status').val() === 'playing') || " +
              "(data.child('status').val() === 'playing' && newData.child('status').val() === 'over') || " +
              "(data.child('status').val() === 'over' && newData.child('status').val() === 'playing'))",
            status: { '.validate': "newData.val() === 'playing' || newData.val() === 'over'" },
            winner: {
              '.validate':
                "newData.isString() && newData.parent().child('status').val() === 'over' && " +
                "newData.parent().parent().child('players').child(newData.val()).child('alive').val() === true"
            },
            $other: no
          },
          players: {
            $uid: {
              // Your own entry; or clearing out a ghost (a player who went
              // offline) as a player of this ether, e.g. while joining.
              '.write': either(
                `${signedIn} && auth.uid === $uid`,
                `${signedIn} && data.exists() && !newData.exists() && data.child('online').val() === false && ` +
                  playerOf('data.parent().parent()', 'newData.parent().parent()')
              ),
              '.validate':
                "newData.hasChildren(['name', 'joinedAt', 'alive', 'seat']) && " +
                "newData.parent().parent().child('seats').child(newData.child('seat').val() + '').val() === $uid && " +
                "(data.exists() || newData.child('alive').val() === true)",
              name: { '.validate': str(1, PLAYER_NAME_MAX) },
              joinedAt: { '.validate': 'newData.isNumber()' },
              // Dead players may respawn: no restrictions on flying again.
              alive: { '.validate': 'newData.isBoolean()' },
              online: { '.validate': 'newData.isBoolean()' },
              seat: { '.validate': `${int(1, MAX_PLAYERS)} && (!data.exists() || data.val() === newData.val())` },
              $other: no
            }
          },
          kills: {
            $k: {
              // Only the victim records a kill, as they die. Any player may
              // prune kills older than KILL_FEED_KEEP_MS.
              '.write': either(
                `${signedIn} && !data.exists() && newData.child('victim').val() === auth.uid && ` +
                  "root.child('games').child($g).child('players').child(auth.uid).child('alive').val() === true && " +
                  "newData.parent().parent().child('players').child(auth.uid).child('alive').val() === false",
                `${signedIn} && data.exists() && !newData.exists() && data.child('at').isNumber() && ` +
                  `data.child('at').val() < now - ${KILL_FEED_KEEP_MS} && ${ether}.child('players').child(auth.uid).exists()`
              ),
              '.validate': "newData.hasChildren(['by', 'byName', 'victim', 'victimName', 'slot', 'at'])",
              by: { '.validate': shortStr(128) },
              byName: { '.validate': str(1, PLAYER_NAME_MAX) },
              victim: { '.validate': 'newData.val() === auth.uid' },
              victimName: { '.validate': str(1, PLAYER_NAME_MAX) },
              slot: { '.validate': channel },
              at: { '.validate': 'newData.val() === now' },
              $other: no
            }
          },
          // MAX_PLAYERS seats: joining claims a free one, so the cap holds. A
          // seat whose player is gone after this write (an evicted ghost) may
          // be freed or taken over by a player of the ether.
          seats: {
            $n: {
              '.write':
                `${signedIn} && (data.exists() ? ((data.val() === auth.uid && !newData.exists()) || ` +
                `(!newData.parent().parent().child('players').child(data.val()).exists() && ` +
                `${playerOf('data.parent().parent()', 'newData.parent().parent()')})) : newData.val() === auth.uid)`,
              '.validate':
                `$n.matches(${seatKey}) && newData.val() === auth.uid && ` +
                "newData.parent().parent().child('players').child(auth.uid).child('seat').val() + '' === $n"
            }
          },
          $other: no
        }
      },
      missiles: {
        '.write': adminDeletes,
        $g: {
          '.write': either(adminDeletes, lastOneOut(ether), etherGone),
          '.read': signedIn,
          $k: {
            '.write':
              `${signedIn} && (data.exists() ? (!newData.exists() && (data.child('by').val() === auth.uid || data.child('at').val() < now - 60000)) : ` +
              "(newData.child('by').val() === auth.uid && root.child('games').child($g).child('players').child(auth.uid).child('alive').val() === true && " +
              "root.child('games').child($g).child('state').child('status').val() === 'playing'))",
            // Exactly one missile per write: it must come with your magazine
            // record (mag/<g>/<uid>), stamped now and naming this missile.
            '.validate':
              "newData.hasChildren(['by', 'slot', 'at']) && " +
              "newData.parent().parent().parent().child('mag').child($g).child(auth.uid).child('t').val() === now && " +
              "newData.parent().parent().parent().child('mag').child($g).child(auth.uid).child('k').val() === $k",
            by: { '.validate': 'newData.val() === auth.uid' },
            slot: { '.validate': channel },
            at: { '.validate': 'newData.val() === now' },
            $other: no
          }
        }
      },
      // The magazine after your last shot: at most MAX_MISSILE - 1 left (you
      // just fired one), and no more than reloading every
      // MISSILE_RELOAD_RATE ms since your previous shot allows.
      mag: {
        '.write': adminDeletes,
        $g: {
          '.write': either(adminDeletes, lastOneOut(ether), etherGone),
          $uid: {
            '.write': either(`${signedIn} && auth.uid === $uid`, tidyGone('.parent().parent().parent()')),
            '.validate':
              "newData.hasChildren(['n', 't', 'k']) && newData.child('t').val() === now && " +
              `newData.child('n').val() >= 0 && newData.child('n').val() <= ${MAX_MISSILE - 1} && ` +
              `(!data.exists() || newData.child('n').val() <= data.child('n').val() + (now - data.child('t').val()) / ${MISSILE_RELOAD_RATE} - ${1 - RELOAD_SLACK})`,
            n: { '.validate': 'newData.isNumber() && newData.val() % 1 === 0' },
            t: { '.validate': 'newData.isNumber()' },
            k: { '.validate': shortStr(40) },
            $other: no
          }
        }
      },
      lobby: {
        '.write': adminDeletes,
        '.read': signedIn,
        $g: {
          '.write': either(
            `${signedIn} && (root.child('games').child($g).child('players').child(auth.uid).exists() || newData.parent().parent().child('games').child($g).child('players').child(auth.uid).exists())`,
            adminDeletes,
            etherGone
          ),
          '.validate': "newData.hasChildren(['name', 'hostName', 'host', 'createdAt', 'count', 'status'])",
          // Always the ether's own name (so only an admin can choose one).
          name: {
            '.write': adminRenames('data.parent()'),
            '.validate': `${str(1, NAME_MAX)} && newData.val() === newData.parent().parent().parent().child('games').child($g).child('meta').child('name').val()`
          },
          hostName: { '.validate': str(1, PLAYER_NAME_MAX) },
          host: { '.validate': shortStr(128) },
          createdAt: { '.validate': 'newData.isNumber()' },
          count: {
            '.validate': `newData.isNumber() && newData.val() >= 0 && newData.val() < ${MAX_PLAYERS} && (newData.val() >= 1 || newData.parent().child('keep').val() === true)`
          },
          status: { '.validate': "newData.val() === 'playing' || newData.val() === 'over'" },
          keep: { '.validate': 'newData.isBoolean()' },
          $other: no
        }
      },
      // Ship positions: only their owner can read them.
      ships: {
        '.write': adminDeletes,
        $g: {
          '.write': either(adminDeletes, lastOneOut(ether), etherGone),
          $uid: {
            '.read': `${signedIn} && auth.uid === $uid`,
            '.write': either(`${signedIn} && auth.uid === $uid`, tidyGone('.parent().parent().parent()')),
            '.validate': channel
          }
        }
      },
      online: {
        '.write': adminDeletes,
        '.read': signedIn,
        $uid: {
          '.write': `${signedIn} && auth.uid === $uid`,
          '.validate': "newData.hasChildren(['name'])",
          name: { '.validate': str(1, PLAYER_NAME_MAX) },
          $other: no
        }
      },
      zigbeeWarsAdmin: {
        public: { '.read': signedIn },
        // `key` (the password's hash) has no rules: nobody can read or write
        // it, but the rules below can compare against it.
        sessions: {
          $uid: {
            '.read': `${signedIn} && auth.uid === $uid`,
            '.write': `${signedIn} && auth.uid === $uid`,
            '.validate': "newData.hasChildren(['proof', 'at']) && newData.child('proof').val() === root.child('zigbeeWarsAdmin').child('key').val()",
            proof: { '.validate': 'newData.isString()' },
            at: { '.validate': 'newData.val() === now' },
            $other: no
          }
        },
        stats: {
          '.read': signedIn,
          $name: {
            '.write': signedIn,
            '.validate':
              "($name === 'ethers' || $name === 'kills' || $name === 'missiles') && newData.child('n').isNumber() && " +
              `((${isAdmin}) && newData.child('n').val() === 0 || ${plusOne} && ${realEvent})`,
            n: { '.validate': 'newData.isNumber()' },
            g: { '.validate': shortStr(40) },
            k: { '.validate': shortStr(40) },
            $other: no
          }
        }
      }
    }
  }
}
