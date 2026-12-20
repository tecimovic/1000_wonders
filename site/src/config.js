// The numbers of the landing page's click counters (the rules use them too).

// One counted click per browser per this many ms: enough for a human, and a
// script can't pump the numbers faster than that.
export const CLICK_COOLDOWN_MS = 2000

// How long a click waits for its count to reach the server before the page
// moves on to the app anyway (a slow network must not block the click).
export const CLICK_WAIT_MS = 600
