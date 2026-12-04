// Forms left open when the journal locks itself open again at the next
// unlock, as they were left: a tie, plan or workshop being written, a
// person or location, and the poser (draft-rules.js says in what order).
//
// Each open form registers a snapshot of itself (registerDraft). Just
// before a lock by time (lock.js), and when another tab locks, the
// snapshots are sealed in the crypto Worker (crypto/drafts.js) and kept
// here, in memory only: closing or reloading the page forgets them, as
// does signing out. After the next unlock they're opened, and each form
// opens again (restoreDrafts, from app.js), counting as changed so
// nothing's lost by closing it without asking.
//
// Photos and videos added to a new item but not saved yet aren't kept
// (they'd need sealing as files); the form says so.

import { sealDraft, openDraft, isUnlocked } from "./vault.js";
import { restoreSteps } from "./draft-rules.js";

/** @typedef {import("./draft-rules.js").DraftKind} DraftKind */
/** @typedef {import("./draft-rules.js").Draft} Draft */
/**
 * A form opened again: the poser opened from it, opened again over it.
 * @typedef {{ reopenPoser?: (state: any) => void }} Restored
 */

/** The open forms, in the order they opened. @type {{ kind: DraftKind, snapshot: () => any }[]} */
const open = [];
/** The drafts kept at the last lock, sealed, until the next unlock. @type {string | null} */
let kept = null;
/** People's and Locations' forms open in their own views: the view's opener, while it's shown. */
const openers = new Map();

/**
 * An open form, to keep if the journal locks itself. Call the result once
 * it closes.
 * @param {DraftKind} kind
 * @param {() => any} snapshot its state, as its form opens again from it (JSON)
 * @returns {() => void}
 */
export function registerDraft(kind, snapshot) {
  const entry = { kind, snapshot };
  open.push(entry);
  return () => {
    const at = open.indexOf(entry);
    if (at >= 0) open.splice(at, 1);
  };
}

/**
 * Seals the open forms to open again after the next unlock. Before the
 * key goes: call it while still unlocked. A form whose snapshot fails is
 * left out, rather than stopping the rest.
 */
export async function keepDrafts() {
  if (!isUnlocked() || open.length === 0) return;
  /** @type {Draft[]} */
  const drafts = [];
  for (const { kind, snapshot } of open) {
    try {
      drafts.push({ kind, state: snapshot() });
    } catch (err) {
      console.error("Couldn't keep a form:", err);
    }
  }
  if (drafts.length) kept = await sealDraft(drafts);
}

/** Forgets any drafts kept (signing out: they're no one else's). */
export function dropDrafts() {
  kept = null;
}

/**
 * The People or Locations view's way to open its form again, while it's
 * shown.
 * @param {"person" | "location"} kind
 * @param {(state: any) => Restored | null} opener
 * @param {AbortSignal} signal the view's
 */
export function onDraft(kind, opener, signal) {
  openers.set(kind, opener);
  signal.addEventListener("abort", () => {
    if (openers.get(kind) === opener) openers.delete(kind);
  });
}

/** The forms that open themselves. @type {Record<string, () => Promise<(state: any) => Restored | null>>} */
const RESTORERS = {
  tie: () => import("./tie-form.js").then((m) => m.restoreTieForm),
  plan: () => import("./plan-form.js").then((m) => m.restorePlanForm),
  workshop: () => import("./workshop-form.js").then((m) => m.restoreWorkshopForm),
};

/**
 * After an unlock: opens the forms kept at the lock again, once. Nothing
 * kept, or kept for someone else (it won't open), opens nothing.
 * @returns {Promise<number>} how many forms (and posers) opened again
 */
export async function restoreDrafts() {
  const sealed = kept;
  kept = null;
  if (!sealed) return 0;
  let drafts;
  try {
    drafts = await openDraft(sealed);
  } catch {
    return 0;
  }
  let opened = 0;
  for (const { form, poser } of restoreSteps(drafts)) {
    try {
      /** @type {Restored | null} */
      let restored = null;
      if (form) {
        const opener = form.kind in RESTORERS ? await RESTORERS[form.kind]() : openers.get(form.kind);
        restored = opener ? opener(form.state) : null;
        if (restored) opened++;
      }
      if (poser && form && restored?.reopenPoser) {
        restored.reopenPoser(poser.state);
        opened++;
      } else if (poser && !form) {
        const { openStandalonePoser } = await import("./standalone-poser.js");
        openStandalonePoser(poser.state.pose);
        opened++;
      }
    } catch (err) {
      console.error("Couldn't open a form again:", err);
    }
  }
  return opened;
}
