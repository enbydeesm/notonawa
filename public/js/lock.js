// Locks the journal by itself (lock-rules.js): once the time chosen in
// Settings ("Stay unlocked for", an hour until one's chosen) has passed
// without use in any of the account's tabs, and when the page goes away
// (closing the tab, reloading, leaving the site). Sign-out and an ended
// session lock it too (account view, api.js).
//
// Before locking by time, the forms and poser left open are kept, sealed,
// to open again at the next unlock (form-drafts.js).
//
// Browsers slow timers right down in background tabs, so the time is also
// checked as soon as the page is visible again, before anything is shown.

import { shouldLock, unlockLimitMs, lastUse } from "./lock-rules.js";
import { isUnlocked, lock, onWipe } from "./vault.js";
import { keepDrafts } from "./form-drafts.js";

const CHECK_EVERY_MS = 30 * 1000;
// Another tab's use counts too: the time of the last one, on this device
// only (it says nothing of the journal). Written at most this often.
const SHARED_KEY = "notonawa-last-use";
const SHARE_EVERY_MS = 15 * 1000;
// How long keeping the open forms may hold up locking.
const KEEP_FOR_MS = 5 * 1000;

/** The account's choice (settings.js sets it once unlocked; null: not chosen). @type {number | null} */
let minutes = null;
onWipe(() => { minutes = null; });

/**
 * The account's "Stay unlocked for", in minutes, once its settings are read
 * (or changed in Settings).
 * @param {number | null} chosen
 */
export function setUnlockMinutes(chosen) {
  minutes = chosen;
}

/** Counts as using the app (watchForLock sets it). */
let markActive = () => {};

/**
 * Work the app is doing for me counts as using it: a long conversion
 * mustn't lock part-way for want of a tap.
 */
export function noteActivity() {
  markActive();
}
const ACTIVITY = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"];

/** @returns {number | null} */
function sharedUse() {
  try {
    const value = localStorage.getItem(SHARED_KEY);
    return value === null ? null : Number(value);
  } catch {
    return null; // storage refused (some private modes): this tab's own use only
  }
}

/** @param {number} time */
function shareUse(time) {
  try {
    localStorage.setItem(SHARED_KEY, String(time));
  } catch {
    // As above.
  }
}

/** Starts watching. Call once, from app.js. */
export function watchForLock() {
  let lastActivity = Date.now();
  let lastShared = 0;
  let locking = false;

  async function check() {
    if (locking || !isUnlocked()) return;
    const now = Date.now();
    const last = lastUse(now, lastActivity, sharedUse());
    if (!shouldLock({ now, lastActivity: last, limitMs: unlockLimitMs(minutes) })) return;
    locking = true;
    try {
      await Promise.race([keepDrafts(), new Promise((resolve) => setTimeout(resolve, KEEP_FOR_MS))]);
    } catch (err) {
      console.error("Couldn't keep the open forms:", err);
    } finally {
      locking = false;
      lock();
    }
  }

  const active = () => {
    lastActivity = Date.now();
    if (lastActivity - lastShared >= SHARE_EVERY_MS) {
      lastShared = lastActivity;
      shareUse(lastActivity);
    }
  };
  markActive = active;
  for (const type of ACTIVITY) document.addEventListener(type, active, { capture: true, passive: true });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    // Checked before counting coming back as use, so the time away counts.
    check().finally(active);
  });
  window.addEventListener("pagehide", () => lock());
  setInterval(check, CHECK_EVERY_MS);
  return { active };
}
