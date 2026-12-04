// Once, after the next unlock, for accounts from before "Stay unlocked for"
// (unlock_minutes still null): says it can now be chosen, with a drop-down
// on 1 hour, and that it's in Settings too. However it closes, the choice
// shown is saved, so it's asked only once (on any device).

import { h } from "./dom.js";
import { loadSettings, saveUnlockMinutes } from "./settings.js";
import { UNLOCK_MINUTES, DEFAULT_UNLOCK_MINUTES, unlockLabel } from "./lock-rules.js";

/**
 * Asks, if this account hasn't chosen yet. Resolves once it's answered (or
 * at once, if there's nothing to ask).
 * @returns {Promise<boolean>} whether it asked
 */
export async function askUnlockTimeOnce() {
  const settings = await loadSettings();
  if (settings.unlock_minutes != null) return false;
  const choice = h("select", { id: "unlock-prompt-time" },
    UNLOCK_MINUTES.map((m) => h("option", { value: String(m), selected: m === DEFAULT_UNLOCK_MINUTES }, unlockLabel(m))));
  choice.value = String(DEFAULT_UNLOCK_MINUTES);
  const message = h("p", { className: "message", id: "unlock-prompt-message", role: "alert" });
  await new Promise((resolve) => {
    const dialog = h("dialog", { className: "form-dialog unlock-prompt", "aria-labelledby": "unlock-prompt-heading" },
      h("h2", { id: "unlock-prompt-heading" }, "Stay unlocked for longer"),
      h("p", {}, "You can now choose how long your journal stays unlocked without use before it asks for your passkey again."),
      h("label", { htmlFor: "unlock-prompt-time" }, "Stay unlocked for"),
      choice,
      h("p", { className: "hint" }, "You can change this any time in Settings."),
      message,
      h("div", { className: "dialog-footer" },
        h("button", { type: "button", className: "primary", id: "unlock-prompt-save", onclick: () => dialog.close() }, "Save")));
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(undefined);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
  // Esc counts as Save: what was shown is the choice. A failure (offline)
  // asks again after the next unlock.
  await saveUnlockMinutes(Number(choice.value)).catch(() => {});
  return true;
}
