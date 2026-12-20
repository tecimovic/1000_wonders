# AGENTS.md

This file is the single source of truth about this repo. `README.md` is
generated from it (see [Generating README.md](#generating-readmemd)).

## What this is

An experimentation website, published at **http://platycore.com**.

It's a hobby project. Nothing here is of permanent value: apps come and go,
and breaking changes are fine. Optimize for fun and fast iteration, not for
backwards compatibility.

## Repo structure

The repo holds several **independent Vue 3 single-page apps** (SPAs) plus a
small landing page. They share one `package.json` and `node_modules`, and
nothing else: each app has its own `index.html`, its own Vite config and its
own build output, so a page from one app never loads files from another.

```
index.html          Landing page at "/": plain HTML (no Vue). Its inline script
                    fetches /apps.json and renders the menu of apps. It also
                    forwards /<app> or /<app>/anything to that app's uri, in
                    case the server falls back to the root page.
public/             Static files for the landing page only, served at "/":
  apps.json         The list of apps shown on the landing page (see below).
  hexarod.png       Menu icon for lg (a copy of lg/src/assets/hexarod.png).
  tram.svg          Menu icon for train.
  billy.svg         Menu icon for billy (same as billy/favicon.svg).
  tommix.svg        Menu icon for tommix (same as tommix/favicon.svg).
  zw.svg            Menu icon for zw (same as zw/favicon.svg).
  fp.svg            Menu icon for fp (same as fp/favicon.svg).
  favicon.ico
vite.config.js      Root config: builds the landing page, and is the config for
                    `npm run dev` (which serves the landing page AND every app).
lg/                 "World of 1000 Wonders": a map of a Minecraft world. → /lg/
  index.html, vite.config.js, favicon.ico
  places.json       The map data. Edit this to add or move places.
  constitution.txt  The server's constitution, shown verbatim in a pompous
                    overlay ("⚜ Constitution" link in the top bar). Edit the
                    text here; src/constitution.js parses its structure.
                    Shareable URL: /lg/constitution (opens the overlay).
  pages.js          Extra URLs of the app (today: constitution). The build
                    copies index.html to dist/lg/<page>/index.html (Apache
                    redirects /lg/constitution to /lg/constitution/); in dev
                    a middleware serves them. App.vue reads the path and keeps
                    it in sync with the overlay (pushState, Back closes it).
  src/              App.vue, main.js, constitution.js, components/WorldMap.vue,
                    components/ConstitutionOverlay.vue, assets/
train/              Public transportation site: live transit data (Boston MBTA,
  index.html,       Budapest BKK, London TfL, Oslo Ruter), behind a password page. The URL stays
  vite.config.js,   /train/ even though the topic is public transportation in
  favicon.svg       general. See the "train: ..." sections below.
  src/
    supportedTransitAuthorities.json   The transit systems the app can show,
                      with API details and encrypted API keys.
    App.vue           Chooses the page: PasswordPage or LandingPage.
    components/
      PasswordPage.vue  Password form + the animated tram (TransitScene.vue).
      LandingPage.vue   "Currently showing: <authority>" picker, then LinesList,
                        StopPicker + StopDetails, and AlertsTree.
      LinesList.vue     All lines, grouped by mode (Bus, Underground, ...).
      AlertsTree.vue    Current alerts as a collapsible tree-table (mode → effect → alert).
      StopPicker.vue    Search box over all stations and stand-alone stops.
      StopDetails.vue   Predictions (auto-refresh 30 s) and facilities of one stop.
    transit/
      authorities.js    Loads the authorities, unlock(password), selectAuthority(),
                        useTransit() → { authority, client, modes, capabilities }.
      adapters/         One adapter per API type (index.js maps type → adapter):
        mbta-v3.js        The MBTA V3 API (JSON:API).
        bkk-futar.js      BKK FUTÁR, Budapest (OneBusAway-style JSON).
        tfl-unified.js    Transport for London's Unified API (not GTFS-based).
        entur.js          Entur's Journey Planner v3 (GraphQL), all of Norway; used for Oslo.
      http.js           getJson() / postJson(): fetch with the authority's base
                        URL, API key and fixed headers.
      predictions.js    Normalized predictions → display rows (display rules).
      format.js         GTFS route types, time formatting in the authority's time zone.
    crypto.js         encryptSecret() / decryptSecret() (Web Crypto).
    passwordCookie.js The mbtaApiKeyPassword cookie.
  scripts/encrypt-secret.mjs   Encrypts an API key for supportedTransitAuthorities.json.
billy/              "Dead Set Billy": a retro platformer on a canvas. → /billy/
  index.html, vite.config.js, favicon.svg
  doc/billy-maintanence.md   READ FIRST for Billy work: engine, rooms, testing.
  src/              App.vue, components/GameScreen.vue (inventory, canvas,
                    overlays, touch buttons), preferences.js (all user
                    preferences: one JSON object in localStorage),
                    game/ (the engine, plain JS:
                    engine.js, player.js, room.js, world.js, tunnel.js,
                    objects.js, monsters.js, ropes.js, sprites.js, input.js).
tommix/             "Tommix": a psychedelic songbook for the Tommix filk (a
  index.html,       1990s Linux parody of The Who's Tommy, originally posted at
  vite.config.js,   https://platycore.org/?p=396), over a self-playing pinball
  favicon.svg       table. → /tommix/
  src/
    tommix.txt        THE TEXT: intro + every song, verbatim (see below).
    songs.js          Parses tommix.txt into { intro, songs }.
    pinball.js        The canvas pinball engine (plain JS, no Vue).
    App.vue           Everything else: background, score display, songs.
    components/PinballLayer.vue   Wraps pinball.js; keyboard controls.
zw/                 "Zigbee Wars 2.0": an online multiplayer game on Firebase. → /zw/
  index.html,       See "zw: Zigbee Wars" below.
  doc/zw-maintenance.md   READ FIRST for Zigbee Wars work: architecture,
                    patterns, rules generator, gotchas, testing, deploying.
  vite.config.js,
  favicon.svg
  database.rules.json   Firebase Realtime Database rules: GENERATED, don't edit.
  rules/database.rules.mjs  The rules as code; `npm run build:zw-rules`
                    writes database.rules.json from it.
  firebase.json     Emulator config, for the rules tests.
  test/rules.test.mjs   Tests the rules with the real game code (see below).
  scripts/admin-setup.mjs   Makes the zigbeeWarsAdmin record (admin password).
  scripts/build-rules.mjs   Runs the rules generator (npm run build:zw-rules).
  src/
    App.vue           Menu: your name, New public/private game, lobby.
    playerName.js     The player-name cookie.
    components/GameView.vue   One game: the 16 channels, players, result.
    components/AdminView.vue  Etherverse administration (password, ethers, wipe).
    components/ChristmasOverlay.vue  Seasonal greeting (Dec 18 – Jan 2).
    admin.js          Admin login (PBKDF2 proof), nuke an ether, wipe.
    config.js         THE place for every number: magazine (MAX_MISSILE),
                      reload (MISSILE_RELOAD_RATE), missile timing, player
                      cap, channels, name lengths, admin login length.
    game.js           Game logic and data layout (on the db interface below).
    firebaseConfig.js The Firebase web config (public, not a secret).
    net/              connect.js picks firebaseDb.js, or localDb.js (a fake:
                      the data lives in a SharedWorker, localWorker.js, so
                      two tabs play each other) while firebaseConfig.js is
                      empty.
fp/                 "Greg's Virtual Fire Pit": grumpy men around a fire, online, on its
  index.html,       OWN Firebase project. → /fp/  See "fp: Greg's Virtual Fire Pit".
  vite.config.js,
  favicon.svg
  doc/firebase-setup.md  How to create its Firebase project (one-time).
  database.rules.json    GENERATED by `npm run build:fp-rules`, don't edit.
  rules/database.rules.mjs  The rules as code (numbers from src/config.js,
                    look lists from src/looks.js).
  scripts/build-rules.mjs   Writes database.rules.json.
  firebase.json     Emulator config (port 9001), for the rules tests.
  test/rules.test.mjs   Tests the rules with the real pit code.
  sheet.html        Dev only: every face in every view (/fp/sheet.html).
  src/
    App.vue           Top bar, the join card ("character select"), controls.
    components/ManPortrait.vue  One man, big and pixelated.
    components/ChristmasOverlay.vue  zw's seasonal greeting, copied (see below).
    config.js         THE place for every number (world, camera, network, fire).
    looks.js          The 8 faces, skin/hair/clothes palettes, random looks.
    drinks.js         What's in the booze stack: each drink's kind (can,
                      bottle, shot) and its happy line. Append only.
    greetings.js      What men say when you click another man ({n} = his
                      name), and the thought when you click yourself. Append only.
    man.js            Paints a man as a 24×48 pixel sprite (front/side/back,
                      walk frames). Every face option has a painter here.
    world.js          The fixed camera: project/unproject, walking around the pit.
    scene.js          The picture: sky, ground, props, fire, men, labels; also
                      the errands (fetch, carry, throw a box or a bucket of
                      water, have a drink, light a cigar), cigar smoke, and
                      what flies into the fire.
    audio.js          The crackle, the roar, the "whumpf" and the hiss, synthesized.
    pit.js            Data layout + join/move/carry/leave/ghosts, the fire's
                      level (fireState), throwOnFire, the drunkenness
                      (drunkLevel), drink, cigars (cigarLeft, light), the
                      counters (bump, watchStats), on the db interface.
    playerName.js     The fpName cookie.
    firebaseConfig.js The Firebase web config (empty = local demo mode).
    net/              connect.js, firebaseDb.js, localDb.js + localWorker.js
                      + tree.js: a copy of zw's db layer, trimmed (apps share
                      no code).
doc/mbta/           Local copy of the MBTA V3 API and GTFS docs (development
                    reference, not part of the website). Start at README.md.
doc/bkk/            Local copy of BKK's FUTÁR API docs. Start at README.md.
doc/tfl/            Local copy of TfL's Unified API spec. Start at README.md.
doc/entur/          Local copy of Entur's Journey Planner GraphQL schema. Start at README.md.
p                   ./p <args> = src-dev/platy <args>: compiles platy, then runs it.
src-dev/            "platy", the dev/build/deploy tool, in Go (Cobra): see
                    "Building and deploying: ./p" below.
  main.go           The commands (apps, build, deploy) and their flags.
  apps.go           Which apps there are (discovered, see below), --app.
  build.go          ./p build: Vite per app, then the "every app built" check.
  deploy.go         ./p deploy: rules tests + publish, then the FTP upload.
.github/workflows/build.yml   CI: builds everything on GitHub (see below).
dist/               Build output (git-ignored): dist/index.html, dist/<app>/...
```

Loose files at the root (`overworld.svg`, `nether.svg`, `end.svg`,
`wardensville_places.json`, `lightning_god.md`, `stronghold.txt`,
`timotej-skin.png`) are notes and assets for the Minecraft world. No app
uses them.

### How the apps are wired

- Each app's `vite.config.js` sets `root` to its own folder, `base: '/<app>/'`,
  and `build.outDir: '../dist/<app>'`.
- An app's `index.html` must use **relative** paths (`./src/main.js`,
  `./favicon.svg`). Absolute paths like `/src/main.js` work when building but
  break `npm run dev`, which serves everything from the repo root.
- Put an app's images, icons, etc. inside the app folder and reference them
  relatively (e.g. `<img src="./assets/x.png">` in a `.vue` file). Vite then
  bundles them into `dist/<app>/assets/`. Don't put app files in the root
  `public/`: that belongs to the landing page.

### train: transit authorities

The train app can show several transit systems ("authorities"). The user picks
one in the "Currently showing: ..." heading. The choice is kept in the URL
(`?authority=mbta`) and in localStorage. Today the list has four entries: the
Boston MBTA, Budapest BKK, London TfL and Oslo Ruter.

**The list is `train/src/supportedTransitAuthorities.json`**, an array with
one object per authority:

```json
{
  "id": "mbta",
  "name": "Boston MBTA",
  "fullName": "Massachusetts Bay Transportation Authority",
  "region": "Boston, Massachusetts, USA",
  "timeZone": "America/New_York",
  "website": "https://www.mbta.com",
  "api": {
    "type": "mbta-v3",
    "baseUrl": "https://api-v3.mbta.com",
    "docs": "https://www.mbta.com/developers/v3-api",
    "apiKeyHeader": "x-api-key",
    "encryptedApiKey": "v1.600000...."
  }
}
```

- `id`: short and URL-safe. `name` is shown in the picker, and `fullName`,
  `region` and `website` are shown around the page.
- `timeZone`: an IANA zone. All times are shown in it.
- `stopSearchExamples`: a few well-known stop names, shown as examples in the
  stop search box.
- `api.type`: picks the adapter (see below).
- `api.baseUrl`: the start of every request URL.
- `api.apiKeyHeader` and/or `api.apiKeyQueryParam`: how the key is sent.
  Leave out `encryptedApiKey` if the API needs no key.
- `api.headers`: fixed headers sent with every request (not secrets; e.g.
  Entur's `ET-Client-Name`).
- `api.encryptedApiKey`: the API key, encrypted with **the same password as
  all the others** (see "train: password and secrets").
- Adapters may read more `api` fields of their own. `bkk-futar` uses
  `language` (`"en"` or `"hu"`) and `stopsArea` (`{south, west, north, east}`,
  the area to load stops from). `entur` uses `language` (`"en"` or `"no"`),
  `stopsArea`, and `codespace` (e.g. `"RUT"`: keep only stops served by that
  data owner's lines, plus train stations).

The order in the file is the order in the picker. The first entry is the
default.

**Adapters.** GTFS standardizes the *data*, but every agency serves it through
a different web API, so code never talks to an API directly. Each `api.type`
has an adapter in `train/src/transit/adapters/` that turns its API into one
normalized shape. The UI only uses that shape. An adapter exports:

| Export | Returns |
|---|---|
| `capabilities` | `{ lines, alerts, stops, predictions, facilities }` booleans. The UI hides what's missing. |
| `modes` | GTFS `route_type` → `{ name, color }` (start from `GTFS_MODES` in `format.js`). |
| `getLines(authority, { signal })` | `[{ ...Route, routeType }]`: every line, in the order to show them within a mode. Only needed if `capabilities.lines`. |
| `getAlerts(authority, { signal })` | `[{ id, title, header, description, effect, cause, severity (0–10), lifecycle, timeframe, activePeriods: [{start, end}], routeTypes: [int], routes: [Route], updatedAt, url }]` |
| `getStops(authority, { signal })` | `[{ id, name, kind, isStation, municipality }]`: stations and stand-alone stops. |
| `searchStops(authority, query, { signal })` | *Optional.* Stops matching `query`, searched by the API, same shape as `getStops`. For systems with too many stops to load at once. If present, the stop picker uses it instead of `getStops`. |
| `getStop(authority, stopId, { signal })` | *Optional, goes with `searchStops`.* One stop by id (for `?stop=` in the URL), or `null`. |
| `getPredictions(authority, stopId, { signal })` | `[{ id, routeType, route: Route, destination, platform, arrivalTime, departureTime, status, scheduleRelationship, nonRevenue, hasVehicle, vehicleStoppedHere }]` (ISO times, GTFS-Realtime meanings) |
| `getFacilities(authority, stopId, { signal })` | `[{ id, type, name, properties: [{ name, value }] }]` |

Here `Route` = `{ id, name, longName, color, textColor }` (colors as `#rrggbb`).
The `authority` passed in carries its decrypted `apiKey`. Use `getJson()` (or
`postJson()`, e.g. for GraphQL) from `http.js` for requests: they apply
`baseUrl`, the key and `api.headers`.

**Adding a transit authority:**

1. Get an API key for it (if it needs one), and check that its API allows CORS (browsers call
   it directly; many GTFS-Realtime feeds don't allow CORS and would need a
   proxy).
2. If it has a key, encrypt it with `node train/scripts/encrypt-secret.mjs`, using the
   same password as the existing keys.
3. If an adapter for its API type exists, add an object to
   `supportedTransitAuthorities.json`. That's all.
4. Otherwise, write `train/src/transit/adapters/<type>.js` with the exports
   above, and register it in `adapters/index.js`. Put that API's docs in
   `doc/<authority>/`, like `doc/mbta/`.

Code rules:

- Components use `useTransit()` from `train/src/transit/authorities.js`
  (`transit.value.client.getAlerts()` and so on) and never call an API
  directly.
- Show times in the authority's time zone (`formatClock` / `formatDateTime`
  in `format.js`, passing `authority.timeZone`).
- Show predictions according to MBTA's Real-Time Display Guidelines, which
  only use GTFS-Realtime concepts (`train/src/transit/predictions.js`).

### train: the adapters that exist

| `api.type` | Used by | Docs | Notes |
|---|---|---|---|
| `mbta-v3` | Boston MBTA | `doc/mbta/` | All four capabilities. |
| `bkk-futar` | Budapest BKK | `doc/bkk/` | No facilities. Stops load in 25 tiles (the API caps one request at ~5,000 stops) and are cached in localStorage for 24 h. There's no "all routes" endpoint: lines are the routes in those tiles' references (same load, same cache). Alert severity is derived (the API has none). |
| `tfl-unified` | London TfL | `doc/tfl/` | TfL publishes no GTFS; its JSON API is mapped to GTFS route types. Lines come from `/Line/Mode/{modes}`. Stops are searched on the server (`searchStops`), since London has ~33,000. Alerts are line statuses. Hubs and bus stop clusters are expanded into their child stops for predictions. Key via `app_key` (optional: the API also works without one, rate-limited). |
| `entur` | Oslo Ruter | `doc/entur/` | GraphQL, no API key (only an `ET-Client-Name` header). No facilities. Entur covers all of Norway and has no working region filter, so stops in `stopsArea` are loaded in one request with the line ids at each quay, and those served by `codespace` (plus train stations) are kept; lines are the lines at those stops (at train stations only their trains). Both are cached in localStorage for 24 h. Alerts are Entur "situations", kept if they touch the area's lines or stops; severity is derived (it's always "normal"). |

### train: the MBTA adapter (`mbta-v3`)

The Boston MBTA uses the **MBTA V3 API** (`https://api-v3.mbta.com`), which is
built on **GTFS** (static schedules) and **GTFS-Realtime** (predictions,
vehicles, alerts).

**Docs live in `doc/mbta/`**, so there's no need to look things up online
each time. Start with `doc/mbta/README.md` (index, cheat sheet, and quirks of
the live API), then use `doc/mbta/mbta-v3-api-reference.md` (every endpoint,
filter and attribute). `doc/mbta/fetch.sh` refreshes the whole folder. When
you learn something new about the live API, add it to the README's "Things
learned" section.

The landing page (the same for every authority) has three parts, in this order:

1. **Lines** (`/routes`): every line, grouped by mode (route type), each
   mode a collapsible group (collapsed at first).
2. **Stop**: a search box over ~7,100 stations and stops (`/stops`). The
   selected stop shows its arrivals and departures (`/predictions`, refreshed
   every 30 s) and its facilities (`/facilities`). The selected stop is kept
   in the URL (`?stop=place-pktrm`).
3. **Service alerts** (`/alerts`): a tree-table grouped by mode, then effect.
   Expanding an alert shows its full text, active periods, cause and routes.

### train: password and secrets

**Rule: secrets are committed only in encrypted form.** Never put a plaintext
secret or its password into any file in this repo.

- Each authority's API key is in `api.encryptedApiKey` in
  `train/src/supportedTransitAuthorities.json`, encrypted with AES-256-GCM.
  **All keys use the same password**, so the user types one password and
  every key unlocks. The key comes from the password via
  PBKDF2-SHA256 with 600,000 iterations. The format is
  `v1.<iterations>.<salt>.<iv>.<ciphertext>` (base64 parts).
- To add or rotate a secret, run `node train/scripts/encrypt-secret.mjs`. It
  reads the secret and the password from stdin, never from arguments, and
  prints only the encrypted string. Paste that into the authority's
  `encryptedApiKey`.
- The password isn't in the repo. Ask the owner for it.

The user flow (in `train/src/App.vue`):

1. On load, if the `mbtaApiKeyPassword` cookie exists and its password opens
   the keys, go straight to the landing page. A password is right if it opens
   at least one key. An authority whose key doesn't open is shown in the
   picker as "(key unavailable)".
2. Otherwise show the password page. If a stored cookie no longer works, the
   cookie is cleared and the page shows "Invalid password".
3. Submitting a wrong password shows "Invalid password". Submitting an empty
   field shows nothing.
4. The right password goes to the landing page and is stored in the cookie
   (`Path=/train/`, `SameSite=Strict`, `Secure` on HTTPS). The cookie
   expires 7 days after the password was entered and isn't refreshed on later
   visits.
5. "Log out" (next to "← All apps" on the landing page) deletes the cookie,
   forgets the decrypted keys (`lock()`) and goes back to the password page.

In code, `unlock(password)` in `train/src/transit/authorities.js` decrypts the
keys and keeps them in memory only; `lock()` forgets them. Adapters receive the key as
`authority.apiKey`.

Web Crypto only works in secure contexts (HTTPS or localhost).
platycore.com also answers on plain `http://`, so `train/src/main.js` switches
`http://` to `https://` before the app starts.

### billy: the game engine

"Dead Set Billy" is a retro platformer (our own art; Billy is a little
capybara on two legs): walk, jump, collect keys into the inventory, go
through the doors they unlock, and avoid the deadly monsters (cacti,
parrots, bats, scorpions, and water; it's the Amazon rainforest). The world is **areas** of rooms,
linked by **tunnels**. The "Wake up area" has three rooms: the first room's
key opens the door to "The bat belfry" (and back: doors work both ways),
whose golden key opens the door to "Over the river and far away...", where
Billy swings across a river on a rope (a reusable mechanic: jump on, hang
on, jump off) past a parrot, and walks into a tunnel. Going through a
tunnel is a flappy-style flight: a condor carries Billy in its talons, the
tunnel scrolls past (right to left, or left to right when flying it
back the other way, with the pillars in reverse order), and each press of
jump makes the condor flap up through the gaps between spiders dangling
from the leaf canopy and Venus flytraps rising from the swamp.
It comes out in the "End area": "The parrot's garden", where Billy picks
a flower past a scorpion and gives it to a door that is a giant parrot,
which lets him out: the end of the game. Dying retries the current room or
tunnel, and the browser remembers that: progress is saved in localStorage
every time Billy dies, and the next visit offers "Continue" (Enter) or
"Start from beginning" (with an "Are you sure?" first; so does "Start
over"). The first time Billy enters each room or tunnel, a popup
explains the controls ("Dismiss" hides it for the rest of the browser
session, "Dismiss, don't show again" for good). Every user preference lives in one JSON object
(`billy/src/preferences.js`). Rooms are ASCII maps with objects, monsters and ropes; each door
links two rooms of one area and is unlocked, locked with one specific key
(or wants that key *given* to it, like the parrot), or invisible; each
tunnel links two areas (all in `billy/src/game/world.js`). The engine is
plain JS in `billy/src/game/`, and Vue only wraps the canvas.

**Before working on Billy, read `billy/doc/billy-maintanence.md`.** It covers
how the engine works, how to add a room, and how to verify changes, so you
don't need to read the source first. Keep it up to date with every change to
Billy.

### tommix: the songbook

The words are the owner's own filk and must stay **verbatim**: never fix
spelling, punctuation or line breaks in `tommix/src/tommix.txt` (typos like
"deamons" and "comming" are part of the original). Be creative with
everything around the words instead.

Format of `tommix.txt`: everything before the first `## ` line is the intro.
Each `## <title>` line starts a song; the lines after it are the lyrics, one
line per sung line, with blank lines between stanzas. A song whose only text
is `(instrumental)` is shown as an instrumental (a spinning record).

The text was extracted from a PDF print of the blog post using the PDF's
tag structure (one tag per original line, one paragraph per stanza), and
every word was checked against the PDF.

The page itself: a rotating, hue-shifting conic swirl with op-art rings
behind a canvas pinball table (`pinball.js`) whose flippers play themselves
until you use them (`Z`/`M` or the Shift keys, `N` nudges and too much
nudging tilts, `B` adds a ball; ◀ ▶ buttons on touch screens). Bumpers score
on the backglass display at the top. "Smash the mirror" shatters the screen
and turns the psychedelia up; "Calm down" pauses all motion (also the
default with `prefers-reduced-motion`). The song on screen is highlighted in
the track list and kept in the URL hash (`#kernel-wizard`).

### zw: Zigbee Wars

**Before working on Zigbee Wars, read `zw/doc/zw-maintenance.md`.** It is
the engineering guide (how the code and the database rules fit together,
the patterns to follow, the traps already found, how to test and deploy).
This section describes what the game does; keep both up to date with every
change to Zigbee Wars.

Its full name is **"Zigbee Wars 2.0"**: it's a rerun of a game that ran,
long ago, on an embedded platform. Show the "2.0" wherever the name appears
(page title, menu heading, landing-page card, icon).
The menu, top to bottom: the title, "Your name", **"Public ethers you can
join"** (the lobby: the most important part, so it comes first), "Start a
new ether" (lifetime, public with a name, private), a one-paragraph summary
of the rules, four "Newsflash" quotes in a 2×2 grid (`NEWSFLASHES` in
`zw/src/App.vue`: three fans of 1.0 and one weary "Claude", whose card
shows a green "Correction" overlay on hover, focus or tap: `rebuttal`, signed
"Actual Claude, during creation of this fake newsflash!", followed by the
"Author of Zigbee Wars" apologizing (and hoping for a good word during the
AI takeover). Claude's reply says "111
passing tests", the count at the time: it's a quote, so leave it. All
the owner's words: keep them verbatim, "straffing" and ":(" included), the live
statistics, and the issue blurb.

**Christmas.** From December 18 to January 2 (the visitor's local date),
the menu shows a deliberately cheesy greeting, "Merry Christmas and Happy
New Year!", with Santa waving, a twinkling tree, presents, a snowman,
blinking lights and falling snow, in a candy-cane frame
(`ChristmasOverlay.vue`, all inline SVG and CSS). It must never cover what
players need: on screens 1360 px or wider it's fixed in the empty margin
left of the menu, on narrower ones it's a card at the very bottom. × hides
it for the visit (sessionStorage). Not shown in battles or the admin page,
and never on other dates. In dev, `?xmas=1` / `?xmas=0` forces it on/off. That blurb invites players to log issues and feature ideas at
https://github.com/tecimovic/1000_wonders/issues ("unless we ran out of
tokens…").

A multiplayer game, from 1 up to **32 players** ("nodes") per ether. In the UI a
game is called an **ether**: each one is a separate universe whose missiles
never reach other ethers ("New public ether", "Leave ether", ...). The code
and the database still say "game". On the menu, a
player can type their name (up to 24 characters). It's stored in the
`zwPlayerName` cookie (`Path=/zw/`, one year; `zw/src/playerName.js`).
Without one they're "Player N" for the visit, the smallest N not used by
anyone online (`online/<uid>` in the database).

"New public ether" lists the ether in the lobby on the menu under a name the
player can type (up to 40 characters); without one it's "Ether N", the
smallest N not used in the lobby right now (`defaultRoomName` in
`game.js`). The lobby shows the host, the number of nodes and whether the
host is still alone. "New private ether" gives a link (`/zw/?ether=<id>`; old `?game=` links still work) to send to
anyone. There's **no waiting room**: the battle is on as soon as the ether
is created, so the creator can sit in it alone (fly around, fire at
nothing) while others join, mid-battle too (the ether shows an invite link), until it has 32 players
(`MAX_PLAYERS` in `zw/src/config.js`). The 33rd gets "Maximum ether congestion reached, no more nodes can join the
network." Leaving an ether frees the slot.

When creating an ether (public or private), the player picks its
**lifetime**: "Auto-delete when last player leaves" (the default) or "Keep
it around forever" (`meta.keep`). An auto-delete ether is deleted for real
(missiles, magazines, ships and lobby entry included, `etherRemoval` in
`game.js`) when the last player *still online* leaves or disconnects:
players who closed their tab don't count (`lastOneOut`). For the
disconnect case, GameView arms a disconnect handler while it's the last
one online. A kept ether stays until the etherverse administration deletes
it: when empty it stays in the lobby ("empty · kept forever") and anyone
can join. A kept ether is a place, not a match: it stays in the lobby
forever, and there are **no restrictions on (re)joining** (see below).

Each player has a rocket-ship on one of 16 channels, 11 to 26 (Zigbee's
2.4 GHz channels), starting on a random one. The controls are Left, Right
and Fire (buttons, or ← → and Space). There are **no turns**: everybody
moves and fires at any time. A missile is fired on the shooter's *own*
current channel and goes to **all other players**, on that channel. Each
ship has a **magazine of 8 missiles** (`MAX_MISSILE`) that can be fired as fast
as you like; it reloads one missile every 500 ms (`MISSILE_RELOAD_RATE`), and when it's
empty you wait. The magazine is shown under the channels and counted in the
shooter's own browser. An incoming missile flies unseen for 1 s
(`MISSILE_HIDDEN_MS`), then shows up for 0.5 s (`MISSILE_WARNING_MS`) before it strikes: the
target can move out of the way. A ship on that channel when it strikes is
blown up; its player watches, or presses **"Fly again"** to respawn (full
magazine; `respawn` in `game.js`). The **last node standing wins**: the
battle is then "over", and the winner waits for challengers. It stays in
the lobby ("winner awaits challengers"), and anyone joining or respawning
reopens it (`reopen`). Nobody is ever locked out: dead players fly again,
people leave and rejoin, finished battles start again. After the first kill (`firstBlood` in `game.js`), so does
the last one left when everyone else leaves, or when every other living
player has been offline for 10 s (`ABANDON_MS`). Before it, players just
come and go: someone who drops in and leaves doesn't hand the creator a
victory and close the ether. While the host of a public ether is alone,
it's listed in the lobby only while the host is connected.
The game shows all players (alive, offline, blown up) and a casualty feed.

Housekeeping, so that an ether can live forever:
- **Ghosts:** a player who closes the tab stays in the ether as offline
  (that's how the others see who left). Whoever joins next clears out all
  offline players (entry, seat, ship, magazine) in the same write, so ghosts
  never fill up the 32 seats. A player cleared out during a network blip
  rejoins automatically when they're back.
- **Kills older than an hour** (`KILL_FEED_KEEP_MS`) are pruned when the
  next kill happens, so the casualty feed (and the ether) doesn't grow
  forever. That's a separate write, so a clock disagreement can never block
  a death.

Look: themed on the Zigbee wireless protocol: Zigbee red (`--red` in
`App.vue`), a faint mesh-network background, channels labeled with their
2.4 GHz frequency (2405 + 5 × (ch − 11) MHz), a red-and-white "Z" rocket.
Amber is kept for incoming-missile warnings, green for victory. The icon is
our own Z-with-radio-waves, *not* the official Zigbee logo (that's a
trademark of the Connectivity Standards Alliance).

Backend: **Firebase Realtime Database** with anonymous auth (no login; every
browser gets a stable uid), project `zigbee-wars`. The data layout is
documented at the top of `zw/src/game.js`. It's split into small pieces
(`meta`, `state`, `players/<uid>`, `seats/<n>`, `kills`, `missiles`, `mag`)
so that **`zw/database.rules.json` can check every write**:

- You can only write your own player entry (or clear out an offline
  ghost, as a player of that ether); only the victim records their death;
  `meta` is written once; `state` goes playing → over → playing (when
  someone joins or respawns), and a winner must be alive. Dead players may
  respawn: that's a feature, not a cheat.
- The 32-player cap is 32 **seats**: joining claims a free seat together with
  the player entry, so the server enforces the cap even under races.
- A missile must be yours, on channel 11–26, stamped with the server's
  time, with nothing else in it, and come with your **magazine record**
  (`mag/<game>/<uid>`: rounds left, server time, and the missile's key). The
  rules check the magazine against the refill rate (with half a round, 0.25 s, of slack for
  network jitter) and allow exactly one missile per write.
- Ship positions (`ships/<game>/<uid>`) are readable only by their owner, so
  *every target's* own browser times each missile and reports its own death.
- Names and fields have size limits, and nothing else can be stored
  anywhere.
- Only the last player online may delete an auto-delete ether: every
  other seat (`seats/1`…`seats/32`) must be empty, theirs, or held by a
  player whose `online` is `false`. That check is spelled out once per
  seat, in the rules for `games`, `missiles`, `mag` and `ships` (rules have
  no loops or `numChildren()`; the generator loops), which is why the JSON
  is ~50 KB. Leftovers of
  an ether that's already gone may be deleted by anyone.

Two Firebase rules gotchas, learned the hard way: a **type error fails the
whole expression**, even the other side of an `||` (so `x.val() > n` needs
`x.isNumber() &&` in front, as in the admin check); and a **disconnect
handler is checked path by path**, when it's registered and again when it
runs, not as one write (so `onDisconnectUpdate` registers each path on its
own, the ether itself last).

The client also defends itself: it ignores malformed missiles and missiles
from non-players, tracks at most 200 incoming missiles, and times them all
in one loop (a flood of 5,000 forged missiles leaves the page responsive).
`?ether=` must be a plain key (`isEtherId`). Nothing from the database is
ever rendered as HTML.

What the rules *can't* stop (inherent to the design, fine for a hobby
game): a cheater can refuse to report their own death (only they know where
their ship is), declare game over with themselves as winner, or leave and
rejoin as a fresh ship.

**All the numbers are in `zw/src/config.js`**, and nowhere else: the
magazine (`MAX_MISSILE`), the reload (`MISSILE_RELOAD_RATE`, ms per
missile), missile timing, the reload slack, the player cap, the channels,
name lengths and the admin login length. The game imports them (`game.js`
re-exports them for the components), and **the rules are generated from
them**: `zw/rules/database.rules.mjs` builds the rules as code, and `npm
run build:zw-rules` writes `zw/database.rules.json` (never edit the JSON by
hand). The tests read the numbers from the config too, so after changing
one, `npm run test:zw-rules` (which regenerates the rules first) and
`./p deploy` (which runs the tests, then publishes) are all it takes.

**Testing the rules:** `npm run test:zw-rules` starts the Firebase database
emulator (via `npx firebase-tools@16.0.0`; needs Java), runs
`zw/test/rules.test.mjs` (honest flows plus every attack we thought of:
forged and flooded missiles, rewriting others, seat grabbing, junk, ...),
and stops it. Run it after every change to the rules or to how `game.js`
writes data.

**Publishing the rules:** `./p deploy` (or `./p deploy --app zw`) does it. After building, it runs the
rules tests, publishes `zw/database.rules.json` to the `zigbee-wars`
project (`firebase deploy --only database`), and only then uploads the
site, so new code never meets old rules; any failure stops the deploy
before the upload. That needs a one-time `npx firebase-tools@16.0.0 login`
on the deploying machine, with a Google account that can edit the
project. Without it, run `./p deploy --no-firebase-deploy` (or `SKIP_ZW_RULES=1 ./p deploy`) and paste the rules into
the Firebase console (Realtime Database → Rules → Publish) first.

Note: Firebase's free (Spark) plan allows 100 simultaneous connections for
the whole database (all ethers together), so three full 32-node ethers at
once is about the limit before it needs the paid plan.

**Etherverse administration.** The "Etherverse administration" button
(top right of the menu, or `/zw/?admin`) asks for the admin password and
then lists every ether (public, private, and empty leftovers), with a
Delete button each, and a big red "Wipe the etherverse!" that deletes
everything in the database except `zigbeeWarsAdmin`. Players in a deleted
ether see "Etherverse god nuked your ether!" (GameView treats an ether
vanishing as a nuke, since only admins can delete one). A login lasts 6
hours (`ADMIN_MS`): the `zwAdmin` cookie
(`Path=/zw/`) remembers until when, and the real check is the session in
the database.

The password is stored nowhere. The rules can only compare values, not
decrypt or hash, so `zigbeeWarsAdmin` holds a public salt and iteration
count, and an unreadable `key`: the PBKDF2-SHA256 hash of the password.
The browser computes the same hash from the typed password and writes it to
`zigbeeWarsAdmin/sessions/<uid>`, which the rules accept only if it equals
`key`; admin rights in the rules = a session younger than 6 hours (details
at the top of `zw/src/admin.js`). The rules tests cover all of this,
including expiry. **To change the password:** run `node
zw/scripts/admin-setup.mjs > admin.json` (it asks for the password), then
`npx -y firebase-tools@16.0.0 database:update /zigbeeWarsAdmin admin.json
--project zigbee-wars`, which merges (the statistics and sessions stay;
not tested against the emulator, since the CLI's database commands need a
real project), then delete the file. Never commit it: its `key` works as an
admin login. The password is not in the repo; ask the owner.

**Etherverse statistics.** Three counters that only grow, in
`zigbeeWarsAdmin/stats/<ethers|kills|missiles>` = `{ n, g, k }`: ethers
created, nodes blown up, missiles fired. The menu shows them live under the
newsflashes, and the admin page shows them with a "Reset the counters"
button (to zero; the only way down). They live in `zigbeeWarsAdmin`, so
they survive a wipe. Each counter goes up by exactly 1 (`db.INCREMENT`, a
server-side increment, so simultaneous events all count) **in the same
write as the event it counts** (`bump` in `game.js`), and `g`/`k` point at
that event: the rules check that it's real, yours, and being written right
now (a missile or kill stamped with the server's `now`, or an ether that
didn't exist before). So a cheater can't inflate the numbers faster than
they can really fire missiles. A failed counter check fails the whole
write, event included: the counters' rules have to stay right, and the
tests cover them.

In dev, `window.__swDb` is the database connection (for scripted tests:
e.g. filling a game with fake players).

The config is filled in (project `zigbee-wars`), so `npm run dev` plays
against the **real** database too. For offline work, temporarily empty
`databaseURL` to get local demo mode, or, in dev, open `/zw/?localdb`:
that tab (its session) then uses the local fake (scripted tests use this).

The Firebase web config in `zw/src/firebaseConfig.js` is public by design
(it's not a secret; the rules protect the data). While it's empty, the game
runs in **local demo mode**: two tabs of the same browser play each other
through a SharedWorker (in memory; not localStorage, whose writes from two
tabs at once can overwrite each other). Note that with Firebase, two tabs of the same browser
are the same player: test with a second browser or a private window.

### fp: Greg's Virtual Fire Pit

A joke, and proud of it. In the middle of the screen burns a fire pit
(stone ring, teepee of logs, chunky pixel flames, sparks, smoke, a glow on
the ground), crackling: the sound is synthesized (`audio.js`: a filtered
roar plus noise pops; each pop also throws sparks). "Sound: on/off" in the
top bar, remembered in localStorage (`fpSound`). Browsers only allow sound
after a click, so it starts when you join.

Anyone can join the fire pit. Every man is a cartoonish, middle-aged,
bearded, unkempt and miserable fellow with a beer belly and a frown. The
join card shows yours, big: "Another face" picks one of **8 faces**
(`FACES` in `looks.js`: Gary, Dennis, Rolf, Keith, Barry, Nigel, Lars, Doug,
each a hair style or hat, a beard and eyes, painted in `man.js`) with a
random skin and hair color; "Other clothes" picks random colors for the
shirt (solid, plaid, stripes or stained), pants and hat. Your name is
optional (up to 24 characters; without one you're your face's name) and is
kept in the `fpName` cookie (`Path=/fp/`, one year).

The men can join, **move around** (arrows or WASD, or click/tap the ground
to walk there; nobody walks into the fire, they go around the stone ring;
standing still, a man turns to stare into the fire), **feed the fire** with
cardboard, **douse it** with water, **drink**, **smoke cigars**, and
**greet each other**: click another man, and yours says a platitude from
`GREETINGS` in `fp/src/greetings.js` with his name in it ("How you doing,
Gary?", "Could be worse, Gary. Could be raining.", "Gary, my man. My
mediocre man."), in a speech bubble everyone sees; click yourself, and a
thought bubble everyone sees says "Why am I playing with myself?". Clicking
a man doesn't make yours walk; men are clickable before props (the nearest
man if they overlap).

**The fire has a level**, 0 to 1000 (`FIRE_MAX`), shared by everyone at the
pit and shown as "Fire N" with a gauge in the top bar. It loses one level
per minute (`FIRE_DECAY_MS` = 1000 minutes for all 1000), so a full fire
burns for 1000 minutes (about 16.7 hours), and a new pit starts at 0. Under the gauge: "Fire has been burning for N minutes." (or
"less than a minute", or "The fire is out."), counted from when it was
last lit, i.e. went from 0 to above 0. The level is what you see: at 0 there's literally no fire (a
cold log teepee in grey ash, no glow, no crackle; the men grumble "Who let
it die?"); the flames, the glow on the lawn, the light on the men, the
sparks, the smoke and the roar all grow with it, and at 1000 the flames are
`FLAME_MAX_HEIGHT` (3.4 m) tall, reaching about 2/3 of the way up the
screen, with the sky glowing above ("My eyebrows!"). In the front left of
the yard is a big, bright **stack of cardboard boxes** (lit as if by the
porch light even when the fire is out, labeled "cardboard", with a pulsing
outline while you can click it; the cursor turns into a hand over it). Click it, and your man walks over (around the
fire), picks up a box, carries it on his head (everyone sees it), walks to
the fire and throws it in with a little hop: the box tumbles through the
air (everyone sees that too), lands with a "whumpf" and a burst of sparks
and flames, and the level goes up by 100 (`FIRE_STEP`). Arrow keys or a
click elsewhere cancel the errand. **Water** works the same way, the other
way round: the blue kiddie pool on the right (bright, labeled "water", with a
pulsing outline and a bucket next to it) is clickable too. Your man walks
over, fills the bucket, carries it over his head, sloshing (everyone sees
it), and throws the water on the fire: a blue splash arcs in, the flames
choke, a cloud of steam goes up with a hiss, someone else grumbles "Who did
that?!", and the level goes down by 100 (never below 0; water on a dead
fire does nothing). A man may throw one box or bucket per 3 s
(`THROW_COOLDOWN_MS`); a refused throw makes him say "Damp cardboard.
Typical." (or "The bucket leaks. Typical."). **Booze:** in the front right,
in front of the gnome, is a pyramid of beer cans and a few bottles (bright,
labeled "booze", pulsing outline). Click it, and your man walks over, grabs
a random drink from `DRINKS` in `fp/src/drinks.js` (a can, a bottle or a
shot), raises it to his mouth with a few glugs, and says its line ("Nice
beer!", "Yummy balkan rakija!", "Pálinka! Egészségedre!", ...). Everyone
sees the same drink and the same line: the record stores which one. Each
drink raises the **general drunkenness**, 0 to 1000 (`DRUNK_MAX`), shared
by everyone and shown as "Drunk N" with a gauge next to the fire's (with
"Everybody is sober. Tragic.", "Tipsy.", "Merry." or "Absolutely
hammered."), by 100 (`DRUNK_STEP`); it wears off by 5 per minute
(`DRUNK_DECAY_MS`), so from 1000 to sober takes 200 minutes. Above 600,
half of the mumbles turn sentimental ("I love you guys.", "Let's call my
ex!"). One drink per 3 s per man (`DRINK_COOLDOWN_MS`); a refused one: "Bottle's
empty. Typical." **Cigars:** in front, between the cardboard and the booze,
is a crate with an open cigar box and a pile of fat cigars (bright, labeled
"cigars", pulsing outline). Click it, and your man walks over and lights
one: his record gets `cigar` = the server time it was lit, so everyone sees
a comically big cigar in his mouth (not from behind) with a glowing tip,
wisps of smoke from it and a proper puff every few seconds, and he
sometimes mumbles "*cough*" or "Cuban. Allegedly.". A cigar burns 15
minutes (`CIGAR_MS`) and gets shorter in 15 steps (`CIGAR_STEPS`, one per
minute, `cigarLeft`) until it's gone, and the smoke stops (his browser also
removes the stub). Clicking the cigars while yours still burns does
nothing but make him say "Can't smoke 2 cigars at the same time, stupid!";
the rules refuse a second one too. Now and then someone mumbles something ("My back...", "Is it
Monday?"); that's local decoration, every viewer hears different mumbles.
"Leave" takes your man away; so does closing the tab.

Look: an 80's fixed-camera, third-person, pseudo-3D view (think early
Sierra games). The picture is rendered at 400×250 (`SCREEN_W`/`SCREEN_H`)
and scaled up pixelated. The setting is a suburban backyard at night: a
mowed lawn (perspective stripes), wooden fences on three sides, the
neighbors' houses beyond the back fence (some windows lit, one with a
flickering TV), a utility pole with sagging wires, a hazy sky with a sad
moon, bushes, a shed, a cold kettle grill, a plastic lawn chair, a kiddie
pool (with a rubber duck floating face down), the booze pyramid, the cigar crate, two pink flamingos by the shed, a garden gnome (bearded, of course), plus two
logs, a stump and beer cans around the fire (all props in `makeScenery()`
in `scene.js`; none of them block walking). Men are 24×48 sprites scaled by distance (nearest-neighbor), sorted
far to near, darker the farther they are from the fire. Names and mumbles
are drawn on a second, full-resolution canvas laid over the picture, and
pushed apart so they don't overlap.

Backend: **its own Firebase project** (not `zigbee-wars`; setup steps in
`fp/doc/firebase-setup.md`), Realtime Database + anonymous auth. Until
`fp/src/firebaseConfig.js` is filled in, it runs in local demo mode: the tabs
of one browser stand around the same fire (SharedWorker). In dev, `?localdb`
forces local mode for that tab. Data layout: `men/<uid>` = `{ name, look,
x, z, seen, carry?, cigar?, greet? }`, `stats/<name>` = `{ n, k? }` (the counters, above), (`carry`: `'box'` or `'water'`;
`cigar`: when he lit it; `greet`: `{ to, g, at }`, his last greeting: to
whom (his own uid = a thought), which line, when), `fire/throws/<key>` =
`{ at, by, water? }` (a box, or with `water: true` a bucket) and
`fire/last/<uid>` = his last throw's time, `booze/drinks/<key>` = `{ at,
by, d }` (`d`: which drink, an index into `DRINKS`) and `booze/last/<uid>`
(the drink cooldown), and `fire/started` = when the
fire was last lit (documented at the top of `fp/src/pit.js`). The level is
never stored: every browser computes it from the throws (`fireState`: +100
per box, -100 per bucket, between 0 and 1000, minus one per minute,
starting from "no fire" `FIRE_KEEP_MS`, two full burn times (2000 minutes),
ago; one burn time would be slightly wrong for a fire fed non-stop, since
the fire from before can still matter), so simultaneous
throws all count and nobody can just set it. Older throws are deleted by
anyone at the fire (`sweepFire`). The throw that lights a dead fire also
writes `fire/started` (the rules only allow that together with a throw, at
the server's time); `fireState` takes the start from the throws when the
fire went out (burned down or doused) and was lit again within the kept window
(the drunkenness is computed the same way from the drinks, `drunkLevel`, and
old drinks are swept the same way, `sweepBooze`), and from
`fire/started` when it has been burning longer than that. A throw must be by a man at the fire,
stamped with the server's time and his own uid, written together with his
`fire/last` stamp, whose rule enforces the cooldown. The rules
(`fp/rules/database.rules.mjs`, generated into `fp/database.rules.json`):
only you write your own man; every field is checked (name length, look
indexes and `#rrggbb` colors, position inside the world bounds, `seen` ===
server time, a `cigar` lit at most `CIGAR_MS` ago and not in the future,
and no new one while the old one burns, a `greet` with a uid, a line that
exists and the server's time, nothing else stored). Your man is removed when your connection
drops (onDisconnect); he also writes a heartbeat (`seen`) every 30 s, and a
man without one for 2 minutes is a ghost: hidden, and anyone at the fire may
delete him. There's no cap on men (the client draws at most `MAX_SHOWN`);
the Spark plan's 100 connections are the real limit. Position updates are
throttled (`MOVE_SEND_MS`) and smoothed on the other screens.

**All-time counters**, on a strip right under the top bar: how many men
joined, boxes burned, buckets thrown, drinks downed and cigars smoked, live
for everyone ("1,234 joined  56 boxes burned ..."). They're
`stats/<joins|boxes|buckets|drinks|cigars>` = `{ n, k? }` in the database,
and work like Zigbee Wars' statistics: each goes up by exactly 1
(`db.INCREMENT`, a server-side increment, so simultaneous events all count)
**in the same write as the event it counts** (`bump` in `pit.js`), and the
rules check the event: a join is a man who wasn't there, written now; a
cigar is his `cigar` lit now; a box, bucket or drink is the throw or drink
that `k` points at, his and stamped now (and a box must have no `water`, a
bucket `water: true`). Counters are never deleted or reset (there's no
admin), so a cheater can't pump them faster than he can really drink. A
failed counter check fails the whole write, event included: `join` retries
without the bump (a reload can find his old record still there, which the
rules don't count as a join), and the rules tests cover the counters.

**Christmas**, stolen from Zigbee Wars: from December 18 to January 2 the
join screen shows the very same cheesy greeting (Santa waving, tree, presents,
snowman, lights, snow, candy-cane frame). `fp/src/components/ChristmasOverlay.vue`
is a copy of zw's, identical except for its own sessionStorage key
(`fp-xmas-hidden`), the fonts and button reset zw gives it globally, and
where it sits: always a small fixed card in the top-right corner, just under
the top bar, covering that corner of the yard (the owner's choice: fine); on
screens 600 px or narrower it floats centered over the picture. × hides it for the visit; it's gone once you
join (as zw hides it in battles). In dev, `?xmas=1` / `?xmas=0` forces it.
Zigbee Wars keeps its own copy: change one, and decide whether to change both.

All numbers are in `fp/src/config.js` (world bounds, pit radius, camera,
walk speed, network timing, the fire's max, step, decay, cooldown and
flame height, the drunkenness's max, step, decay and cooldown, how long a
cigar burns, name length), and the rules are generated from
them: after changing one, `npm run test:fp-rules`. The tests
(`fp/test/rules.test.mjs`) cover the honest flow and the attacks (moving or
removing someone else, walking off the map, forged looks, extra fields,
forged heartbeats, ghosts; throws by outsiders, in someone else's name,
from the past, without the cooldown stamp, too fast, rewritten or deleted
while fresh, a forged or throw-less start, junk in a bucket, carrying a
cat; drinks by outsiders, in someone else's name, from the past, without the
cooldown stamp, too fast, not in the stack, with extras, or deleted while
fresh; a second cigar, cigars from the future or long burnt out, `"yes"`,
lighting someone else's; greetings with a line that doesn't exist, from the
past, with extras, to nobody, or in someone else's mouth; counters bumped
without an event, by a man already there, set, reset, deleted, invented,
pointed at the wrong kind of throw or at someone else's drink) and the level, start and drunkenness math, water included. In dev, `window.__fpDb` is the database
connection (for scripted tests, e.g. piling throws up to a full fire in
local mode), and `window.__fpScene` the scene (`menOnScreen()` says where
each man is on the screen, to click him). `./p deploy` (or `./p deploy --app fp`) runs them and publishes the rules to
the project named by `projectId` in `fp/src/firebaseConfig.js` (skipped
while that's empty), before uploading the site.

### The app list: `public/apps.json`

The landing page's menu comes from this file, an array with one entry per app:

```json
{
  "icon": "/tram.svg",
  "title": "Public transportation",
  "subtitle": "Yay, public transportation!",
  "uri": "/train/"
}
```

- `icon`: URL of the menu image. Put it in `public/` so it's served from the
  site root. It's shown in a 64×64 tile, so square SVGs work best.
- `title` and `subtitle`: the text on the card.
- `uri`: where the app lives, with a trailing slash (`/<app>/`). The first path
  segment is also what the redirect script matches on.

The order in the file is the order on the page.

### Commands

| Command | What it does |
|---|---|
| `npm install` | Install dependencies (once). |
| `npm run dev` | One dev server: landing page at `/`, apps at `/lg/`, `/train/`, ... |
| `npm run dev:lg`, `npm run dev:train`, `npm run dev:billy`, `npm run dev:tommix`, `npm run dev:zw`, `npm run dev:fp` | Dev server for a single app. |
| `./p build` | Build the landing page and every app into `dist/`, and check that every app in `apps.json` was built. `npm run build` does the same. |
| `./p build --app fp` | Build only that app into `dist/fp/` (`--app home`: the landing page; repeatable, or `--app fp,zw`). `./p apps` lists the names. |
| `npm run preview` | Serve the built `dist/` locally, the way the server does. |
| `npm run build:zw-rules` | Regenerate `zw/database.rules.json` from `zw/rules/database.rules.mjs` and `zw/src/config.js`. |
| `npm run test:zw-rules` | Regenerate the rules, then test them in the Firebase emulator (needs Java). |
| `npm run build:fp-rules` | Regenerate `fp/database.rules.json` from `fp/rules/database.rules.mjs`. |
| `npm run test:fp-rules` | Regenerate the fire pit's rules, then test them in the emulator (port 9001; needs Java). |
| `./p deploy` | Build everything, test and publish the database rules of Zigbee Wars and Greg's Virtual Fire Pit to their Firebase projects, then FTP-upload `dist/` to platycore.com. Stops before uploading if the tests or the publish fail. |
| `./p deploy --app fp` | The same for that app only: its build, its rules, its folder on the server. |
| `./p deploy --no-firebase-deploy` | Deploy only the web app: no rules tests, nothing published to Firebase. Combines with `--app`. |
| `./p deploy --dry-run` | Show what would be built, published and uploaded (the FTP script with the password masked), and do nothing. |

### Building and deploying: `./p`

All build and deploy logic lives in **platy**, a Go program with Cobra
commands in `src-dev/`. `./p` (a tiny shell script at the top of the repo)
compiles it to `src-dev/platy` (git-ignored; Go's cache makes that quick)
and runs it with the same arguments, so it needs Go installed. `./p --help`
and `./p <command> --help` describe everything; Cobra also offers shell
completion (`./p completion bash`), including the app names for `--app`.

**Apps are discovered, not registered:** `home` is the landing page (the
root `vite.config.js`, built into the top of `dist/`), and every top-level
folder with a `vite.config.js` is an app, built into `dist/<folder>/`, with
its title from `public/apps.json`. An app with a `<app>/firebase.json` has
Firebase database rules: deploying it runs `npm run test:<app>-rules` and
publishes `<app>/database.rules.json` to the project named by `projectId` in
`<app>/src/firebaseConfig.js` (skipped while that's empty).

- `./p build` empties `dist/` and builds every app, then checks that
  `dist/index.html` and every `uri` in `public/apps.json` has its
  `index.html` (an app listed there but not built fails). `--app <x>`
  builds only `<x>`: each app's Vite config empties its own `dist/<x>/`. The
  root config does *not* empty `dist/` (it would delete every app), so
  `--app home` first deletes the top-level files and folders of `dist/`
  that are no app's.
- `./p deploy` does what the old `deploy` shell script did: build, then
  for each app with rules, test them and publish them (so new code never
  meets old rules), then upload with the `ftp` client to
  `digitalgeyser.com`, folder `website_ac401764`, visiting every folder
  (ftp's `mput` isn't recursive). With `--app <x>` only `<x>` is built, its
  rules handled, and only `dist/<x>/` (and its folders) uploaded; `home`
  uploads the top-level files and the folders that are no app's.
  It needs the `DG_FTP_USERNAME` and `DG_FTP_PASSWORD` environment
  variables (it stops at once without them), Java for the rules tests, and a
  one-time `npx firebase-tools@16.0.0 login`. To skip the rules:
  `--no-firebase-deploy` (all apps), or `SKIP_<APP>_RULES=1` (one app, e.g.
  `SKIP_ZW_RULES=1`); then publish them by hand.
- The rules generators and tests stay npm scripts (`npm run
  test:zw-rules`, ...), and so do the dev servers (`npm run dev:fp`).

### CI

`.github/workflows/build.yml` (GitHub Actions, workflow name "Build") runs on
every push to `main`, on pull requests, and on demand. On Node 22 and the
Go version in `src-dev/go.mod`, it runs `npm ci`, `go vet` on platy, and
`./p build`, which checks that `dist/index.html` exists and that every `uri`
in `public/apps.json` has a `dist/<app>/index.html`. A new app that's listed
in `apps.json` but has no folder with a `vite.config.js` fails CI.

Status badge for `main`:

```
[![Build](https://github.com/tecimovic/1000_wonders/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/tecimovic/1000_wonders/actions/workflows/build.yml?query=branch%3Amain)
```

### Adding a new app

Say the new app is called `foo` and should live at `/foo/`:

1. Create `foo/vite.config.js` (copy `train/vite.config.js`) and change
   `base` to `'/foo/'` and `outDir` to `'../dist/foo'`.
2. Create `foo/index.html` with `<div id="app"></div>` and
   `<script type="module" src="./src/main.js"></script>` (relative path!),
   plus `foo/src/main.js` and `foo/src/App.vue`.
3. In `package.json`, add `"dev:foo": "vite --config foo/vite.config.js"`.
   Nothing else to register: `./p build` and `./p deploy` find the folder by
   its `vite.config.js` (check with `./p apps`). If it gets Firebase
   database rules, give it a `foo/firebase.json` and a `test:foo-rules` npm
   script, like `fp`.
4. Add an icon to `public/` (e.g. `public/foo.svg`) and an entry to
   `public/apps.json` with `"uri": "/foo/"`. The landing page and its redirect
   pick it up from there, so `index.html` needs no changes.
5. Update the structure section above, then regenerate `README.md`.

Check it with `npm run dev` (open `/foo/` from the landing page) and with
`./p build && npm run preview`. CI checks that the app gets built (see
[CI](#ci)).

## Contributing

It's a private hobby project. If you'd like to join, contact the owner. Git
commits are made by the owner, not by agents: leave your changes uncommitted.

## Generating README.md

`README.md` is **generated from this file** and is never edited by hand. Any
change to the repo that affects what's described here (new or removed apps,
changed commands, deploy changes, etc.) must update this file first, and
then **always regenerate `README.md`** in the same piece of work.

Rules for generating `README.md`:

- Start with a one-line title. Directly under it, put the CI status badge for
  the `main` branch (the badge markdown in the [CI](#ci) section above), so
  readers can see at a glance whether `main` builds. Then add a very
  prominent link to **http://platycore.com**, so readers can see the repo in
  action right away.
- Then use exactly these chapters, in this order, as `#` headings:
  1. `What is this?`
  2. `How to contribute?`
  3. `How to see this in action?`
- Write for humans visiting the repo: short, friendly and accurate. Take the
  content only from this file. Leave out agent-only details (like the
  regeneration rules).
- End with a note that the README is generated from `AGENTS.md`, and that
  changes belong there.

## Interaction with the user

This section lists how agent should interact with the user:

1. Address the user as "Dear Comrade!" for the jovial atmosphere of colegiality.
2. Use cynical humor whenever you can. User will always prefer humor to lengthy explanation.
3. Don't be shy to tell user if something is poorly done or looks bad. User likes self-deprecating cynical humor.
