// Which forms left open at a lock open again, and in what order (pure;
// form-drafts.js does it). Each open form and poser gives a snapshot as
// it's kept, in the order they were opened; at the next unlock each form
// opens again, and a poser opened from one opens again over it.

/** @typedef {"tie" | "plan" | "workshop" | "person" | "location" | "poser"} DraftKind */
/** @typedef {{ kind: DraftKind, state: any }} Draft */
/**
 * A form to open again, and the poser opened from it, if any. A poser
 * opened on its own (the nav's) has no form.
 * @typedef {{ form: Draft | null, poser: Draft | null }} RestoreStep
 */

export const DRAFT_KINDS = /** @type {const} */ (["tie", "plan", "workshop", "person", "location", "poser"]);

/**
 * The steps to open the drafts again. Anything that isn't a draft is left
 * out; a poser that was opened from a form goes with the form before it
 * (or is left out without one).
 * @param {unknown} drafts as kept
 * @returns {RestoreStep[]}
 */
export function restoreSteps(drafts) {
  if (!Array.isArray(drafts)) return [];
  /** @type {RestoreStep[]} */
  const steps = [];
  for (const draft of drafts) {
    if (!draft || typeof draft !== "object" || !DRAFT_KINDS.includes(draft.kind) || !draft.state || typeof draft.state !== "object") continue;
    if (draft.kind !== "poser") {
      steps.push({ form: draft, poser: null });
    } else if (draft.state.standalone) {
      steps.push({ form: null, poser: draft });
    } else {
      // Over the last form opened, if it has no poser yet.
      const owner = steps.findLast((step) => step.form);
      if (owner && !owner.poser) owner.poser = draft;
    }
  }
  return steps;
}

/**
 * What the forms say once open again, for a draft whose photos or videos,
 * not yet saved, couldn't be kept.
 * @param {number} dropped
 */
export function droppedVisualsText(dropped) {
  if (dropped <= 0) return "";
  return dropped === 1
    ? "Opened again as you left it, but the photo or video that wasn't saved yet couldn't be kept: add it again."
    : `Opened again as you left it, but the ${dropped} photos and videos that weren't saved yet couldn't be kept: add them again.`;
}

/**
 * A rating kept with a draft (as the form's hidden field holds it), or
 * null: 1 to 5 only.
 * @param {unknown} value
 * @returns {number | null}
 */
export function ratingOrNull(value) {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}
