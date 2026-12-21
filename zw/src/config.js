// THE place for Zigbee Wars' numbers. Everything else imports them from here:
// the game (game.js and the components) AND the database rules, which are
// generated from these values (zw/rules/database.rules.mjs →
// zw/database.rules.json; `npm run build:zw-rules`, also run by the rules tests
// and by ./p deploy). Change a number here, and only here.

// ── Missiles ───────────────────────────────────────────────────────────────
// How many missiles a full magazine holds (and every ship starts with).
export const MAX_MISSILE = 8
// Milliseconds to reload one missile, while the magazine isn't full.
export const MISSILE_RELOAD_RATE = 500
// An incoming missile flies unseen for MISSILE_HIDDEN_MS, then is visible on
// the target's channel for MISSILE_WARNING_MS (the chance to dodge), then strikes.
export const MISSILE_HIDDEN_MS = 1000
export const MISSILE_WARNING_MS = 500
// How much the server forgives the reload timing (network jitter), in
// missiles: 0.5 = half a reload. Keep it below 1, or cheaters fire for free.
export const RELOAD_SLACK = 0.5

// ── Ethers ─────────────────────────────────────────────────────────────────
// Players per ether; the next one gets "Maximum ether congestion reached".
export const MAX_PLAYERS = 32
// If every other living player is offline this long (after the first kill),
// the last one online wins.
export const ABANDON_MS = 10000
// Kills older than this drop out of an ether's casualty feed (and the
// database), so an ether that lives forever doesn't grow forever.
export const KILL_FEED_KEEP_MS = 3600 * 1000
// The channels (Zigbee's 2.4 GHz channels 11 to 26).
export const FIRST_CHANNEL = 11
export const LAST_CHANNEL = 26

// ── Names ──────────────────────────────────────────────────────────────────
export const NAME_MAX = 40 // ether names
// What a player may call an ether: "Ether N", nothing else (players don't get
// to pick names: no rude ether names in the lobby). Only the etherverse
// administration may name or rename an ether freely. Checked by the rules too.
export const ETHER_NAME_PATTERN = '^Ether [1-9][0-9]*$'
export const PLAYER_NAME_MAX = 24

// ── Administration ─────────────────────────────────────────────────────────
// How long an admin login lasts.
export const ADMIN_MS = 6 * 3600 * 1000
