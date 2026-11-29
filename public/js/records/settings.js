// The settings a format 2 account keeps in its sealed settings record: the
// words shown for top and bottom, the body new poses start with, and how
// scene names and location nicknames show. The
// rest (light or dark mode, the release notes and welcome seen) stay on the
// server, shown before the journal is unlocked. The server's checks
// (src/account/settings.js), with its messages. Pure.

import { BadEdit, cleanText } from "./parse.js";

/** In the record, not on the server. */
export const RECORD_SETTINGS = /** @type {const} */ (["top_label", "bottom_label", "default_shape", "scene_names", "location_cards"]);
/** How a person's scene name shows, and what a card calls a location (src/account/settings.js's, kept in step by a unit test). */
export const SCENE_NAMES = Object.freeze(["first", "last", "only"]);
export const LOCATION_CARDS = Object.freeze(["name", "nickname"]);
export const MAX_ROLE_NAME = 24;
/** The poser's sliders: gender, muscle, weight, height (src/poses/parse.js's, kept in step by a unit test). */
export const SHAPE_RANGES = Object.freeze([[0, 100], [0, 100], [0, 100], [150, 200]]);
const OTHER_ROLES = ["self tie", "spotter", "photographer", "audit"];

/**
 * A role name as kept: trimmed, inner spaces collapsed; null for empty or
 * for the role's own name.
 * @param {unknown} value
 * @param {"top" | "bottom"} role
 * @returns {string | null}
 */
export function roleName(value, role) {
  if (value !== null && value !== undefined && typeof value !== "string") throw new BadEdit("A role name should be text.");
  const name = cleanText(value)?.replace(/\s+/g, " ") ?? null;
  if (name === null || name.toLowerCase() === role) return null;
  if (name.length > MAX_ROLE_NAME) throw new BadEdit(`Keep role names to ${MAX_ROLE_NAME} characters or fewer.`);
  if (OTHER_ROLES.includes(name.toLowerCase())) throw new BadEdit(`"${name}" is already a role. Choose another name.`);
  return name;
}

/**
 * One of `choices`, or null for the default.
 * @param {unknown} value
 * @param {readonly string[]} choices
 * @param {string} message
 * @returns {string | null}
 */
function choice(value, choices, message) {
  if (value === null) return null;
  if (typeof value !== "string" || !choices.includes(value)) throw new BadEdit(message);
  return value;
}

/**
 * A default body shape: four whole numbers within the sliders, or null.
 * @param {unknown} value
 * @returns {number[] | null}
 */
export function defaultShape(value) {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length !== SHAPE_RANGES.length
    || !value.every((n, i) => Number.isInteger(n) && n >= SHAPE_RANGES[i][0] && n <= SHAPE_RANGES[i][1])) {
    throw new BadEdit("That isn't a body shape the poser has.");
  }
  return [...value];
}

/**
 * The settings record with a change made: only the record's settings,
 * checked; the two role names must differ.
 * @param {Record<string, any>} body the record's now
 * @param {Record<string, unknown>} change
 * @param {string} now
 */
export function settingsChanged(body, change, now) {
  /** @type {Record<string, any>} */
  const next = { ...body, updated_at: now };
  if (change.top_label !== undefined) next.top_label = roleName(change.top_label, "top");
  if (change.bottom_label !== undefined) next.bottom_label = roleName(change.bottom_label, "bottom");
  if (change.default_shape !== undefined) next.default_shape = defaultShape(change.default_shape);
  if (change.scene_names !== undefined) next.scene_names = choice(change.scene_names, SCENE_NAMES, "Choose first, last or only.");
  if (change.location_cards !== undefined) next.location_cards = choice(change.location_cards, LOCATION_CARDS, "Choose name or nickname.");
  const top = next.top_label ?? "top";
  const bottom = next.bottom_label ?? "bottom";
  if (top.toLowerCase() === bottom.toLowerCase()) throw new BadEdit("Give the two roles different names.");
  for (const name of RECORD_SETTINGS) if (next[name] === null) delete next[name];
  return next;
}
