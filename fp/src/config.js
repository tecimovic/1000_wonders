// THE place for Greg's Virtual Fire Pit's numbers. The game imports them, and so do
// the database rules (fp/rules/database.rules.mjs → fp/database.rules.json,
// `npm run build:fp-rules`) and the rules tests. Change a number here only.

// ── The world (meters) ─────────────────────────────────────────────────────
// The fire pit is at (0, 0). x runs left → right, z runs from the camera
// (small z) into the screen (big z). Men may stand anywhere in these bounds.
export const X_MAX = 8.5
export const Z_MIN = -4.5
export const Z_MAX = 6
// Radius of the stone ring: nobody walks into the fire (on purpose).
export const PIT_RADIUS = 1.1
// How tall a man is, and how fast he shuffles (m/s).
export const MAN_HEIGHT = 1.75
export const WALK_SPEED = 2.2

// ── The camera (a fixed, 80's-style third-person view) ─────────────────────
// The picture is rendered at this low resolution and scaled up, pixelated.
export const SCREEN_W = 400
export const SCREEN_H = 250
export const CAMERA_HEIGHT = 3      // m above the ground
export const CAMERA_BACK = 4.5      // m in front of the nearest walkable row (z = Z_MIN)
export const FOCAL = 240            // px per meter at 1 m distance
export const HORIZON_Y = 62         // px from the top

// ── Network ────────────────────────────────────────────────────────────────
// At most one position write per this many ms while walking.
export const MOVE_SEND_MS = 120
// Every man writes "I'm still here" (his `seen` stamp) this often...
export const HEARTBEAT_MS = 30 * 1000
// ...and a man not seen for this long is a ghost: hidden, and anyone at the
// fire may remove him (in case his disconnect handler never ran).
export const STALE_MS = 2 * 60 * 1000
// Most men drawn at once (a defense against a flooded database).
export const MAX_SHOWN = 60

// ── The fire ───────────────────────────────────────────────────────────────
// The fire's level goes from 0 (no fire at all) to FIRE_MAX (big and
// dangerous). Each cardboard box thrown in adds FIRE_STEP, each bucket of
// water takes FIRE_STEP away, and the fire loses FIRE_MAX every
// FIRE_DECAY_MS (one level per minute: a full fire burns 1000 minutes).
export const FIRE_MAX = 1000
export const FIRE_STEP = 100
export const FIRE_DECAY_MS = FIRE_MAX * 60 * 1000
// How long throws are kept: the level is computed from them, starting from
// "no fire" this long ago. Two decay times make that practically exact (the
// fire from before then only matters in very contrived histories).
export const FIRE_KEEP_MS = 2 * FIRE_DECAY_MS
// A man may throw at most one box or bucket per this many ms (enforced by the rules).
export const THROW_COOLDOWN_MS = 3000
// How tall the flames are at FIRE_MAX, in meters (2/3 of the way up the screen).
export const FLAME_MAX_HEIGHT = 3.4

// ── Drunkenness ────────────────────────────────────────────────────────────
// The general drunkenness, 0..DRUNK_MAX, shared by everyone: each drink adds
// DRUNK_STEP, and it wears off DRUNK_MAX every DRUNK_DECAY_MS (5 points per
// minute: from 1000 to sober in 200 minutes). Drinks are kept DRUNK_KEEP_MS
// (computed like the fire's level, see FIRE_KEEP_MS).
export const DRUNK_MAX = 1000
export const DRUNK_STEP = 100
export const DRUNK_DECAY_MS = (DRUNK_MAX / 5) * 60 * 1000
export const DRUNK_KEEP_MS = 2 * DRUNK_DECAY_MS
// A man may drink at most once per this many ms (enforced by the rules).
export const DRINK_COOLDOWN_MS = 3000
// How long the drinking animation lasts, in ms.
export const DRINK_ANIM_MS = 2400

// ── Cigars ─────────────────────────────────────────────────────────────────
// A cigar burns CIGAR_MS, getting shorter in CIGAR_STEPS steps (one a
// minute), then it's gone. One at a time (enforced by the rules).
export const CIGAR_MS = 15 * 60 * 1000
export const CIGAR_STEPS = 15

// ── Names ──────────────────────────────────────────────────────────────────
export const NAME_MAX = 24
