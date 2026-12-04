// Account settings, the same on every device: the words shown for the top
// and bottom roles, and light or dark mode (migration 0013), and the last
// release whose notes I've seen (migration 0014), and whether to stop
// showing the welcome (migration 0015), and the body new poses start with
// (migration 0028), and how scene names and location nicknames show
// (migration 0037), and how long the journal stays unlocked after it was
// last used (migration 0038). Pure, so it's easy to test. The page's side is
// public/js/roles.js, theme.js, whats-new.js, welcome.js and pose-editor.js.
//
// A role name is stored only when it differs from the role itself, so an
// account that never chose one keeps following the defaults. Role names
// are plain text (like tag names), not encrypted: the page shows them
// before the journal is unlocked.

import { BadInput } from "../http.js";
import { cleanText, APP_VERSION_FORMAT } from "../parse.js";
import { SHAPE_RANGES } from "../poses/parse.js";

export const THEMES = ["light", "dark"];
/** How a person's scene name shows (migration 0037): after the name, before it, or in its place. */
export const SCENE_NAMES = ["first", "last", "only"];
/** What a tie's or workshop's card calls a location: its name or its nickname. */
export const LOCATION_CARDS = ["name", "nickname"];
/** How long the journal stays unlocked after it was last used, in minutes (migration 0038; public/js/lock-rules.js). */
export const UNLOCK_MINUTES = [10, 60, 480, 1440];
export const MAX_ROLE_NAME = 24;
/** Words a role name can't be, as they'd be confused with another role. */
// Audit is a workshop role (migration 0029): top and bottom can't be called that either.
const OTHER_ROLES = ["self tie", "spotter", "photographer", "audit"];

/**
 * @typedef {{
 *   top_label: string | null, bottom_label: string | null, theme: string | null, seen_release: string | null,
 *   hide_welcome: boolean, default_shape: number[] | null,
 *   scene_names: string | null, location_cards: string | null, unlock_minutes: number | null,
 * }} Settings
 * @typedef {Partial<Settings>} SettingsChange only the settings sent
 */

/**
 * The body of PUT /api/account/settings: any of top_label and bottom_label
 * (a word, or empty for the default), theme ("light" or "dark") and
 * seen_release (a version, e.g. 2026.10.19.001) and hide_welcome (true or
 * false) and default_shape (a pose's body shape, [gender, muscle, weight,
 * height], or null for the in-between body) and unlock_minutes (one of
 * UNLOCK_MINUTES).
 * Checked against `current` so the two role names never end up the same.
 * @param {Record<string, unknown>} body
 * @param {Settings} current
 * @returns {SettingsChange}
 */
export function parseSettings(body, current) {
  /** @type {SettingsChange} */
  const change = {};
  if (body.top_label !== undefined) change.top_label = roleName(body.top_label, "top");
  if (body.bottom_label !== undefined) change.bottom_label = roleName(body.bottom_label, "bottom");
  if (body.theme !== undefined) {
    if (typeof body.theme !== "string" || !THEMES.includes(body.theme)) throw new BadInput("Choose light or dark.");
    change.theme = body.theme;
  }
  if (body.seen_release !== undefined) {
    if (typeof body.seen_release !== "string" || !APP_VERSION_FORMAT.test(body.seen_release)) {
      throw new BadInput("That isn't a version of the app.");
    }
    change.seen_release = body.seen_release;
  }
  if (body.hide_welcome !== undefined) {
    if (typeof body.hide_welcome !== "boolean") throw new BadInput("Say whether to show the welcome again.");
    change.hide_welcome = body.hide_welcome;
  }
  if (body.default_shape !== undefined) change.default_shape = defaultShape(body.default_shape);
  if (body.scene_names !== undefined) change.scene_names = choiceOrNull(body.scene_names, SCENE_NAMES, "Choose first, last or only.");
  if (body.location_cards !== undefined) change.location_cards = choiceOrNull(body.location_cards, LOCATION_CARDS, "Choose name or nickname.");
  if (body.unlock_minutes !== undefined) {
    if (typeof body.unlock_minutes !== "number" || !UNLOCK_MINUTES.includes(body.unlock_minutes)) {
      throw new BadInput("Choose 10 minutes, 1 hour, 8 hours or 1 day.");
    }
    change.unlock_minutes = body.unlock_minutes;
  }
  if (!Object.keys(change).length) throw new BadInput("Nothing to change.");

  const top = shown("top", "top_label" in change ? change.top_label : current.top_label);
  const bottom = shown("bottom", "bottom_label" in change ? change.bottom_label : current.bottom_label);
  if (top.toLowerCase() === bottom.toLowerCase()) throw new BadInput("Give the two roles different names.");
  return change;
}

/**
 * One of `choices`, or null for the default.
 * @param {unknown} value
 * @param {string[]} choices
 * @param {string} message
 * @returns {string | null}
 */
function choiceOrNull(value, choices, message) {
  if (value === null) return null;
  if (typeof value !== "string" || !choices.includes(value)) throw new BadInput(message);
  return value;
}

/**
 * The default body shape as stored: four whole numbers within the poser's
 * sliders (src/poses/parse.js), or null.
 * @param {unknown} value
 * @returns {number[] | null}
 */
function defaultShape(value) {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length !== SHAPE_RANGES.length
    || !value.every((n, i) => Number.isInteger(n) && n >= SHAPE_RANGES[i][0] && n <= SHAPE_RANGES[i][1])) {
    throw new BadInput("That isn't a body shape the poser has.");
  }
  return [...value];
}

/**
 * A role name as stored: trimmed, inner spaces collapsed; null for empty
 * or for the role's own name.
 * @param {unknown} value
 * @param {"top" | "bottom"} role
 * @returns {string | null}
 */
function roleName(value, role) {
  if (value !== null && typeof value !== "string") throw new BadInput("A role name should be text.");
  const name = cleanText(value)?.replace(/\s+/g, " ") ?? null;
  if (name === null || name.toLowerCase() === role) return null;
  if (name.length > MAX_ROLE_NAME) throw new BadInput(`Keep role names to ${MAX_ROLE_NAME} characters or fewer.`);
  if (OTHER_ROLES.includes(name.toLowerCase())) throw new BadInput(`"${name}" is already a role. Choose another name.`);
  return name;
}

/**
 * @param {"top" | "bottom"} role
 * @param {string | null | undefined} label
 */
function shown(role, label) {
  return label ?? role;
}

/**
 * The settings a format 2 account keeps in its sealed settings record
 * instead (public/js/records/settings.js): never stored here for it.
 */
export const RECORD_SETTINGS = /** @type {const} */ (["top_label", "bottom_label", "default_shape", "scene_names", "location_cards"]);

/**
 * What GET /api/account/settings gives an account: a format 2 one gets
 * none of RECORD_SETTINGS (its page reads them from its records).
 * @param {Settings} settings
 * @param {1 | 2} format
 * @returns {Settings}
 */
export function settingsFor(settings, format) {
  return format === 2
    ? { ...settings, top_label: null, bottom_label: null, default_shape: null, scene_names: null, location_cards: null }
    : settings;
}

/**
 * A format 2 account's change can't hold RECORD_SETTINGS.
 * @param {Record<string, unknown>} body
 * @param {1 | 2} format
 */
export function checkFormat(body, format) {
  if (format === 2 && RECORD_SETTINGS.some((name) => body[name] !== undefined)) {
    throw new BadInput("Reload the app to save this.");
  }
}
