// The account's settings on the page: role names (roles.js) and light/dark
// mode (theme.js), read once the journal is unlocked and saved from the
// Settings dialog (settings-dialog.js), the last release notes seen
// (whats-new.js), whether the welcome tour has been seen (tour.js), the body new
// poses start with (pose-editor.js), how names show (name-display.js) and
// how long the journal stays unlocked (lock.js).
// See src/account/settings.js.

import { setRoleNames, namesToAdopt } from "./roles.js";
import { THEME_KEY, parseChoice, shownTheme } from "./theme.js";
import { onWipe } from "./vault.js";
import { getSettings, saveSettings } from "./store/index.js";
import { setNameSettings } from "./name-display.js";
import { setUnlockMinutes } from "./lock.js";

/**
 * @typedef {{
 *   top_label: string | null, bottom_label: string | null, theme: string | null, seen_release: string | null,
 *   hide_welcome: boolean, default_shape: import("./figure-body.js").Shape | null,
 *   scene_names: "first" | "last" | "only" | null, location_cards: "name" | "nickname" | null,
 *   unlock_minutes: number | null,
 * }} Settings
 */

/** Fired on document when Settings saves new role names, so the view redraws with them. */
export const SETTINGS_SAVED = "settings-saved";

/** @type {Settings | null} */
let loaded = null;

/**
 * Reads my settings (once per unlock) and puts them to use. An account
 * that hasn't chosen a mode yet (from before modes were saved) keeps the
 * one this device is showing, saved for its other devices.
 * @returns {Promise<Settings>}
 */
export async function loadSettings() {
  if (loaded) return loaded;
  const settings = /** @type {Settings} */ (await getSettings());
  loaded = settings;
  setRoleNames(settings);
  setNameSettings(settings);
  setUnlockMinutes(settings.unlock_minutes ?? null);
  const theme = parseChoice(settings.theme);
  if (theme) showTheme(theme);
  else saveTheme(currentTheme()).catch(() => {});
  return settings;
}

/** The settings as last read or saved; null before loadSettings(). */
export function currentSettings() {
  return loaded;
}

/**
 * Saves new role names (empty for the default), then has the view redraw
 * (unless redraw is false: the Your data view, which shows no roles, keeps
 * its import message).
 * @param {string} top
 * @param {string} bottom
 * @param {{ redraw?: boolean }} [options]
 */
export async function saveRoleNames(top, bottom, { redraw = true } = {}) {
  const settings = /** @type {Settings} */ (await saveSettings({ top_label: top, bottom_label: bottom }));
  loaded = settings;
  setRoleNames(settings);
  if (redraw) document.dispatchEvent(new CustomEvent(SETTINGS_SAVED));
}

/**
 * After an import: takes the file's role names if I'm still on the
 * defaults (see namesToAdopt).
 * @param {{ top_label: string | null, bottom_label: string | null } | null} fromFile
 * @returns {Promise<boolean>} whether they were taken
 */
export async function adoptRoleNames(fromFile) {
  const names = namesToAdopt(await loadSettings(), fromFile);
  if (!names) return false;
  await saveRoleNames(names.top, names.bottom, { redraw: false });
  return true;
}

/**
 * Saves how scene names and location nicknames show (Settings). The view
 * redraws with them once Settings closes (settings-dialog.js), as redrawing
 * closes any dialog.
 * @param {{ scene_names?: "first" | "last" | "only", location_cards?: "name" | "nickname" }} change
 */
export async function saveNameSettings(change) {
  const settings = /** @type {Settings} */ (await saveSettings(change));
  loaded = settings;
  setNameSettings(settings);
}

/**
 * Saves the body new poses start with (the poser's "Save as default").
 * @param {import("./figure-body.js").Shape} shape
 */
export async function saveDefaultShape(shape) {
  const settings = await saveSettings({ default_shape: shape });
  if (loaded) loaded = { ...loaded, default_shape: settings.default_shape };
}

/**
 * An import's poser default body, taken if I haven't saved one.
 * @param {number[] | null} fromFile
 * @returns {Promise<boolean>} whether it was taken
 */
export async function adoptDefaultShape(fromFile) {
  if (!fromFile || (await loadSettings()).default_shape) return false;
  await saveDefaultShape(/** @type {import("./figure-body.js").Shape} */ (fromFile));
  return true;
}

/**
 * Saves how long the journal stays unlocked without use ("Stay unlocked
 * for", the same on every device), and starts counting with it now.
 * @param {number} minutes one of lock-rules.js's UNLOCK_MINUTES
 */
export async function saveUnlockMinutes(minutes) {
  const settings = await saveSettings({ unlock_minutes: minutes });
  setUnlockMinutes(settings.unlock_minutes ?? null);
  if (loaded) loaded = { ...loaded, unlock_minutes: settings.unlock_minutes ?? null };
}

/**
 * Remembers on my account that I've seen this version's release notes.
 * @param {string} version
 */
export async function saveSeenRelease(version) {
  const settings = await saveSettings({ seen_release: version });
  if (loaded) loaded = { ...loaded, seen_release: settings.seen_release };
}

/**
 * Remembers on my account that I've finished or skipped the welcome tour,
 * so it isn't shown again after unlocking. Kept in hide_welcome, the
 * setting of the welcome the tour replaced.
 */
export async function saveTourSeen() {
  const settings = await saveSettings({ hide_welcome: true });
  if (loaded) loaded = { ...loaded, hide_welcome: settings.hide_welcome };
}

/** @returns {import("./theme.js").Theme} the mode on screen */
export function currentTheme() {
  return shownTheme(parseChoice(document.documentElement.dataset.theme));
}

/**
 * Shows a mode now and saves it to my account, so my other devices use it
 * too. The page keeps it even if saving fails (e.g. offline).
 * @param {import("./theme.js").Theme} theme
 */
export async function saveTheme(theme) {
  showTheme(theme);
  const settings = await saveSettings({ theme });
  if (loaded) loaded = { ...loaded, theme: settings.theme };
}

/**
 * Shows a mode, and remembers it on this device for theme-init.js. Just a
 * convenience: if storage is blocked, the account's mode still applies
 * once signed in.
 * @param {import("./theme.js").Theme} theme
 */
function showTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // storage blocked
  }
}

// Locking (or signing out) may mean someone else signs in next: back to the
// default names until their settings are read. The mode stays on screen.
onWipe(() => {
  loaded = null;
  setRoleNames(null);
  setNameSettings({});
});
