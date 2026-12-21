# Zigbee Wars 2.0: maintenance guide

Read this before changing anything in `zw/`. It records how the game is built,
the patterns the code follows, the traps already stepped in, and how to verify
a change. The *player-facing* description (rules of the game, menu order,
texts) is in the "zw: Zigbee Wars" section of the root `AGENTS.md`; this file
is the engineering side. Keep both up to date with every change.

## 1. The big picture

- A static Vue 3 SPA (served by FTP from platycore.com/zw/) with **no server
  of its own**. All shared state lives in a **Firebase Realtime Database**
  (project `zigbee-wars`, `https://zigbee-wars-default-rtdb.firebaseio.com`),
  with **anonymous auth**: every browser gets a stable `uid`, no login.
- Since there's no game server, **every browser runs the game logic** and
  writes to the database directly. The only referee is
  `zw/database.rules.json`: it decides which writes are possible. Anything a
  cheater could type into the browser console must be refused there.
- Corollary: **every feature is two features**: the client code
  (`src/game.js` + components) and the rules that allow exactly those writes
  (`rules/database.rules.mjs`). They are designed, changed and tested together.
- Words: in the UI a game is an **ether**, a player is a **node**. The code and
  the database still say `game`. Don't rename database paths (it would break
  live data for nothing).

## 2. Files

```
zw/
  index.html, vite.config.js, favicon.svg
  firebase.json           Emulator config (rules file, port 9000). Used by tests and deploy.
  database.rules.json     GENERATED. Never edit by hand.
  rules/database.rules.mjs  The rules as JS: buildRules() returns the rules object.
  scripts/build-rules.mjs   Writes database.rules.json (npm run build:zw-rules).
  scripts/admin-setup.mjs   Makes the zigbeeWarsAdmin {public, key} record from a password.
  test/rules.test.mjs     Emulator tests: real game code vs. real rules.
  doc/zw-maintenance.md   This file.
  src/
    config.js             EVERY number (see §4). Imported by game, components, rules, tests.
    game.js               Data layout (comment at the top) + all game actions.
    admin.js              Admin login (PBKDF2 proof), rename, nuke, wipe, stats reset, STATS labels.
    profanity.js          Player-name filter (isProfane, copied from fp/ and extended with
                          hurtful words) + REJECTIONS. Tested by test/profanity.test.mjs.
    firebaseConfig.js     Public web config (not a secret). Empty databaseURL = local mode.
    playerName.js         zwPlayerName cookie.
    main.js
    App.vue               The menu (and routing: ?ether= → GameView, ?admin → AdminView).
    components/GameView.vue        One ether: channels, ship, magazine, flights, status.
    components/AdminView.vue       Etherverse administration.
    components/ChristmasOverlay.vue  Dec 18 – Jan 2 greeting (pure SVG/CSS).
    net/
      connect.js          Picks firebaseDb or localDb (empty config, or dev ?localdb).
      firebaseDb.js       The db interface on Firebase (also emulator mode for tests).
      localDb.js          The same interface on a SharedWorker (localWorker.js), for
      localWorker.js        offline play: two tabs of one browser play each other.
      tree.js             Shared helpers for the local fake (paths, server values).
```

## 3. The db interface (the seam everything sits on)

`game.js` and `admin.js` never import Firebase. They take a `db` object with:

| Member | Meaning |
|---|---|
| `mode` | `'firebase'` or `'local'` |
| `uid` | this browser's player id |
| `TIMESTAMP` | server time placeholder (Firebase `serverTimestamp()`) |
| `INCREMENT` | server-side +1 (Firebase `increment(1)`) |
| `get(path)` | one-time read |
| `update({path: value, ...})` | **atomic multi-path write**: the main tool |
| `transaction(path, fn)` | compare-and-set on one node (returns `{committed}`) |
| `watch(path, cb)` | live subscription, returns unsubscribe |
| `newKey(path)` | push-style key, generated client-side |
| `whileConnected(path, value)` | set while connected, cleared on disconnect |
| `onDisconnectUpdate(updates)` | multi-path removal/write when the connection drops |
| `close()` | |

Both implementations must stay in sync. If you add a capability (like
`INCREMENT` was), add it to **firebaseDb.js, localDb.js and tree.js**
(the local fake must imitate the server values: `{'.sv':'timestamp'}`,
`{'.sv':{increment:n}}`).

`connectFirebase(config, emulator)` also connects to the emulator with a fake
token for any `uid`: that's how the tests play as Alice, Bob and Mallory.

## 4. Numbers: config.js only

All tunables are in `src/config.js`: `MAX_MISSILE`, `MISSILE_RELOAD_RATE`,
`MISSILE_HIDDEN_MS`, `MISSILE_WARNING_MS`, `RELOAD_SLACK`, `MAX_PLAYERS`,
`ABANDON_MS`, `KILL_FEED_KEEP_MS`, `FIRST_CHANNEL`/`LAST_CHANNEL`, `NAME_MAX`,
`PLAYER_NAME_MAX`, `ADMIN_MS`, and one non-number: `ETHER_NAME_PATTERN`
(the only ether name a non-admin may write, `^Ether [1-9][0-9]*$`; the rules
regex can't use `{n,m}`, so the length comes from `NAME_MAX`).

- `game.js` does `export * from './config.js'`, so components import
  everything game-related from `game.js`.
- UI text derives from them too (`{{ MISSILE_RELOAD_RATE / 1000 }} s`,
  `{{ FIRST_CHANNEL }}–{{ LAST_CHANNEL }}`). Don't write "8 missiles" or
  "0.5 s" into a template.
- The rules generator imports them, so the server enforces the same numbers.
- The tests import them (`MAX_MISSILE - 1`, `sleep(MISSILE_RELOAD_RATE + 100)`).
  Write new tests the same way, never with literal counts. When forging a
  record whose *other* parts must be valid, use a value valid for any config
  (e.g. magazine `n: 0`).
- Proven: with `MAX_MISSILE = 3`, `MISSILE_RELOAD_RATE = 800` the whole suite
  passed unchanged. Repeat that experiment after big test changes.

The user explicitly dislikes constants sprinkled around: keep it this way.

## 5. Data layout and write patterns

The authoritative layout is the comment at the top of `src/game.js`. Update it
with every change. Principles behind it:

1. **Split data by who may write it.** `meta` (creator, once), `state`
   (anyone, constrained transitions), `players/<uid>` (owner, plus ghost
   eviction), `seats/<n>`, `kills` (victim only), `missiles`, `mag/<uid>`,
   `ships/<uid>` (owner only, *and only owner can read*), `lobby`, `online`,
   `zigbeeWarsAdmin`. Rules are per path, so a shape that mixes writers can't
   be protected.
2. **One logical event = one `db.update`.** Joining writes player entry + seat
   (+ ghost evictions) together; firing writes missile + magazine + stats
   counter together; dying writes `alive:false` + kill + counter together.
   The rules can then cross-check the parts with `newData` (the state *after*
   the whole write).
3. **Caps via slots, not counts.** Rules can't count children, so the 32-player
   cap is 32 `seats/<n>` that you claim atomically with your entry. Races are
   resolved by the server refusing a taken seat; the client retries (5 times).
4. **Server time for anything time-checked:** `db.TIMESTAMP`, and rules
   demand `=== now`.
5. **Secrets of position:** `ships/<g>/<uid>` is readable only by its owner,
   so every *target* times incoming missiles itself and reports its own death.
   (Consequence: a cheater can refuse to die. Accepted.)
6. **Statistics ride along with the event** (`bump(db, name, {g, k})` in
   game.js) and point at it; the rules check the event is real, yours and new.
   A failing counter check fails the event too, so counter rules must be right.
7. **Housekeeping for forever-ethers:** ghosts (offline players) are evicted
   by the next joiner in the joining write (`evict`); kills older than
   `KILL_FEED_KEEP_MS` are pruned in a *separate, error-tolerant* write after a
   death (`pruneKills`), so a clock disagreement can never block a death.
8. **Deletion of an ether** = `etherRemoval(id)`: games, missiles, mag, ships,
   lobby. Order matters for onDisconnect (games last; see §7).
9. **Names.** Ether names: the rules accept only `ETHER_NAME_PATTERN` unless
   the writer is an admin (`etherName`), `lobby/<id>/name` must equal
   `games/<id>/meta/name` in the same write, and an admin may rewrite both
   later (`adminRenames`, `renameEther` in admin.js; `meta` is otherwise
   write-once). Player names are filtered on the client only (`isProfane`
   in App.vue's `saveName`), and every name shown goes through `shownName`
   (game.js), which masks a rude one as "Redacted node". Raw names are still
   what gets written (kill records etc.); the admin page shows them raw.
10. **Nothing from the database is rendered as HTML** (no `v-html`). The client
   validates incoming missiles (`isSlot`, sender is a player), caps tracking at
   200 flights, and runs one animation loop for all of them.

### Game lifecycle (current design, as the owner wants it)

- An ether is **playing from creation**; the creator may sit alone.
- `state`: `playing → over` (last node standing; `settle`) `→ playing`
  (someone joins or respawns; `reopen`). There are no rounds.
- **Nobody is ever locked out**: dead players press "Fly again" (`respawn`),
  anyone can join a finished battle, leave and rejoin. The owner was explicit:
  "dead don't have to stay dead", "no restrictions on rejoining, that's the
  whole fun". Don't reintroduce dead-stays-dead or finished-stays-finished.
- A winner is only declared by leaving/abandonment **after `firstBlood`**, so
  drop-in visitors don't end an ether.
- Lifetime (`meta.keep`): auto-delete ethers are deleted by the last *online*
  player (`lastOneOut`), on Leave or, via an armed `onDisconnectUpdate`, on
  tab close. Kept ethers stay in the lobby forever (count 0 = "empty").
- Lobby: public ethers only; removed when full or (non-kept) empty; a host
  alone is listed only while connected.

## 6. The rules generator (`rules/database.rules.mjs`)

Rules are JS template strings assembled by small helpers:

- `signedIn`, `isAdmin` (session younger than `ADMIN_MS`), `adminDeletes`.
- `str(min,max)`, `shortStr`, `int(min,max)`, `channel`, `no` (for `$other`:
  every object lists its allowed children and refuses the rest).
- `lastOneOut(base)`: loops over all seats ("every other seat is empty, mine,
  or held by an offline player"). Rules have no loops, the generator does;
  that's why the JSON is ~50 KB (limit 256 KB; watch it if `MAX_PLAYERS` grows).
- `ether`, `etherGone` (leftovers of a deleted ether may be removed by anyone),
  `either(...)` (OR of clauses, each parenthesized), `playerOf(before, after)`
  (writer is a player before or after this write: covers joining),
  `tidyGone` (remove a ship/mag of someone no longer in the ether),
  `seatKey` (regex of valid seat numbers).

Pattern for a new permission: add a clause with `either(...)` next to the
existing one rather than loosening it, and add a `denied(...)` test for the
nearest attack *and* an `allowed(...)` test for the honest case.

Run `npm run build:zw-rules` and look at `git diff zw/database.rules.json`
to see exactly what changed for the server.

## 7. Firebase rules gotchas (learned the hard way)

1. **A type error fails the whole expression**, even the other side of `||`.
   `x.val() > n` when `x` is null kills every clause. Guard: `x.isNumber() && ...`
   (this once silently blocked every non-admin deletion).
2. **No `numChildren()`, no loops** in rules. Generate repetitions.
3. **`child()` needs a string**: `child(newData.child('seat').val() + '')`.
4. **onDisconnect is checked path by path**, at registration *and* when it
   fires, not as one atomic write. So each path's rule must allow the deletion
   on its own (`lastOneOut(root)` or `etherGone`), and `onDisconnectUpdate`
   registers paths separately with the `games` path **last**.
5. `newData` is the whole database after the write: use
   `newData.parent()...` to cross-check sibling paths of the same update.
6. `.write` cascades down: a grant at a parent can't be revoked by a child.
   Keep grants at the leaves (`$uid`) where possible.
7. `.validate` doesn't run on deletions; use `.write` for delete conditions.

## 8. Testing

### Rules tests (mandatory after touching rules or how game.js writes)

```
npm run test:zw-rules
```

Regenerates the rules, starts the emulator (`firebase-tools@16.0.0`, needs
Java), runs `test/rules.test.mjs`, stops it. Expect "N passed, 0 failed"
(138 as of 2026-12-21). Structure of the test file:

- `as(uid)` = a player connection; `owner(path, method, body)` = REST as the
  database owner (bypasses rules, like the console; use `PATCH` on
  `zigbeeWarsAdmin`, a `PUT` would wipe the stats).
- `allowed(what, fn)`, `denied(what, fn)` (expects PERMISSION_DENIED), `check`.
- Sections: honest flow, forged missiles, rewriting others, death/victory,
  solo ethers, forever ethers (reopen, respawn, ghosts, pruning), lifetime
  (last one out, onDisconnect, stale handlers, kept), statistics,
  administration (login, expiry, nuke, wipe, reset), the cap.
- Use the **real functions from game.js/admin.js** for honest flows; forge raw
  `update`s for attacks.

Debugging a refusal: the emulator accepts new rules live via
`PUT http://127.0.0.1:9000/.settings/rules.json?ns=demo-zw-default-rtdb`
(header `Authorization: Bearer owner`), handy for bisecting a clause.

### Browser tests (local mode, no Firebase)

`npx vite --port 5198 --strictPort` (save the PID, kill it by PID), then a
throwaway Playwright script in the repo root (delete after) opening
`http://localhost:5198/zw/?localdb&xmas=0`.

- `?localdb` makes that tab use the SharedWorker fake. Several pages of **one
  browser context** share it and are different players; a new context gets a
  separate fake database.
- Useful selectors: `#player-name`, `.lobby li button`, `.lane`,
  `.cell.here[data-slot]`, `.magcount`, `.status h2`, `.nodes`, `.chips`.
  Keys: ArrowLeft/ArrowRight/Space.
- `window.__swDb` in dev is the db connection, for scripting fake players.
- Watch `pageerror` events; a passing run has none.

### Live checks (real database)

A Node script can import `connectFirebase` with `firebaseConfig.js` and play
against production (each connection is a fresh anonymous user). Useful to
check what's *really* published. Always `process.exit(0)` at the end and wrap
in `timeout`, or it hangs on the open connection. Clean up what you create.
Two tabs of one real browser are the *same* Firebase user: use separate
profiles/private windows.

## 9. Deploying

`./p deploy` (or `./p deploy --app zw`, repo root; the tool is in `src-dev/`): build → `npm run test:zw-rules` → publish rules
(`firebase deploy --only database --config zw/firebase.json --project
zigbee-wars`) → FTP upload. Any failure stops before the upload, so new code
never meets old rules. The owner is logged in to firebase-tools on their
machine. `--no-firebase-deploy` or `SKIP_ZW_RULES=1` skips the rules (then paste them in the console
*first*).

Compatibility rule of thumb: **new rules must accept old clients** where
possible (they may still have the page open), and new code always ships with
or after its rules. When reporting a change to the owner, say whether the
rules changed and what new-code-on-old-rules would break.

The incident to avoid repeating: rules published, old site still live → old
code wrote `status:'waiting'` → "permission denied" for everyone until deploy.

## 10. Administration and secrets

- `zigbeeWarsAdmin/public` = `{salt, iterations}` (readable), `key` =
  PBKDF2-SHA256 of the password (unreadable). Login = the browser computes the
  proof and writes `sessions/<uid> {proof, at}`; rules accept only
  `proof === key`. Admin = session younger than `ADMIN_MS`. Cookie `zwAdmin`
  is only a UI hint.
- Change the password: `node zw/scripts/admin-setup.mjs > admin.json`, then
  `npx -y firebase-tools@16.0.0 database:update /zigbeeWarsAdmin admin.json
  --project zigbee-wars`, then delete the file. Its `key` works as a login:
  **never commit it**, and never write the password into the repo.
- Wipe = null every top-level path except `zigbeeWarsAdmin` (stats survive).
- Players detect a nuke as "my ether vanished" → `NUKED` message.

## 11. UI conventions

- Look: Zigbee red (`--red`), mesh background, channel = frequency
  `2405 + 5 × (ch − 11)` MHz, amber for incoming-missile warnings, green for
  victory. Our own Z icon, not the CSA logo.
- Menu order (owner's choice): title → your name → **public ethers** → start a
  new ether → rules paragraph → newsflashes (2×2) → live stats → issues blurb.
- **Owner's words are verbatim** (newsflashes, the Correction overlay, the
  issues blurb, "straffing", ":(", "111 passing tests" in a quote). Don't fix
  them; ask before changing.
- Seasonal overlay must never cover controls: left margin at ≥1360 px, else a
  card at the bottom; never in a battle or admin page; dev `?xmas=1/0`.
- Everything works by keyboard and touch (overlay shows on focus/tap too).

## 12. Known limits (accepted)

- A cheater can refuse to report their own death, declare themselves winner
  while alive, or respawn at will (everyone can now).
- Spark plan: 100 simultaneous connections for the whole database (~3 full
  ethers).
- A player on a flaky connection may see their auto-delete ether deleted
  under them if everyone else left meanwhile.
- Reload slack (`RELOAD_SLACK`, half a reload) may jam a shot on a very laggy
  connection.

## 13. Checklist for a change

1. Change `game.js` (and the layout comment), components, `config.js` numbers.
2. Change the rules in `rules/database.rules.mjs` for any new write shape.
3. Add `allowed` + `denied` tests; `npm run test:zw-rules`.
4. Browser test in local mode; `npm run build`.
5. Update `AGENTS.md` (player-facing behaviour), regenerate `README.md`, and
   this file (engineering). 
6. Don't commit (the owner does). Tell the owner whether the rules changed and
   to deploy without `--no-firebase-deploy` (`./p deploy --app zw`).
