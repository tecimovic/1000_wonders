# World of 1000 Wonders: setting up its Firebase project (lg-world)

The map's places live in the map's **own** Firebase project, separate from
Zigbee Wars, the fire pit and the landing page's counters. The map reads
them live, and the Map Marker mod (`lg/mod/`) posts new ones from the game.
Until the project exists, the map shows `lg/places.json` and the mod can't
post.

One-time setup, in the Firebase console (https://console.firebase.google.com),
signed in with the same Google account as for the other projects:

1. **Create the project.** "Create a project", name it `lg-world`. Note the
   **project ID** under the name (Firebase may add a suffix, like
   `lg-world-3f2a1`). Google Analytics: off. Plan: the free Spark plan.
2. **Anonymous sign-in** (each copy of the mod signs in anonymously and gets
   its own uid, which you put on the allow-list). Build → Authentication →
   Get started → Sign-in method → **Anonymous** → Enable → Save. The map
   itself needs no sign-in (places are public), so no authorized domains to
   add.
3. **The database.** Build → Realtime Database → Create database. Pick a
   location, and **Start in locked mode** (our rules replace that). Copy the
   database URL from the top of the Data tab.
4. **The web config.** Project settings (gear icon) → General → Your apps →
   the web icon `</>` → nickname `lg`, no Firebase Hosting → Register app.
   Copy only the **values** of the `firebaseConfig` it shows into
   `lg/src/firebaseConfig.js` (`apiKey`, `authDomain`, `databaseURL`,
   `projectId`, `storageBucket`, `messagingSenderId`, `appId`), keeping that
   file's `export default { ... }` shape: no `initializeApp`, no Analytics.
   If it has no `databaseURL`, use the URL from step 3. These values are
   public by design: committing them is fine.
5. **Deploy:** `./p deploy --app lg`. It tests the rules in the emulator,
   publishes `lg/database.rules.json`, uploads `lg/places.json` (only this
   first time, while the database has no places; plus the place types the
   mod offers), then uploads the
   map. From now on the map shows the database. `./p deploy --app lg
   --dry-run` first shows what it would do.
6. **Build the mod** with the config baked in: `./p lg mod build` (or `./p lg mod
   install` to put it straight into your own `.minecraft/mods`). See
   `lg/mod/README.md` for what players do.
7. **Let someone post:** they press Ctrl-M in the game, click "Copy my id",
   and send you the id. Then `./p lg allow add <id> <name>`. `./p lg allow list`
   shows the list, `./p lg allow remove <id>` takes someone off it (their places
   stay).

## How the data behaves

- `lg/places.json` is the **backup** of the database. `./p lg download`
  writes every place in the database into it (commit it, and git keeps the
  history). `./p lg upload` writes it back on top of the database: every
  place in the file replaces the one with its id, places you deleted from
  the file are deleted, and its new types are added. Both take `--dry-run`.
  The usual round: download, edit `places.json`, upload, commit.
- Places entered in the file are `places/<dimension>/s-<name as a slug>`.
  Places posted from the game get push ids (`-Nx...`) and carry `by` (the
  mod's uid), `who` (the player's name, as the mod claims it) and `at`; the
  download keeps those (and their `id`) in the file. An upload never deletes
  a posted place that the file doesn't have (it may have been posted after
  your download): it lists them. To delete one, download first, then
  remove it in the console (Realtime Database → Data).
- Deploys upload `places.json` only into an empty database (the first
  time), so a deploy never undoes what was posted or edited.
- The place types are `meta/types`: the types used in `places.json` plus
  `EXTRA_TYPES` in `lg/src/places.js`. The mod offers exactly these, and the
  rules accept only these. To add a type, add it there and deploy lg.
- Posting: only uids in `allow/`, only new places (no edits or deletes from
  the game), one per 5 seconds per uid, with checked fields (see
  `lg/rules/database.rules.mjs`; `npm run test:lg-rules` tests them).

Limits: the Spark plan allows 100 simultaneous connections (every open map
page is one) and 10 GB/month of downloads. The whole map is ~50 KB, loaded
once per visit plus small updates, so that's a lot of visits.
