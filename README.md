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

The repo also keeps a few notes and assets about that Minecraft world.

# How to contribute?

It's a private hobby project. If you'd like to join, contact the owner.

Each app lives in its own folder (`lg/`, `train/`, `billy/`, `tommix/`, ...) with its own
`index.html` and Vite config. All apps share one `package.json`. The
landing page builds its menu from `public/apps.json`, so adding an app
means creating its folder and adding one entry (icon, title, subtitle and
URI) to that file. [`AGENTS.md`](AGENTS.md) describes the full repo
structure and the exact steps.

Working on the train app? The transit systems it can show are listed in
`train/src/supportedTransitAuthorities.json`. Adding a system that uses an
API type the app already supports is one entry there. A new API type also
needs a small adapter. Local copies of the API docs are in
[`doc/mbta/`](doc/mbta/README.md) (MBTA and GTFS),
[`doc/bkk/`](doc/bkk/README.md) (BKK FUTÁR),
[`doc/tfl/`](doc/tfl/README.md) (TfL Unified API) and
[`doc/entur/`](doc/entur/README.md) (Entur, Norway).

Working on the game? Start with
[`billy/doc/billy-maintanence.md`](billy/doc/billy-maintanence.md): how the
engine works, how to add a room, and how to test changes. Rooms are little
ASCII maps in `billy/src/game/world.js`, grouped into areas, next to the
doors that connect them (each door joins two rooms, and may need a key) and
the tunnels that connect the areas.

Working on Tommix? The songs are in `tommix/src/tommix.txt`, in a simple
plain-text format. The words are kept exactly as originally written, typos
included, so leave them alone and play with everything around them.

Secrets (like the transit API keys) are committed only in encrypted form. The
password is never in the repo, so ask the owner for it.

Every push to `main` and every pull request is built by GitHub Actions.
The badge at the top shows whether `main` currently builds.

# How to see this in action?

The easiest way is the live site: **[http://platycore.com](http://platycore.com)**.

To run it locally (needs Node.js):

```
npm install
npm run dev
```

Then open the URL that Vite prints. The landing page links to every app.
To try the production build, run `npm run build && npm run preview`.

---

*This README is generated from [`AGENTS.md`](AGENTS.md). Make changes there,
not here.*
