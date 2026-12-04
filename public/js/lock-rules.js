// When the journal locks itself. Pure, so it's easy to test; lock.js
// watches the page and asks.
//
// One limit, chosen in Settings ("Stay unlocked for", unlock_minutes, the
// same on every device): that long without a tap, key or scroll in any of
// the account's tabs locks it, whether the page is in view or not. Closing
// or reloading the page still locks it at once (lock.js).

/** The choices, in minutes: 10 minutes, 1 hour, 8 hours, 1 day. */
export const UNLOCK_MINUTES = /** @type {const} */ ([10, 60, 480, 1440]);
/** An account that hasn't chosen yet (unlock_minutes null) stays unlocked an hour. */
export const DEFAULT_UNLOCK_MINUTES = 60;

/**
 * The limit in milliseconds for a setting (anything unknown is the default).
 * @param {number | null | undefined} minutes
 */
export function unlockLimitMs(minutes) {
  const chosen = UNLOCK_MINUTES.find((m) => m === minutes) ?? DEFAULT_UNLOCK_MINUTES;
  return chosen * 60 * 1000;
}

/**
 * The words for a choice ("10 minutes", "1 hour", "8 hours", "1 day").
 * @param {number} minutes one of UNLOCK_MINUTES
 */
export function unlockLabel(minutes) {
  if (minutes % 1440 === 0) return minutes === 1440 ? "1 day" : `${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? "1 hour" : `${minutes / 60} hours`;
  return `${minutes} minutes`;
}

/**
 * The last use of the app: this tab's, or another tab's (shared through
 * localStorage) if later. A shared time in the future (another clock, or
 * tampering) counts as now, so it can't hold the journal open for good.
 * @param {number} now
 * @param {number} own
 * @param {number | null} shared
 */
export function lastUse(now, own, shared) {
  if (shared === null || !Number.isFinite(shared)) return own;
  return Math.max(own, Math.min(shared, now));
}

/**
 * Whether the journal should lock now.
 * @param {{ now: number, lastActivity: number, limitMs: number }} state
 */
export function shouldLock({ now, lastActivity, limitMs }) {
  return now - lastActivity >= limitMs;
}
