# platycore.com

[![Build](https://github.com/tecimovic/1000_wonders/actions/workflows/build.yml/badge.svg?branch=main)](https://github.com/tecimovic/1000_wonders/actions/workflows/build.yml?query=branch%3Amain)

## 👉 See it live: **[http://platycore.com](http://platycore.com)** 👈

# What is this?

An experimentation website and hobby project, published at
[platycore.com](http://platycore.com). Nothing here is of permanent value:
apps come and go as experiments.

The site is a landing page with a menu of apps, plus several independent
Vue 3 apps:

- **[/lg/](http://platycore.com/lg/)**: *World of 1000 Wonders*, an
  interactive map of a Minecraft world (Overworld, Nether and End), with
  the world's Constitution one click away (or share it directly:
  [platycore.com/lg/constitution](http://platycore.com/lg/constitution)).
  The places are live: players with the *Map Marker* mod (a Fabric client
  mod for Minecraft Java 26.4.1, in [`lg/mod/`](lg/mod/README.md)) press
  Ctrl-M in the game, name the spot they're standing on, and it shows up
  on the map for everyone within a second. Posting is for players on the
  map's allow-list. See [How to install the Minecraft
  mod?](#how-to-install-the-minecraft-mod) below.
- **[/train/](http://platycore.com/train/)**: live public transportation
  data for **Boston (MBTA)**, **Budapest (BKK)**, **London (TfL)** and **Oslo (Ruter)**. A picker at the top
  chooses the city, and more transit systems can be added. For the chosen system it
  lists all lines (buses, subway, commuter rail, ...) grouped by type. You can pick
  any stop or station to see its upcoming arrivals and departures and, where
  the data exists, its facilities (elevators, parking, fare machines, ...). Below that, it shows
  the current service alerts in a collapsible tree. It's password-protected.
- **[/billy/](http://platycore.com/billy/)**: *Dead Set Billy*, a retro
  8-bit-style platformer starring a little capybara. Walk, jump from platform
  to platform, grab the key, and unlock the door to the next room, without
  touching the cacti, the parrots, the bats or the scorpions. Get the golden
  key in the bat belfry, swing across the river on a rope (and mind the
  parrot: capybaras swim, Billy doesn't), then hitch a ride with a condor and flap your way through a jungle
  tunnel of dangling spiders and snapping Venus flytraps to the parrot's garden. There, pick a flower
  and give it to the giant parrot guarding the way out. Doors work both
  ways, so you can always go back.
  Tap left or right and Billy keeps walking on his own (down stops him);
  jump with ↑ or Space (on a rope, jump again to let go; in a tunnel, each
  press is a flap). On a phone there are on-screen buttons. The game
  remembers where you last died: come back later and pick "Continue", or
  start from the beginning. New to it? The first time you enter a room
  or a tunnel, a little popup shows the keys (dismiss it for now, or for good).
- **[/tommix/](http://platycore.com/tommix/)**: *Tommix*, a psychedelic
  songbook for a late-1990s filk that turned The Who's *Tommy* into a rock
  opera about Linux, kernels and core dumps. All 23 songs, word for word, over
  a swirling background and a pinball table that plays itself until you grab
  the flippers (`Z` / `M`). Try "Smash the mirror".
- **[/zw/](http://platycore.com/zw/)**: *Zigbee Wars 2.0*, a rerun of an old embedded-platform game as an online battle for
  1 to 32 players per ether (no waiting room: sit in your new ether alone until company arrives). Pick a name (or be "Player N"; rude and hurtful names get
  bounced with a quip), then open a public ether (a separate battlefield, called "Ether 1", "Ether 2", ...:
  only the etherverse gods name ethers, and anyone can join from the lobby, even mid-battle) or a
  private one (send the link to your friends). Everybody flies a rocket-ship
  along the channels 11 to 26: move left and right, and fire a missile on
  the channel you're on, and it heads for *every* other player on that
  channel. No turns: everyone moves and shoots at the same time. Your
  magazine holds 8 missiles: fire them as fast as you like, then wait while
  it refills, one every half second. An incoming missile shows up half a second
  before it strikes, so if it's on your channel, move! Last node standing
  wins, until the next challenger shows up; blown-up players can fly again. Past 32 players, the ether is congested. Runs on Firebase. An
  etherverse god (behind a password) can delete ethers, or wipe them all.
  An ether vanishes when its last player leaves, unless you choose to keep
  it around forever. Live counters show how many ethers were created, nodes
  blown up and missiles fired, ever. Found a bug, or have an idea?
  [Log it as an issue](https://github.com/tecimovic/1000_wonders/issues).
- **[/fp/](http://platycore.com/fp/)**: *Greg's Virtual Fire Pit*, a big joke.
  A crackling fire burns in the middle of a suburban backyard at night
  (fence, flamingos, a garden gnome, the neighbor's TV flickering), seen through a
  fixed 80's-style 3-D camera. Join it as a cartoonish, middle-aged, bearded,
  unkempt and miserable man (pick one of 8 faces; the clothes are random;
  rude names are refused, since Greg runs a family backyard),
  and shuffle around the fire with the arrow keys or a click. The fire
  starts out dead (its level goes from 0 to 1000, and it loses one level a
  minute), so keep it going: click the stack of cardboard boxes, and your
  man fetches one, carries it on his head and throws it in (+100). At 1000
  it's big and dangerous. Too big? Click the kiddie pool, and he throws a
  bucket of water on it instead (−100, with a hiss and a cloud of steam).
  Or click the pyramid of beer cans and bottles, and he has a drink ("Yummy
  balkan rakija!"): every drink raises everyone's shared drunkenness by 100
  (up to 1000), and it wears off by 5 a minute. Or light a cigar from the
  crate: it puffs smoke and burns down for 15 minutes, and no, you can't
  smoke two at once. Click another man to say something meaningless to him
  ("How you doing, Gary?"), or click yourself and wonder why you're playing
  with yourself. Under the top bar, all-time counters keep score: how many
  men joined, boxes burned, buckets thrown, drinks downed and cigars smoked.
  The top bar shows how long the fire has been burning. Everyone at the fire shares the same fire and sees
  everyone's sighs and throws. Turn the sound on for the crackle. Around Christmas, the same cheesy Santa as in Zigbee Wars
  waves from the top-right corner of the join screen.

The repo also keeps a few notes and assets about that Minecraft world.

# How to contribute?

It's a private hobby project. If you'd like to join, contact the owner.

Each app lives in its own folder (`lg/`, `train/`, `billy/`, `tommix/`, `zw/`, `fp/`, ...) with its own
`index.html` and Vite config. All apps share one `package.json`. The
landing page builds its menu from `public/apps.json`, so adding an app
means creating its folder and adding one entry (icon, title, subtitle and
URI) to that file. Each card shows a small click counter in its corner,
kept in the site's own Firebase project (setup steps in
[`site/doc/firebase-setup.md`](site/doc/firebase-setup.md)).

Building and deploying go through `./p`, a small script that compiles and
runs **platy**, a Go command-line tool in `src-dev/` (so you'll need Go).
`./p build` builds everything and `./p build --app fp` builds one app.
`./p deploy` and `./p deploy --app fp` work the same way and also publish
an app's Firebase database rules before uploading. Add
`--no-firebase-deploy` to upload just the web app, or `--dry-run` to see
what would happen. `./p apps` lists the app names. [`AGENTS.md`](AGENTS.md) describes the full repo
structure and the exact steps.

Working on the train app? The transit systems it can show are listed in
`train/src/supportedTransitAuthorities.json`. Adding a system that uses an
API type the app already supports is one entry there. A new API type also
needs a small adapter. Local copies of the API docs are in
[`doc/mbta/`](doc/mbta/README.md) (MBTA and GTFS),
[`doc/bkk/`](doc/bkk/README.md) (BKK FUTÁR),
[`doc/tfl/`](doc/tfl/README.md) (TfL Unified API) and
[`doc/entur/`](doc/entur/README.md) (Entur, Norway).

Working on Dead Set Billy? Start with
[`billy/doc/billy-maintanence.md`](billy/doc/billy-maintanence.md): how the
engine works, how to add a room, and how to test changes. Rooms are little
ASCII maps in `billy/src/game/world.js`, grouped into areas, next to the
doors that connect them (each door joins two rooms, and may need a key) and
the tunnels that connect the areas.

Working on Zigbee Wars? Start with
[`zw/doc/zw-maintenance.md`](zw/doc/zw-maintenance.md): how the game and its
Firebase database rules fit together, where every number lives
(`zw/src/config.js`), how to test the rules in the emulator, and how to
deploy without breaking players mid-battle.

Working on the map? Its places live in its own Firebase project, lg-world
(setup steps in [`lg/doc/firebase-setup.md`](lg/doc/firebase-setup.md));
`lg/places.json` is its backup: `./p lg download` saves the database into
it, and `./p lg upload` puts the file back on top of the database.
`./p lg mod build` builds the Map Marker mod, and `./p lg allow add` lets a
player post.

Working on Greg's Virtual Fire Pit? It has its own Firebase project (setup
steps in [`fp/doc/firebase-setup.md`](fp/doc/firebase-setup.md)); until
that's configured it runs in local demo mode, where the tabs of one browser
share a fire. Its numbers are in `fp/src/config.js`, and the faces in
`fp/src/looks.js` and `fp/src/man.js`.

Working on Tommix? The songs are in `tommix/src/tommix.txt`, in a simple
plain-text format. The words are kept exactly as originally written, typos
included, so leave them alone and play with everything around them.

Secrets (like the transit API keys) are committed only in encrypted form. The
password is never in the repo, so ask the owner for it.

Every push to `main` and every pull request is built by GitHub Actions
(with `./p build`).
The badge at the top shows whether `main` currently builds.

# How to see this in action?

The easiest way is the live site: **[http://platycore.com](http://platycore.com)**.

To run it locally (needs Node.js, plus Go for builds):

```
npm install
npm run dev
```

Then open the URL that Vite prints. The landing page links to every app.
To try the production build, run `./p build && npm run preview`.

# How to install the Minecraft mod?

The *Map Marker* mod lets you add places to the
[World of 1000 Wonders map](http://platycore.com/lg/) from inside
Minecraft. It runs only in your own game: nothing gets installed on the
Minecraft server, and the other players don't need it.

1. **Install Fabric Loader** for Minecraft **26.4.1**: run Fabric's
   installer from [fabricmc.net/use](https://fabricmc.net/use/), choose
   "Client" and version 26.4.1. It adds a Fabric profile
   ("fabric-loader-…-26.4.1") to the Minecraft Launcher.
2. **Get two jars:** **Fabric API** for 26.4.1 from
   [Modrinth](https://modrinth.com/mod/fabric-api) (pick the file for
   26.4.1), and the mod itself:
   **[platycore.com/lg/lgmap.jar](http://platycore.com/lg/lgmap.jar)** (or
   the "⛏ Mod" button on the map).
3. **Put both into your mods folder** (create it if it isn't there):
   - Windows: `%APPDATA%\.minecraft\mods`
   - macOS: `~/Library/Application Support/minecraft/mods`
   - Linux: `~/.minecraft/mods`
4. **Start Minecraft with the Fabric profile**, join any world or server,
   and press **Ctrl-M**. The first time, it tells you you're not on the
   map's allow-list yet: click **Copy my id** and send the id to the map's
   owner, who adds you.
5. **Mark places:** stand where you want, press **Ctrl-M**, type a name,
   click the type button until it shows the right type, add features if you
   like (comma-separated), and click **Post to the map**. It shows up on
   [platycore.com/lg](http://platycore.com/lg/) within a second. You can
   post once every 5 seconds. Posts can't be edited or deleted from the
   game, so ask the owner if you made a typo.

Good to know:

- You can change the key in Options → Controls → Key Binds → "World of 1000
  Wonders". To use it without Ctrl, set `"requireCtrl": false` in
  `config/lgmap.json` (in your `.minecraft` folder).
- **Keep `config/lgmap-signin.json`.** It's the mod's identity: lose it, and
  you get a new id that has to be put on the allow-list again.

For the map's owner: `./p deploy --app lg` builds the mod and publishes
it at that link, `./p lg mod install` puts it straight into your own mods
folder, and `./p lg allow add <id> <name>` lets someone post. More in [`lg/mod/README.md`](lg/mod/README.md).

---

*This README is generated from [`AGENTS.md`](AGENTS.md). Make changes there,
not here.*
