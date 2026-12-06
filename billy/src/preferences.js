// The player's preferences, kept in the browser's localStorage as ONE JSON
// object under STORAGE_KEY. Every user preference of Billy lives in this
// object: to add one, add it (with its default) to DEFAULTS below, and read
// and write it only through loadPreferences() / savePreference(). See
// "Billy development guide" in billy/doc/billy-maintanence.md.
//
//   progress   Where to continue after the page is reopened: the way Billy
//              last entered the room or tunnel he died in (see
//              progress / onProgress in game/engine.js), or null for a new
//              game. Saved every time Billy dies; cleared when he wins.
//   hideHelp   { room, tunnel }: true once the player chose "Dismiss, don't
//              show again" on that help (the controls shown on first
//              entering a room / a tunnel). Then it never shows again.
//
// Session preferences: the same idea, but kept in sessionStorage, so they
// last while the tab is open (reloads included) and are forgotten when the
// tab or browser is closed. Same rules: one JSON object, add new ones to
// SESSION_DEFAULTS, use only loadSessionPreferences() /
// saveSessionPreference().
//
//   dismissedHelp  { room, tunnel }: true once the player chose plain
//                  "Dismiss" on that help: no more of it this session.
//
// The engine (game/) never touches localStorage: GameScreen.vue passes the
// preferences in and saves what the engine reports.

const STORAGE_KEY = 'billy.preferences'

export const DEFAULTS = {
  progress: null,
  hideHelp: { room: false, tunnel: false }
}

export const SESSION_DEFAULTS = {
  dismissedHelp: { room: false, tunnel: false }
}

// Reads one JSON object from `storage` (a function, so a missing or blocked
// storage throws inside the try), over `defaults`. Never throws.
function load(storage, defaults) {
  let stored = {}
  try {
    const parsed = JSON.parse(storage().getItem(STORAGE_KEY) ?? '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) stored = parsed
  } catch {
    // Unreadable or no storage (private mode, blocked): use the defaults.
  }
  return { ...structuredClone(defaults), ...stored }
}

function save(storage, defaults, name, value) {
  if (!(name in defaults)) throw new Error(`Unknown preference "${name}": add it to the defaults in preferences.js`)
  const preferences = load(storage, defaults)
  preferences[name] = value
  try {
    storage().setItem(STORAGE_KEY, JSON.stringify(preferences))
  } catch {
    // Storage full or blocked: the game goes on, it just won't remember.
  }
}

/** All preferences: the stored ones over the defaults. Never throws. */
export function loadPreferences() {
  return load(() => localStorage, DEFAULTS)
}

/** Sets preference `name` to `value` and stores the whole object. */
export function savePreference(name, value) {
  save(() => localStorage, DEFAULTS, name, value)
}

/** All session preferences (sessionStorage): stored over the defaults. */
export function loadSessionPreferences() {
  return load(() => sessionStorage, SESSION_DEFAULTS)
}

/** Sets session preference `name` to `value`, for the rest of this session. */
export function saveSessionPreference(name, value) {
  save(() => sessionStorage, SESSION_DEFAULTS, name, value)
}
