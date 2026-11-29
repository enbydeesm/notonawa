// The Linked dialog, opened from "Linked" on the People dialog of someone
// whose account is connected to mine: whether I've shared my profile with
// them, then Safety Number (format 2, contact-verify.js) and Unlink
// (connections.js's question), with ✕ to close. Opens over the People
// dialog; what the buttons go on to do is the caller's.

import { h } from "./dom.js";
import { dialogIcon } from "./dialog-icons.js";
import { shieldIcon } from "./contact-verify.js";
import { brokenLinkIcon } from "./connections.js";

/**
 * @param {string} name theirs
 * @param {{ verified: boolean, keyChanged: boolean, shared?: boolean } | null} status their contact's
 *   (format 2), or null: a format 1 connection, which carries no profiles or safety number
 * @returns {Promise<"safety" | "unlink" | null>} the button chosen, or null for ✕
 */
export function openLinkedDialog(name, status) {
  return new Promise((resolve) => {
    /** @type {"safety" | "unlink" | null} */
    let result = null;
    const done = (/** @type {"safety" | "unlink"} */ choice) => { result = choice; dialog.close(); };
    const shared = !!status?.shared;
    const line = status
      ? (shared ? `You've shared your profile with ${name}.` : `You haven't shared your profile with ${name}.`)
      : `To share your profile with ${name}, send them a profile invite.`;
    const dialog = h("dialog", { className: "form-dialog linked-dialog", "aria-labelledby": "linked-heading" },
      h("div", { className: "dialog-header" },
        h("h2", { id: "linked-heading" }, `Linked to ${name}`),
        h("button", { type: "button", className: "icon-button", id: "linked-close", "aria-label": "Close", title: "Close", onclick: () => dialog.close() },
          dialogIcon("close"))),
      h("p", { className: `linked-status${shared ? " shared" : ""}`, id: "linked-status" }, line),
      h("div", { className: "linked-actions" },
        status ? h("button", { type: "button", className: "outline", id: "linked-safety", onclick: () => done("safety") },
          shieldIcon(status.verified && !status.keyChanged), h("span", {}, "Safety Number")) : null,
        h("button", { type: "button", className: "danger", id: "linked-unlink", onclick: () => done("unlink") },
          brokenLinkIcon(), h("span", {}, "Unlink"))));
    dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}
