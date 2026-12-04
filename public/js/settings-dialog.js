// The Settings dialog, opened from the menu: light/dark mode, this device's
// notifications (push-settings.js), how long the journal stays unlocked
// (lock.js), how people's scene names and locations'
// nicknames show (name-display.js), and the words used for the top and
// bottom roles (see settings.js and roles.js).
// The mode, the unlock time and the name choices change as soon as they're tapped; the role
// names wait for Save. Ids are prefixed settings- so they don't clash with
// the view.

import { h, privateField, showMessage } from "./dom.js";
import {
  loadSettings, saveRoleNames, saveTheme, currentTheme, saveNameSettings, saveUnlockMinutes, SETTINGS_SAVED,
} from "./settings.js";
import { UNLOCK_MINUTES, DEFAULT_UNLOCK_MINUTES, unlockLabel } from "./lock-rules.js";
import { currentSceneMode, currentLocationMode } from "./name-display.js";

/** What each choice shows, in lists and search results and on cards. */
const SCENE_FORMATS = {
  first: ["Scene Name (Name)", "Scene Name"],
  last: ["Name (Scene Name)", "Name"],
  only: ["Scene Name", "Scene Name"],
};
const LOCATION_FORMATS = { name: ["Name", "Name"], nickname: ["Name", "Nickname"] };

/**
 * A row of choices like the poser's mode switch, the chosen one filled,
 * with what it shows under it ("Lists & Search … Cards …").
 * @param {{ id: string, label: string, choices: [string, string][], formats: Record<string, string[]>,
 *   current: string, save: (value: string) => Promise<void>, message: HTMLElement }} options
 */
function choiceSetting({ id, label, choices, formats, current, save, message }) {
  const lists = h("span", { id: `${id}-lists` });
  const cards = h("span", { id: `${id}-cards` });
  const buttons = choices.map(([value, text]) => h("button", {
    type: "button", className: "setting-choice", "data-value": value, "aria-pressed": "false", onclick: () => choose(value),
  }, text));
  function show(/** @type {string} */ value) {
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.value === value));
    [lists.textContent, cards.textContent] = formats[value];
  }
  async function choose(/** @type {string} */ value) {
    show(value);
    try {
      await save(value);
    } catch (err) {
      showMessage(message, "Couldn't save: " + errorMessage(err), true);
    }
  }
  show(current);
  return h("div", { className: "setting-choices", id },
    h("p", { className: "setting-label", id: `${id}-label` }, label),
    h("div", { className: "setting-bar", role: "group", "aria-labelledby": `${id}-label` }, buttons),
    h("dl", { className: "setting-formats" }, h("dt", {}, "Lists & Search"), h("dd", {}, lists), h("dt", {}, "Cards"), h("dd", {}, cards)));
}
import { otherTheme } from "./theme.js";
import { DEFAULT_NAMES } from "./roles.js";
import { errorMessage } from "./api.js";
import { pushSettings } from "./push-settings.js";

/** Opens the dialog. Resolves once it's closed. */
export async function openSettings() {
  const message = h("p", { className: "message", id: "settings-message", role: "alert" });
  const darkSwitch = h("button", {
    type: "button", id: "settings-dark", className: "switch", role: "switch",
    "aria-checked": String(currentTheme() === "dark"), onclick: toggleTheme,
  }, h("span", { className: "switch-track", "aria-hidden": "true" }, h("span", { className: "switch-knob" })));
  const top = privateField(h("input", { id: "settings-top", type: "text", maxLength: 24, placeholder: DEFAULT_NAMES.top }));
  const bottom = privateField(h("input", { id: "settings-bottom", type: "text", maxLength: 24, placeholder: DEFAULT_NAMES.bottom }));
  const save = h("button", { type: "submit", className: "primary", id: "settings-save" }, "Save");
  // How long the journal stays unlocked without use (lock.js), saved as
  // soon as it's chosen.
  const unlockTime = h("select", { id: "settings-unlock", disabled: true, onchange: saveUnlockTime },
    UNLOCK_MINUTES.map((m) => h("option", { value: String(m) }, unlockLabel(m))));

  const form = h("form", { className: "settings-form", onsubmit: submit },
    h("div", { className: "settings-row" },
      h("label", { htmlFor: "settings-dark", id: "settings-dark-label" }, "Dark mode"), darkSwitch),
    pushSettings(),
    h("div", { className: "settings-row" },
      h("label", { htmlFor: "settings-unlock" }, "Stay unlocked for"), unlockTime),
    h("h3", { className: "settings-heading" }, "Customize role names"),
    h("label", { htmlFor: "settings-top" }, "Person tying is called:"), top,
    h("label", { htmlFor: "settings-bottom" }, "Person being tied is called:"), bottom,
    h("h3", { className: "settings-heading" }, "People"),
    choiceSetting({
      id: "settings-scene-names", label: "Scene names appear", message, current: currentSceneMode(), formats: SCENE_FORMATS,
      choices: [["first", "First"], ["last", "Last"], ["only", "Only"]],
      save: async (value) => { await saveNameSettings({ scene_names: /** @type {any} */ (value) }); namesChanged = true; },
    }),
    h("h3", { className: "settings-heading" }, "Locations"),
    choiceSetting({
      id: "settings-location-cards", label: "Cards display", message, current: currentLocationMode(), formats: LOCATION_FORMATS,
      choices: [["name", "Name"], ["nickname", "Nickname"]],
      save: async (value) => { await saveNameSettings({ location_cards: /** @type {any} */ (value) }); namesChanged = true; },
    }),
    message,
    save,
    h("button", { type: "button", className: "dialog-cancel", onclick: () => dialog.close() }, "Cancel"));
  darkSwitch.setAttribute("aria-labelledby", "settings-dark-label");

  const dialog = h("dialog", { className: "form-dialog settings-dialog", "aria-labelledby": "settings-title" },
    h("h2", { id: "settings-title" }, "Settings"), form);
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  // A name setting changed: the view redraws with it once this closes.
  let namesChanged = false;
  const closed = new Promise((resolve) => dialog.addEventListener("close", () => {
    dialog.remove();
    if (namesChanged) document.dispatchEvent(new CustomEvent(SETTINGS_SAVED));
    resolve(undefined);
  }));
  dialog.showModal();

  // Fill in the names already chosen (blank: the default, shown muted).
  save.disabled = true;
  try {
    const settings = await loadSettings();
    unlockTime.value = String(settings.unlock_minutes ?? DEFAULT_UNLOCK_MINUTES);
    unlockTime.disabled = false;
    top.value = settings.top_label ?? "";
    bottom.value = settings.bottom_label ?? "";
    save.disabled = false;
  } catch (err) {
    showMessage(message, "Couldn't load your settings: " + errorMessage(err), true);
  }

  async function saveUnlockTime() {
    showMessage(message, "");
    try {
      await saveUnlockMinutes(Number(unlockTime.value));
    } catch (err) {
      showMessage(message, "Couldn't save how long it stays unlocked: " + errorMessage(err), true);
    }
  }

  async function toggleTheme() {
    const next = otherTheme(currentTheme());
    darkSwitch.setAttribute("aria-checked", String(next === "dark"));
    try {
      await saveTheme(next);
    } catch (err) {
      showMessage(message, "Changed here, but couldn't save it for your other devices: " + errorMessage(err), true);
    }
  }

  /** @param {SubmitEvent} event */
  async function submit(event) {
    event.preventDefault();
    save.disabled = true;
    try {
      await saveRoleNames(top.value, bottom.value);
      dialog.close();
    } catch (err) {
      showMessage(message, "Couldn't save: " + errorMessage(err), true);
      save.disabled = false;
    }
  }

  return closed;
}
