# Dead Set Billy: maintenance guide

Read this before working on Billy. It's meant to replace reading the source:
open a file only when you're about to change it.

**The game:** Billy, a little cartoon capybara on two legs, walks and jumps through tile rooms
(retro 8-bit platformer style, our own art). The world is two **areas**,
linked by a **tunnel**. The "Wake up area" has three rooms:

1. **"The start of the journey"**: he climbs two platforms, collects the key (an object: it goes into his inventory),
   and goes through the door in the right wall, which unlocks once he has the
   key. A parrot (a green blue-fronted amazon) flies back and forth at the key's height, so
   the jump for the key needs timing.
2. **"The bat belfry"** (harder): the door he came in by (left wall, bottom) stays open and leads back to the first room. He climbs a tower of
   platforms past two bats flying up and down and a scorpion patrolling the
   middle platform, to a golden key on the top-left ledge, then back across to
   the exit high in the right wall, which the golden key opens. It leads to:
3. **"Over the river and far away..."**: a river (water: deadly) between two
   banks, too wide to jump. A rope hangs from a branch over it and swings.
   Billy jumps onto it, hangs on, and jumps off onto the far bank, while a
   parrot flies across at the rope's height. In the right wall is the mouth
   of a tunnel (`T`):
4. **"The jungle tunnel"** (a tunnel, not a room): a flappy-style
   flight through the rainforest: a leaf canopy above (scorpions lurk in
   it), a swamp below (crocodiles and anacondas), and in pairs, spiders
   dangling on threads from above and giant thorny Venus flytraps rising
   from below. A condor carries Billy in its talons. The screen scrolls right
   to left, gravity pulls them down, and each press of jump makes the
   condor flap upwards. He flies through the gaps of 8 spider/flytrap
   pairs; touching any of them, the canopy or the swamp is a crash. It leads to
   the "End area":
5. **"The parrot's garden"**: he climbs two platforms to a flower guarded
   by a scorpion, jumps a cactus, and walks into the giant parrot that sits
   in front of the way out. He *gives* it the flower (it leaves his
   inventory), the parrot hops up and sits above the open doorway, flower
   in its beak, and walking through it is "Billy is free!", the end of the game.

Everything deadly is a monster (the cactus too), or water. Touching one kills him: he blinks red, then
morphs into a "RIP" gravestone, and a "Billy has died" screen shows that
monster's death message ("Mind the cactus.", or for water "Capybaras are
excellent swimmers. Billy is not.", or for a tunnel crash one per thing hit, e.g. "A Venus flytrap snapped.
Flytraps are not vegetarians.") and offers to try the room
(or tunnel) again (from where he entered it, with what he had then).

URL `/billy/`. Run: `npm run dev:billy`. Build: `npm run build`.

The browser remembers the game: every time Billy dies, where he is (the
room or tunnel, how he got in, his inventory) is saved in localStorage, so
coming back to the page shows "Welcome back!" with **Continue** (Enter,
the default) or **Start from beginning**, which asks "Are you sure?
Progress will be lost." (Enter/Escape: no) first. "Start over" under the
room asks the same; winning also starts the next visit from the beginning.

---

## 0. The object model

- **Areas** (`AREAS` in `world.js`): a cluster of rooms and the doors
  between them: `{ id, title, rooms: [...], doors: [...] }`. The game starts
  in the first room of the first area. Today: "Wake up area" (three rooms)
  and "End area" (one room).
- **Rooms** (an area's `rooms`): a 32×16 character map (walls, platforms,
  water, door sides, tunnel mouths, the start), plus the room's **objects**
  (things to pick up, like keys), **monsters** and **ropes**. Sprites are
  drawn from those. Room ids are unique in the whole world.
- **Doors** (an area's `doors`): not part of any one room. Each door
  links **two rooms of its area, one on each side**: `sides: [{ room, col, row }, { room, col, row }]`,
  where (col, row) is the top `D` tile of that side in that room's map, and
  `room: null` is the outside (going out that way ends the game). A room is
  linked to one or more doors (the ones with a side in it). A door can't
  leave its area (`checkWorld` throws): that's what tunnels are for.
- A door is **locked** if it has a `key` (an object type): locked and solid
  until that key is found and in the inventory, then open for good. A door
  **without `key` is never locked.**
- A door with `gift: true` (and a `key`) wants the key **given**: picking
  the key up doesn't open it; walking into it while carrying the key does,
  and the key leaves the inventory. Once given, it stays open for the rest
  of the game (`given` in the engine). The giant parrot is one.
- A door's `look` picks its art: `'door'` (default: wooden door, padlock
  when locked) or `'parrot'` (the giant parrot, 24×32, drawn from the D
  column rightwards over the wall: leave 2 wall columns right of it).
- A door with `invisible: true` is **never drawn**: its `D` tiles show the
  background, so it looks like a gap in the wall, and Billy just walks
  through. It's always unlocked (`checkWorld` throws if it has a `key`).
  No door uses it right now (the river's exit was one; it's a tunnel now).
- **Tunnels** (`TUNNELS` in `world.js`): what doors are to rooms, tunnels
  are to areas. Each links **two areas**: `sides: [{ area, room, col, row }, ...]`,
  where (col, row) is the top `T` tile of its mouth in that room. Never
  locked, never solid. Walking into a mouth starts the **flight** through
  it (`tunnel.js`); making it through puts Billy just inside the mouth at
  the other end. Crashing kills him, and "try again" restarts the flight.
- Billy goes in on one side of a door or tunnel and comes out on the other,
  just inside it. So every door and tunnel works both ways.

---

## 1. How the engine works

### Files (`billy/src/`)

| File | Role |
|---|---|
| `game/engine.js` | `createGame(canvas, inputState, { onStatus })` → `{ start, stop, restart }`. Fixed 60 fps loop, rooms vs. tunnels (`place`), game states, object pickups/inventory, doors (gift doors too), tunnel mouths, monster touches, drawing (rooms, the giant parrot, tunnel flights). |
| `game/player.js` | `PHYSICS`, `createPlayer(room)`, `updatePlayer(p, input, room, ropes)`, `letGo(p)`, `hitbox(p)`. Movement, collisions, hanging on ropes. No DOM. |
| `game/room.js` | `TILE=8`, `COLS=32`, `ROWS=16`, the tile legend and object model, `parseRoom(data, areaDoors, TUNNELS)`, `checkWorld(AREAS, TUNNELS)`. No DOM. |
| `game/world.js` | The world: `AREAS` (each: `rooms` with title, description, colors, ASCII map, objects, monsters, ropes; and `doors` with key, gift, look, two sides) and `TUNNELS` (title, description, colors, course, two sides). No DOM. |
| `game/tunnel.js` | The flight: `FLIGHT` (tuning), `tunnelCourse(course)`, `createFlight(course)`, `updateFlight(f, input)`, `flightHitbox(f)`, `pillarScreenX(f, p)`, `TUNNEL_CRASH_MESSAGE`, `TUNNEL_SCREEN`. No DOM. |
| `game/objects.js` | `OBJECT_TYPES` (name, size, hitbox and `onCollect` per type), `createObjects(room)`, `objectHitbox(o)`, `collectObject(o, game)`, `objectName(type)`. No DOM. |
| `game/ropes.js` | `ROPE` (grab/launch tuning), `createRopes(room)`, `updateRope(r)`, `ropeAngle`, `ropePoint(r, s)`, `ropeVelocity(r, s)`, `ropeTouch(r, box, handY)`. No DOM. |
| `game/monsters.js` | `MONSTER_TYPES` (size, hitbox, death message and movement per type), `createMonsters(room)`, `updateMonster(m, room)`, `monsterHitbox(m)`, `deathMessage(m)`. No DOM. |
| `game/sprites.js` | All pixel art as strings → offscreen canvases. `billySprite`, `objectSprite(o, frame)`, `objectIconUrls()`, `tileSprites`, `waterSprites`, `ROPE_COLORS`, `doorSprites`, `monsterSprites(colors)` (→ `m => canvas`), `deathSprite`, `giantParrotSprites()`, `tunnelMouthSprite()`. |
| `game/input.js` | `createInput()` → `state = { walk: -1/0/1 (sticky), jump: bool (held) }`, `set(action, on)`, `attach/detach`. |
| `components/GameScreen.vue` | Inventory bar (4 slots, above the room's top-left; icon and name per object type), canvas scaled by the largest whole number that fits (`image-rendering: pixelated`), the room's (or tunnel's) title (bold), the area ("A → B" in a tunnel), "room N of M" in the area (or "gap N of M" in a tunnel) and description underneath, the first-visit help (the controls, the first time this visit Billy enters each room / tunnel, unless `hideHelp` or the session's `dismissedHelp` says not to; the game is paused (`game.stop()`) until "Dismiss", "Dismiss, don't show again" or Enter/Escape; on narrow screens it covers the page), the "Fly, Billy, fly!" hint before the first flap, the "Welcome back!" overlay (only when `game.resumed`: Continue / Start from beginning) and the "Are you sure?" confirmation (`confirmStart`, above every other overlay; also from the "Start over" link), "Start over", win/death overlays (the death overlay shows `deathMessage`), touch buttons (◀ ■ Jump ▶, touch screens only), Enter/R restarts. |
| `App.vue` | Header: "← All apps", title, controls hint. |
| `preferences.js` | **All user preferences**, as one JSON object in localStorage (`billy.preferences`): `DEFAULTS`, `loadPreferences()`, `savePreference(name, value)`. See "Billy development guide" in section 3. |

Data flow: `input.js` → `input.state` → `engine.update()` → `onStatus({ state, place, placeId, areaTitle, roomTitle, roomDescription, roomNumber, roomCount, inventory, deathMessage, flight })` → `GameScreen.vue` (`flight`: null in a room, `{ phase, passed, total }` in a tunnel). `onStatus` fires only on changes, not every frame.

### Loop and states (`engine.js`)

- `requestAnimationFrame` accumulates real time and runs fixed 1/60 s updates (at most 5 frames of catch-up after a stall). Then it draws.
- `place` is `'room'` or `'tunnel'`; `update()` runs `updateRoom()` or `updateTunnel()`, `draw()` runs `drawRoom()` or `drawTunnel()`.
- **In a room**, every update, in every state, first moves all monsters (`updateMonster`) and ropes (`updateRope`): they keep going while Billy dies and after.
- Each `playing` room update then: `updatePlayer(player, input, room, ropes)` → if `player.blocked`, set `input.walk = 0` → `touchedMonster()`, else `inWater()` (if either: `dying`, with `killedBy` = the death message; `letGo` drops him off a rope) → `collectObjects()` → `giveGifts()` (a locked gift door he touches, within 1 px, while carrying its key: the key leaves the inventory, the door opens, `given[door.id] = true`, `door.givenAt = frame` for the parrot's hop) → a tunnel mouth his middle is in: `enterTunnel()` → an open door his middle is in (`walkingThrough`): `enterRoom()` of the room on the door's other side, through the same door; if that side is the outside → `won`.
- **In a tunnel**: `updateFlight(flight, input)` (see Tunnels below). `crashed` → `dying` (`killedBy` = `TUNNEL_CRASH_MESSAGE`); once he has `landed`, the death animation runs → `dead`. `through` → `enterRoom()` of the room at the tunnel's other side, coming out of its mouth there. Status is sent when the phase or the pillars passed change.
- States: `playing` → `dying` (touched a monster or water, or crashed, its message remembered as `killedBy`; if he's in mid-air he falls first; input is ignored) → `dead` (after the animation + `DEAD_PAUSE_FRAMES`). Or `playing` → `won` (walked through an open door to the outside).
- `createGame` first runs `checkWorld(AREAS, TUNNELS)`, which throws on duplicate area/room/door/tunnel ids, a door with a side outside its area, a tunnel side in an unknown area or a room of another area, a gift door without a key, or (via `parseRoom` of every room) a side on a tile that isn't the top of a `D`/`T` column, or a `D`/`T` column that belongs to no door/tunnel.
- `enterRoom(roomId, via, items, pickedUp, givenDoors)`: parses the room with its area's `doors` and `TUNNELS`, sets the inventory to `items`, unlocks the doors those items open (`room.unlockDoors`, not gift doors) and the gift doors in `givenDoors`, and places Billy: just inside `via` = `{ door: id }` or `{ tunnel: id }` (`createPlayerAtDoor` in `player.js`, for tunnel mouths too: standing on its bottom tile, facing into the room; columns in the left half count as left-wall ones), or on `S` if `via` is null (a new game). Recreates monsters and ropes (they restart from their positions each time) and objects, then marks as collected those in `pickedUp`. Sets `walk = 0`. The arguments are remembered as `entry` (`kind: 'room'`).
- `enterTunnel(tunnelId, side, items, pickedUp, givenDoors)`: starts a new flight (`createFlight(tunnel.course)`); `side` is the side he went in by, so he comes out of the other. A jump held while walking in doesn't count as the first flap. Remembered as `entry` (`kind: 'tunnel'`).
- `taken`: room id → indices of that room's `objects` already picked up, kept for the whole game, so a revisited room doesn't hand out its key again. `given`: gift door id → true, so a given door stays open.
- `ROOM_INFO`: room id → `{ area, data, number }` (number within the area, for "room N of M").
- `restart()`: after `won`, `newGame()` (= the first room of the first area, at `S`, with nothing); otherwise (after a death) the current room or tunnel again, entered the same way, with the same inventory, pickups and given doors.
- Draw order in a room: background, tiles (not water), objects not yet collected, doors (brick behind them; invisible doors not at all; the parrot via `drawGiantParrot`), tunnel mouths, ropes, monsters (cacti included), Billy or the death frame, and last the water, at 85 % opacity, so Billy sinks into it (his gravestone lands on the riverbed, faintly visible).
- Draw order in a tunnel (`drawTunnel`): the dark, the daylight behind him at the start and ahead at the far end (`drawDaylight`, with a dithered fringe), ceiling and floor brick scrolling with the course, pillars (brick, a 1-px `rim` at the gap's edges), the puff of a boost (`PUFF_FRAMES`), Billy (the `hang` pose, arms up, while rising; the air pose while falling) or, after a crash, falling and then the death frame where he lands.

### Rooms at runtime (`room.js`)

`parseRoom(data, areaDoors, TUNNELS)` returns the data plus `tiles` (grid of `.`, `#`, `=`, `D`, `~`, `T`), `doors [{id,col,topRow,bottomRow,key,gift,look,to,locked,invisible}]` (this room's sides of its area's doors; `to` is the room id on the other side, null for the outside; `locked` starts as "has a key"), `tunnels [{id,col,topRow,bottomRow,side}]` (this room's tunnel mouths; `side` is this end's index in the tunnel's `sides`), `start {col,row}`, and the helpers:

- `tileAt(c, r)`: outside the grid counts as `#`.
- `isSolid(c, r)`: walls and locked doors.
- `canStandOn(c, r)`: solid tiles and platforms.
- `doorAt(c, r)`: the door on that tile, or null.
- `isWater(c, r)`: a `~` tile (not solid, deadly).
- `unlockDoors(inventory)`: unlocks every door whose `key` is in the inventory, except gift doors.

`player.js` only uses `isSolid` and `canStandOn`, so **new tile behaviour belongs in room.js, not player.js**. Water deaths are checked in the engine (`inWater()`: his hitbox, minus the bottom `WATER_GRACE` = 3 px, overlaps a `~` tile).

### Movement (`player.js`)

- `PHYSICS = { walkSpeed: 0.8, jumpSpeed: 3.8, gravity: 0.2, maxFall: 4 }` (px per frame). Keep `maxFall` below 8.
- Billy's sprite is 8×16; `x, y` is its top-left, and `x` can be fractional. The hitbox is 6 px wide (1 px in from each side) and 16 px tall.
- Walking speed is constant. Walking is sticky (`input.walk`). Walking into a wall on the ground sets `p.blocked`, and the engine then stops him.
- The jump arc is fixed. Its direction is locked at take-off (`p.moveDir`), with no steering in mid-air. Holding jump re-jumps on landing. Sideways speed in the air is `p.airSpeed`: `walkSpeed` for a jump from the ground, more for a jump off a swinging rope (see Ropes).
- Walking off a ledge drops him straight down. Hitting a wall in mid-air cancels the sideways motion.
- Landing checks every tile row crossed in the frame. Platforms only catch him if his feet were above them. Rising, his head bumps only solid tiles.
- **Reach:** a jump rises 36 px (4½ tiles). Sideways it covers ~30 px when landing at the same height, ~24 px landing 3 tiles up, ~20 px landing 4 tiles up.
- **The ceiling cuts jumps short.** From a platform at row 6 his head hits the row-0 ceiling (y = 8): a same-height jump then covers only ~25 px, and a jump 3 tiles up (to row 3) lands almost where it started (~8 px sideways). So reach row 3 by jumping straight up through it from below, as in the bat belfry.

### Ropes (`ropes.js`, the player side in `player.js`)

A room lists ropes in `ropes: [{ col, row, length, swing, period, phase }]`.
The rope hangs from tile (col, row): just under the plank if it's a platform
(a branch), else from the tile's bottom edge, at the tile's middle. `length`
in px, `swing` in degrees to each side, `period` in frames (default 180),
`phase` 0–1 (0: straight down, moving right; 0.25: far right). It's a
pendulum on rails (`angle = swing · sin(2π · tick / period)`): Billy's weight
doesn't change it. Drawn in `engine.js` (`drawRope`): a 1-px line in two
alternating colors, with a knot at each end.

- **Grab:** in mid-air (rising or falling, not standing), each frame after
  moving, `ropeTouch` looks for rope points (from `ROPE.minGrab` = 10 px
  below the anchor to the end) inside his hitbox, and takes the one closest
  to his paws' height. He then sticks there: `p.rope = { index, along }`.
  He can't grab the rope he last left (`p.lastRope`) until he lands.
- **Hang:** `onGround` stays false. Every frame his paws (`HAND_X` = 7,
  `HAND_Y` = 7 on the sprite, x = 0 when facing left) are put on that rope
  point. If that would put him inside a wall, he lets go (falls). Left/right
  turn him around. Sprite: `hang` (both arms up to the paws, legs dangling).
- **Jump off:** needs a *fresh* press of jump (`p.jumpHeld` was false), so
  holding jump while grabbing doesn't throw him off at once. It's a normal
  jump (`jumpSpeed`) the way he faces, with `airSpeed = walkSpeed +
  launchBoost (0.6) × the rope's sideways speed at his grip, if it swings
  that way`, capped at `maxAirSpeed` (2). Jumping with the swing at the
  bottom of the arc goes much further than a ground jump.
- **Dying** on a rope (a parrot): `letGo`, so he falls before the death
  animation.

### Tunnels (`tunnel.js`, drawn in `engine.js`)

The flight is on its own screen, the room's size (256×128). Billy stays at
`FLIGHT.billyX` = 56 and the course scrolls left at `scrollSpeed` = 1 px
per frame. Deadly: the canopy (top tile row) and the swamp (bottom tile
row, `rockRows` = 1), and the pairs (still `pillars` in the code),
`pillarWidth` = 16 px, each with a gap (in whole tiles) to fly through.

- **Pair shapes** (`OBSTACLE`, `obstacleRects(f, p)`): only what's drawn
  kills. Above the gap: the spider's thread, a strand at x 7–9 from the
  canopy down, and the spider, full width, the 10 px above the gap. Below
  it: the flytrap's head, full width, the 12 px under the gap, and its
  stem, x 5–11, down to the swamp. (Bot difficulty didn't change from the
  old full-width pillars: crashes happen at the gap's edges, which are
  still full width.)
- **Crash causes** (`f.crashCause`, `TUNNEL_CRASH_MESSAGES`): `canopy`,
  `spider`, `flytrap`, `swamp`, each with its own death message. After a
  crash Billy lands on the flytrap below him, or sinks `SWAMP_SINK` = 4 px
  into the swamp (drawn over him, like water).
- **Drawing** (`drawTunnelScene` in `engine.js`, art in `jungleSprites()`
  in `sprites.js`): background, vines far back at half speed
  (`VINE_SPACING`), daylight at both ends, the canopy (two alternating leaf
  tiles), scorpions lurking in it every `SCORPION_SPACING` px of course,
  the pairs (thread, spider with wiggling legs, stem with little leaves,
  flytrap head that snaps), the condor and Billy, then the swamp at 85 %
  over him and crocodiles/anacondas lurking in it every
  `SWAMP_LURKER_SPACING` px. Lurkers are decoration: the canopy and swamp
  are deadly anyway. The tunnel's `colors` are only `background`, `vines`
  and `light`.

- **Phases:** `ready` (he bobs in place; the first fresh press of jump
  starts the flight) → `flying` → `crashed` (he falls, `gravity × 2`, to
  the floor or onto the pillar below him, then `landed`) or `through` (the
  scroll reached `length` = last pillar + 16 + 120 px).
- **Physics:** `gravity` 0.1, a fresh press of jump (`jumpHeld` was false)
  sets the vertical speed to `boost` = -1.8 (a rise of ~16 px, back to the
  same height after ~36 frames), `maxFall` 3.2. Holding jump does nothing
  more: each flap is a new press.
- **The condor**: a 24×12 Andean condor (`condorSprite(pose)` in
  `sprites.js`, poses `glide`, `up`, `down`) drawn at `CONDOR_OFFSET`
  (x -8, y -10 from Billy's top-left), its talons on Billy's head; Billy
  dangles under it (`carriedBillySprite()`: arms limp, legs dangling).
  A flap plays up (4 frames), glide (4), down (6), then glides until the
  next flap; before the first flap it flaps slowly. The puff of air is
  behind its wings. On a crash it lets go (`crashTick`, `crashY`) and flies
  off up and right while Billy falls and turns into the gravestone.
- **Hitboxes** (`flightHitboxes(f)`), relative to Billy's sprite: Billy,
  x 1–7, y 2–15, and while carried the condor's body, x -3–9, y -5–0 (not
  its wingtips, head or tail). Either one touching anything deadly is a crash.
  `flightHitbox(f)` is the box around both (bots, the pillar count).
  Flying into a pillar's side pushes the scroll back so he falls beside
  it, not inside it. The pair starts centered (y -10 to 16).
- **The course** (`tunnelCourse(course)`, from the tunnel's `course` in
  `world.js`): `pillars` (8), `spacing` (80 px between left edges, the
  first at 200 px), `gap` (7 tiles = 56 px), `maxStep` (3: the gap moves at
  most that many tiles from one pillar to the next) and `seed` (7). Seeded,
  so the course is the same every time and can be learned.
- **Both directions:** in by side 0 (the forward way), the screen scrolls
  right to left and Billy faces right. In by side 1, he flies it
  backwards: `createFlight(course, { reversed: true })` keeps the same
  pillar x's with the gaps in reverse order (the pillars are evenly
  spaced, so that's the same tunnel walked back), and is computed exactly
  like a forward flight; `drawTunnel()` just draws it mirrored
  (`ctx.scale(-1, 1)`), so it scrolls left to right with Billy and the
  condor facing left. Only the gravestone is drawn unmirrored
  (`drawGravestone`), so "RIP" stays readable. Today: side 0 is the river
  room (right wall, heading right), side 1 the parrot's garden (left wall,
  heading left), so the screen always moves the way he walked in.
- **How hard** (Node sim, a bot that flaps when it sinks below the next
  gap's bottom minus 12 px, with a random reaction delay): with up to 8
  frames (~130 ms) of delay it makes it through every time; with up to 12
  frames, ~40 % of the time. With the condor's body in the hitbox, a
  6-tile gap drops that to ~7 % (and up to 8 frames to ~47 %), so the gap
  went from 6 to 7 tiles when the condor arrived. Without the condor, a
  4-tile gap was impossible.

### Objects, doors, death

- Object touched → `collectObject`: it leaves the room, its type goes into the inventory, and its type's `onCollect({ room, inventory })` runs. For keys, that **unlocks the room's doors whose `key` is in the inventory** (not gift doors). Keys aren't used up: they travel with him (when entering a room, doors his keys open start open, so a door stays open once unlocked). A gift door's key is used up: given to the door (`giveGifts`).
- Open door (invisible ones too): Billy goes through when his hitbox's middle is inside the door column: into the room on its other side, or, if that's the outside, out of the game (`won`).
- Monster hitbox: the type's `hitbox` (relative to its top-left). Touching it kills Billy, and the death screen shows "Rest in peace." plus the type's `deathMessage`.

### Objects (`objects.js`)

An object is `{ type, x, y, collected }`: `x, y` its top-left in px. A room lists them in `objects: [{ type, col, row }]`, at that tile's top-left. Like monsters, they're not in the ASCII map. The inventory is a list of object types, in pickup order (`['key']`); the bar shows 4 slots.

| Type | Size | Hitbox | On pickup | Art |
|---|---|---|---|---|
| `key` | 8×8 | x 1–7, y 0–8 | Unlocks the doors with `key: 'key'`. | Cycles 4 colors, 6 frames each. |
| `goldenKey` ("Golden key") | 8×8 | x 0–8, y 0–8 | Unlocks the doors with `key: 'goldenKey'`. | Gold, crown-shaped bow with a red gem; a white glint runs down it (8 frames, 5 each). |
| `flower` ("Flower") | 8×8 | x 1–7, y 0–8 | Nothing: it's the key of the parrot door (`key: 'flower', gift: true`), given to it. | Pink petals, yellow heart, stem with leaves; the petals shimmer between two pinks (2 frames, 20 each). |

**Adding an object type:** add an entry to `OBJECT_TYPES` (`name` for the inventory slot, `width`, `height`, `hitbox`, and optionally `onCollect({ room, inventory })` for what picking it up does) and its art to `OBJECT_ART` in `sprites.js` (`frames` as `{ rows, palette }`, `framesEvery`; the first frame is its inventory icon; fixed palettes, since icons are made outside any room). Then add it to a room's `objects`. If it should *do* something later (e.g. be used up at a door), that logic goes in the engine, checking `inventory`.

### Monsters (`monsters.js`)

A monster is `{ type, x, y, dir, tick }`: `x, y` its top-left in px, `dir` 1 (right) or -1 (left), `tick` frames alive (for animation). A room lists them in `monsters: [{ type, col, row, dir }]` (`dir` optional, default 1), starting at that tile's top-left. They're not in the ASCII map, because they need parameters.

| Type | Size | Moves | Hitbox | Death message |
|---|---|---|---|---|
| `cactus` | 8×8 | Never. Place it on the floor (the tile's bottom is its base). Colors from the room (`cactus`, `cactusLight`, `cactusShade`). | x 2–6, y 1–8 | Mind the cactus. |
| `parrot` | 8×8 | Flies horizontally at a constant 0.6 px/frame (~6.4 s across the room). Turns around flush against anything solid (walls, locked doors); flies through platforms, keys and other monsters. | x 1–7, y 1–6 | Mind the parrot. |
| `bat` | 8×8 | Flies vertically at 0.5 px/frame (`dir` 1 = down, -1 = up), turning flush against anything solid (ceiling, floor); flies through platforms. Purple, red eyes, flaps (symmetric, so the mirroring by `dir` doesn't show). | x 1–7, y 1–6 | Mind the bat. |
| `scorpion` | 8×8 | Walks at 0.3 px/frame along what it stands on; turns at edges, solid tiles and doors (open or not). Place it on the tile right above a platform or floor. Low (its curled tail, rows 0–3, doesn't count), so Billy can jump over it. Purple, glowing stinger; legs shuffle. Was the hedgehog (same movement and hitbox) until the world turned out to be the Amazon. | x 1–7, y 3–8 | Scorpions don't do hugs. |

In the first room the parrot starts at col 1, row 3 (the key's row), going right. Billy's head reaches row 3 only while jumping for the key from the upper platform. Jumping when the parrot is about to pass kills him; most moments are safe.

In the river room the parrot flies at row 6 (y 48–56), across the rope's path: about 40 % of the moments to jump from the bank's edge lead to a winning line, and once he's on the rope, about 28 % of the moments to jump off land him on the far bank (without the parrot, ~55 %). He can hang on as long as he likes, if the parrot misses him.

In the parrot's garden: the scorpion walks the upper platform (cols 14–20), past the flower (col 19). A naive "walk on, jump the scorpion when it's within 14 px" run from the tunnel mouth works for ~28 % of start times (waiting for the scorpion to turn helps). The cactus (col 23) is jumped on the way to the parrot.

In the bat belfry: bat 1 (col 9) flies through the gaps A→B and C↔E, bat 2 (col 21) crosses the top ledge F on the way to the exit, and the scorpion walks E (cols 11–19), which Billy crosses twice: on the way back he usually has to jump over it. Five cacti on the floor punish falls.

**Adding a monster type:** add an entry to `MONSTER_TYPES` (`width`, `height`, `hitbox`, `deathMessage`, `update(m, room)`, empty if it doesn't move; use `room.isSolid`/`canStandOn` for collisions) and its art to `MONSTER_ART` in `sprites.js` (`palette`, either fixed or a function of the room's `colors`, `frames` facing right, `framesEvery`; it's mirrored when `dir` is -1). Then add it to a room's `monsters`.
- Death animation (`deathSprite(facing, tick)` in `sprites.js`): 24 frames of blinking between all-red (except his eye) and his normal colors, then a 12-step morph (4 frames each). Billy and an 11×12 gravestone share a 12×16 frame, drawn at `x - 2`. Each pixel switches at a seeded-random time, biased bottom-first.
- Sprites are strings: `.` is transparent, other characters come from a palette, and all rows must be the same length. Billy = `BILLY_TOP` (12 rows) + `BILLY_LEGS[stand|stride|pass]` (4 rows), facing right and mirrored for left. His palette: `B` fur, `D` darker fur (ear, arms, mouth), `L` belly, `N` nose and paws, `K` eye. The app icon (`billy/favicon.svg`, copied to `public/billy.svg`) is his head: the top 8 rows of `BILLY_TOP` at 6 px per pixel.

---

## 2. How to add a new room

Rooms live in `billy/src/game/world.js`, in an area's `rooms` (`AREAS`). Each room is 32 columns × 16 rows of 8×8 tiles:

```js
{
  id: 'the-start-of-the-journey',        // unique in the world, kebab-case (door and tunnel sides use it)
  title: 'The start of the journey',     // shown in bold under the room
  description: 'Billy the capybara wakes up in an unfamiliar environment. What is going on?!?',  // shown under the title
  colors: {
    background: '#0b0820', wall: '#8a2d5c', wallMortar: '#4a1232',
    platform: '#3fbf8f', platformShade: '#1d6b52',
    cactus: '#5cc04a', cactusLight: '#a6e85a', cactusShade: '#2f7a2a',
    door: '#8a5a2b', doorShade: '#5a3818', doorLight: '#ffe9a8', doorLightShade: '#e8c46a',
    water: '#2a5fd0', waterLight: '#9fd8ff', waterDeep: '#183a8a'
  },
  map: [
    '################################',
    '#..............................#',
    '#..............................#',
    '#..............................#',
    '#..............................#',
    '#..............................#',
    '#..............................#',
    '#..............................#',
    '#.................===========..#',
    '#..............................#',
    '#..............................#',
    '#..............................#',
    '#........========..............#',
    '#..............................D',
    '#S.............................D',
    '################################'
  ],
  objects: [                             // optional; types in objects.js
    { type: 'key', col: 27, row: 3 }
  ],
  monsters: [                            // optional; types in monsters.js
    { type: 'cactus', col: 24, row: 14 },
    { type: 'parrot', col: 1, row: 3, dir: 1 }
  ],
  ropes: [                               // optional; see ropes.js
    // { col: 15, row: 2, length: 69, swing: 50, period: 180, phase: 0 }
  ]
}
```

| Char | Meaning |
|---|---|
| `.` | empty |
| `#` | wall: solid from every side |
| `=` | platform: stand on it, jump up through it from below |
| `D` | one side of a door: a column of exactly 2 `D`s set into a wall (the sprites are 16 px tall). Every `D` column must be a side of a door of the room's area (see below and section 0). |
| `T` | one side of a tunnel: its mouth, a column of 2 `T`s set into a wall (drawn as a stone arch around a black hole). Never solid. Every `T` column must be a side of a tunnel in `TUNNELS`. |
| `~` | water: not solid, deadly once his feet are 3 px in. The top `~` of a column is drawn with wave crests. Put a solid floor (riverbed) under it. Colors: `water`, `waterLight`, `waterDeep`. |
| `S` | start: Billy's feet sit on the bottom of this tile. Exactly one per room. |

A room with `roof: 'canopy'` draws its top row of walls as a canopy of
leaves (the tunnel's leaf tiles, no critters); they're still solid walls.
The river room has one.

Doors go in the area's `doors` (in `world.js`, after its `rooms`), one entry per door:

```js
{
  id: 'journey-to-belfry',                 // unique, kebab-case
  key: 'key',                              // object type that unlocks it; leave out: never locked
  sides: [
    { room: 'the-start-of-the-journey', col: 31, row: 13 },   // top D tile in that room's map
    { room: 'the-bat-belfry', col: 0, row: 13 }               // room: null = the outside (the end)
  ]
}
```

Add `invisible: true` (and no `key`) for a door that isn't drawn: a gap in
the wall. For a door that wants its key given (used up), add `gift: true`;
for the giant parrot's art, `look: 'parrot'`:

```js
{ id: 'parrot-door', key: 'flower', gift: true, look: 'parrot',
  sides: [{ room: 'the-parrots-garden', col: 29, row: 13 }, { room: null }] }
```

Tunnels go in `TUNNELS` (in `world.js`, after `AREAS`), one per tunnel:

```js
{
  id: 'wake-up-to-end',
  title: 'The jungle tunnel',              // shown like a room's title
  description: '...',
  colors: { background, vines, light },   // the jungle's dark, the vines far back, daylight
  course: { pillars: 8, spacing: 80, gap: 6, maxStep: 3, seed: 7 },   // see Tunnels in section 1
  sides: [
    { area: 'wake-up-area', room: 'over-the-river-and-far-away', col: 31, row: 10 },   // top T tile
    { area: 'end-area', room: 'the-parrots-garden', col: 0, row: 13 }
  ]
}
```

**Adding an area:** add `{ id, title, rooms, doors }` to `AREAS` and connect
it to another area with a tunnel (a `T` column in a room of each, one
`TUNNELS` entry). Doors never cross areas.

**The world is not a line.** The Wake up area's first two rooms (the
start, the bat belfry) are a linear introduction: one door leads on. The
belfry's exit leads to the river room, whose tunnel leads to the End area.
Rooms and areas added later form a map: a room can have several doors (and
tunnel mouths), to different rooms (and areas). What the engine does
today, and what that map will need:

- Works now: any number of doors and tunnel mouths per room, locked or not;
  every door and tunnel works both ways, and Billy comes out of the same
  door he went in (so several doors between the same two rooms are fine);
  keys carry over between rooms and areas; revisited rooms keep picked-up
  objects gone and given doors open; "try again" restarts at the door or
  tunnel he entered by; "room N of M" counts within the area.
- Missing: any door to the outside ends the game (fine while there's one:
  the parrot). All tunnels share the flight mechanics; only the course
  differs.

Steps:

1. Copy the room object, give it a new `id`, `title`, `description` and `colors` (every color key above is required), and draw the map. `parseRoom` throws if the rows or columns are the wrong size or there's no `S`.
2. **Check it can be played**, using the reach numbers in section 1. Keep each step up at most 4 tiles. Gaps must fit the sideways reach (or let him jump up through a platform). The hitbox (6 px) must overlap a platform to stand on it.
3. **Connect it.** The game starts in the first room of `AREAS[0]`; other rooms are reached only through doors (same area) and tunnels (other areas). For each door, draw its `D` column in both rooms' maps and add one entry to the area's `doors` with both sides (and a `key` if it's locked). Billy comes out just inside a door, so leave floor in front of each side (and no monster right there). Put each locked door's key in some room's `objects` (a new key type is a copy of `goldenKey` in `objects.js` plus art), reachable without that door. `S` only matters for the first room, but every map needs one. To try a room quickly in the browser, see section 3.
4. A new tile type: add it to the legend comment and `parseRoom` in `room.js`, make it count in `isSolid`/`canStandOn` if it blocks or supports Billy, add its art to `sprites.js`, its colors to every room, and its drawing (and any touch logic) to `engine.js`.
5. Objects, monsters and ropes: add them to `objects`, `monsters` and `ropes` (see section 1). For a rope, check in the simulation which jumps onto it and off it work (it's easy to make one unreachable or a jump off it short of the bank). Check in the simulation that the route can be done with them moving.
6. Verify the route (section 3), then update the docs (section 3).

---

## 3. How to maintain Billy through AI

### Billy development guide

Rules for every change to Billy (the owner's, 2026-12-06):

- **Preferences: one JSON object.** Everything the game remembers for the
  player (settings, progress, anything a user would expect to stick) is a
  field of the single `preferences` object in `billy/src/preferences.js`,
  stored in localStorage under `billy.preferences`. To add a preference:
  add it with its default to `DEFAULTS` (and to the list in the file's
  header comment and the table below), read it with `loadPreferences()`
  and write it with `savePreference(name, value)` (it throws for names not
  in `DEFAULTS`). Never call `localStorage` anywhere else, and never use
  other keys.
- **Session preferences** are the same, but in sessionStorage (same key):
  they last while the tab is open, reloads included, and are forgotten
  when it's closed. `SESSION_DEFAULTS`, `loadSessionPreferences()`,
  `saveSessionPreference(name, value)`, in `preferences.js` too. Use them
  for "not again *today*" things.
- The engine (`game/`) never touches localStorage: it takes what it needs
  as options of `createGame` and reports changes through callbacks;
  `GameScreen.vue` connects those to `preferences.js`. That keeps the
  engine testable in Node.
- Stored data outlives code: a preference saved by an older version may
  not fit the current one (renamed rooms, removed objects). Validate it
  where it's used, and fall back to the default instead of crashing.

| Preference | Default | What | Saved |
|---|---|---|---|
| `progress` | `null` (new game) | Where to continue: the entry of the room or tunnel Billy last died in, `{ kind: 'room', roomId, via, inventory, taken, given }` or `{ kind: 'tunnel', tunnelId, side, inventory, taken, given }` (what `restart()` replays). | `onProgress` from the engine: every death (when he starts dying); `null` on winning and on starting over (`game.newGame()`). `createGame({ progress })` resumes it (`game.resumed`), behind the "Welcome back!" overlay; `usableProgress()` drops it (new game) if the room/tunnel no longer exists, and filters unknown inventory types. |

| `hideHelp` | `{ room: false, tunnel: false }` | Never show the first-visit help for rooms / tunnels. | "Dismiss, don't show again" on that help, in `GameScreen.vue`. |
| `dismissedHelp` (**session**) | `{ room: false, tunnel: false }` | No more first-visit help of that kind this session; it shows again next session. | Plain "Dismiss" (or Enter/Escape) on that help. |

Note: progress is saved on death only, so a player who walks through
three rooms without dying and closes the page continues from where they
last died (or the beginning).

### Working with AI

**Working rules for an AI session:**

- Start here. Read only the files you'll change. `engine.js`, `player.js`, `sprites.js` and `world.js` are the big ones; `room.js`, `tunnel.js` and `input.js` are short.
- Repo rules (from `AGENTS.md`): never commit, leave changes for the owner. After a change that affects what's documented, update **this file** and the short Billy section of `AGENTS.md`, then **regenerate `README.md`** from `AGENTS.md`.
- Keep the art and rooms original: style of the 8-bit platformers, not a copy of any specific game.
- Keep the engine free of Vue and DOM (except `sprites.js` and `engine.js`, which need canvases), so it can be tested in Node.
- Update this file in the same piece of work: the room in section 2, the legend, numbers, states and the history below. It's the memory between sessions.

**Verifying a change (cheapest first):**

1. `npm run build` (CI does the same, and checks that `dist/billy/index.html` exists).
2. **Physics in Node.** `player.js`, `room.js`, `world.js` and `tunnel.js` need no DOM. Save this in the scratchpad (not the repo) and run it from the repo root:

   ```js
   import { parseRoom } from './billy/src/game/room.js'
   import { AREAS, TUNNELS } from './billy/src/game/world.js'
   import { createPlayer, updatePlayer } from './billy/src/game/player.js'
   const area = AREAS[0], room = parseRoom(area.rooms[0], area.doors, TUNNELS), p = createPlayer(room), input = { walk: 0, jump: false }
   // (call room.unlockDoors([...]) for a later room, with the keys he'd carry in)
   const tick = () => { updatePlayer(p, input, room); if (p.blocked) input.walk = 0 }
   const until = (c, max = 3000) => { for (let i = 0; i < max && !c(); i++) tick() }
   const jump = () => { input.jump = true; tick(); input.jump = false; until(() => p.onGround) }
   input.walk = 1; until(() => p.x >= 52); jump()   // platform 1: y = 80
   until(() => p.x >= 126); jump()                   // platform 2: y = 48
   until(() => p.x >= 212); input.walk = 0; jump()   // touches the key
   console.log(p.x, p.y)
   ```

   (Use absolute paths in the imports if the script is outside the repo.)
   For rooms with moving monsters or ropes, mirror the engine's update in the script (monsters and `updateRope` first, then `updatePlayer(p, input, room, ropes)`, then touches, water included), record the input of every frame, and add snapshot/restore (`structuredClone` of the player, monsters and objects) so each move can be retried after waiting 0, 1, 2, ... frames. Counting the start frames that work out of a few hundred shows how forgiving a move is (in the belfry: A→B ~70 %, B→E→C ~50 %, back across E past the scorpion to F ~13 % with a naive "walk, jump the scorpion" strategy). For the river: wait at the door, walk to the bank's edge, jump, hang for h frames, jump off; scanning the wait over a rope period and h over 0–120 gives the rates in section 1. Then replay the recorded inputs through the real engine (next item). To start the engine in a later room, move its area to the front of `AREAS` and the room to the front of its `rooms` (`AREAS.unshift(...AREAS.splice(i, 1))`) before `createGame`: it starts at that room's `S`. **Tunnels:** `tunnel.js` needs no DOM: drive `createFlight(course)` / `updateFlight` with a bot (flap when the hitbox's bottom sinks below the next gap's bottom minus ~12 px and `vy > 0`, plus a random delay for a human), record its presses, and replay them through the engine after walking into the mouth (the course is seeded, so the engine's flight is the same).
3. **The whole engine in Node** (objects, doors, monsters, states): before importing `engine.js`, set `globalThis.document = { createElement: () => ({ getContext: () => noopProxy, toDataURL: () => '' }) }` and pass `{ getContext: () => noopProxy }` as the canvas, plus `requestAnimationFrame` that stores the callback and `performance.now`. Then call the stored callback with a timestamp growing by 1000/60 per frame. `onStatus` reports `state`, `inventory` and `deathMessage`.
4. **Real browser.** Playwright's own browsers aren't installed. Use `chromium.launch({ executablePath: '/usr/bin/google-chrome' })`, and import Playwright via its absolute path (`<repo>/node_modules/playwright/index.mjs`) when the script is in the scratchpad. Serve with `npx vite preview --port 4417 --strictPort` (run in the background, then `pkill -f "vite preview --port 4417"`). Open `/billy/`. To look at a later room, use the dev server (`npx vite --config billy/vite.config.js --port 4418 --strictPort`) instead, and before `page.goto` rewrite the world module with `page.route('**/billy/src/game/world.js*', ...)`: `route.fetch()`, append e.g. `AREAS.unshift(AREAS.splice(1, 1)[0]);` (or edits to a room's `objects`/`monsters`, or a tunnel's `course`) to the body, `route.fulfill({ response, body })`. The game then starts there. (Restarts go by room id, so reordering after load doesn't work.) For exact timings, dispatch `KeyboardEvent`s on `window` with `setTimeout` inside `page.evaluate`; get the times from the Node simulation (frame × 1000/60 ms). Key events need `code` (`ArrowRight`, `ArrowUp`), not `key`: `input.js` reads `e.code`. `setTimeout` timing is a few frames off, enough to miss a rope: to look at Billy hanging, give the room a nearly still rope next to the bank first. If you edit `world.js` while the dev server runs, restart it (HMR serves `world.js?t=...`). Take screenshots and look at them.

**History (newest last):**

1. The engine, the room, a key that won on touch. Created as "Dead Set Willy" (`willy/`).
2. Renamed to "Dead Set Billy" (`billy/`, `/billy/`, `public/billy.svg`, `dev:billy`).
3. Sticky walking: left/right keep him going; ↓/S or a wall stops him; a ■ touch button.
4. Cactus `C` and death: blinking, then a morph into a "RIP" gravestone, then the "Billy has died" overlay.
5. Inventory bar (4 slots), key collected into it; door `D` in the right wall, locked with a padlock until he has a key; walking out = "Billy is free!".
6. This guide.
7. Billy is a capybara instead of a skeleton (same 8×16 size and poses); the icon is his head.
8. Rooms have a `title` (bold) and a `description`, both shown under the room; the first room is now "The start of the journey".
9. Monsters (`monsters.js`): the `parrot` type, flying wall to wall; one patrols the first room at the key's height.
10. The parrot is a blue-fronted amazon: green body, darker green wings, blue forehead, dark gray beak.
11. The cactus is a monster type (no more `C` in maps); every monster type has a death message, shown on the death screen.
12. Objects (`objects.js`): the key is an object type (no more `K` in maps); every object can go into the inventory, and its type says what picking it up does.
13. Rooms connect: doors have a `key` and a `to` (room `doors` list); the inventory carries over; dying retries the room with the inventory he entered it with. Second room "The bat belfry", with the `goldenKey` object and the `bat` and `hedgehog` monsters; its exit is the end of the game. The status shows "room N of M".

14. Two-way doors: Billy enters at the door that leads back where he came from; the belfry's left door leads back to the first room. Picked-up objects stay gone in revisited rooms; "try again" restarts at the door he entered by.

15. Doors are first-class: `DOORS` in `rooms.js`, each with an optional `key` and two sides (room + top `D` tile, or the outside); rooms no longer list doors. `checkWorld` validates rooms and doors at start. Billy comes out of the same door he went in. Section 0 describes the object model.

16. Third room "Over the river and far away...": the belfry's exit leads there. New: water `~` (deadly, drawn over Billy so he sinks), swinging ropes (`ropes.js`: jump on, hang on, jump off with the swing's momentum; `hang` sprite), invisible doors (`invisible: true`, never locked, not drawn; the river's exit, now the end of the game). Death messages come from monsters or water (`killedBy`).

17. Areas and tunnels: `rooms.js` became `world.js`, with `AREAS` (rooms + doors, doors stay inside their area) and `TUNNELS` (link two areas; `T` tiles in maps). Going through a tunnel is a flappy-style flight (`tunnel.js`). The river's invisible exit became the tunnel to the new "End area": "The parrot's garden", with the `flower` object and the giant parrot door (`gift: true`: the flower is given, used up; `look: 'parrot'`), the new end of the game. The status line shows the area; "room N of M" counts within it.

18. Preferences (`preferences.js`: one JSON object in localStorage, the rule in "Billy development guide") and the first one, `progress`: saved every time Billy dies, resumed on the next visit; "Start over" link under the room.

19. First-visit help: the controls pop up the first time (per visit) Billy enters each room or tunnel, with "Dismiss" and "Dismiss, don't show again" (the `hideHelp` preference). The game pauses meanwhile; `stop()` now works from inside an update (a `running` flag) and draws the frame. Status has `placeId`.

20. Session preferences (sessionStorage, same rules); plain "Dismiss" on the help sets `dismissedHelp`: no more of that help until the browser session ends.

21. The condor: Billy no longer flies by himself; an Andean condor carries him through tunnels by its talons (own sprite, three wing poses; its body is part of the hitbox; on a crash it lets go and flies off). The tunnel's gap went from 6 to 7 tiles to keep the difficulty.

22. Tunnels are bidirectional: flown in from side 1, the course comes in reverse order and the flight is drawn mirrored (scrolling left to right, facing left).

23. The Amazon makeover: tunnels are a jungle (leaf canopy with scorpions, a swamp with crocodiles and anacondas, spiders on threads above the gaps and thorny Venus flytraps below; hitboxes follow the shapes; a death message per thing hit), "The jungle tunnel". The hedgehog became the `scorpion` monster (same movement and hitbox). Rooms can have `roof: 'canopy'` (the river room does).

24. "Welcome back!": coming back to saved progress pauses on Continue (Enter) / Start from beginning, which (like "Start over") asks "Are you sure? Progress will be lost." in the game (no more `window.confirm`). `createGame` returns `resumed`. First-visit help waits until the welcome is answered.

**Open ideas:** lives, score, more monster types (droppers), fall damage, sound. Next big step: more areas, and the non-linear map of rooms (see "The world is not a line" in section 2). Tunnels with their own twists (moving pillars, bats in the dark, a narrowing gap).
