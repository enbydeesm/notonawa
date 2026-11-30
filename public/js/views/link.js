// /link#<request id>.<key hash>: a new device's sign-in request, scanned
// from its QR code with this (signed-in) device's camera. Approving it
// sends this account's data key, sealed to the new device, so it asks
// for the number the new device shows first (someone who sent the code
// couldn't see it), then for the passkey, then shows the code to type on
// the new device (which only trusts the key once it's typed). See
// link-flows.js.

import { errorMessage } from "../api.js";
import { h, $, privateField } from "../dom.js";
import { pendingLink, forgetLink } from "../pending-link.js";
import { linkRequest, approveLink, declineLink, LinkMismatch } from "../link-flows.js";
import { readNumber } from "../crypto/link.js";

/**
 * @param {HTMLElement} root
 * @param {{ signal: AbortSignal }} options
 */
export async function mount(root, { signal }) {
  const body = $("#link-body", root);
  /** @param {...(Node | string)} children */
  const show = (...children) => { if (!signal.aborted) body.replaceChildren(...children); };
  const say = (/** @type {string} */ text, className = "") => show(h("p", { id: "link-said", className }, text));

  const { scanned, damaged } = pendingLink();
  if (!scanned) {
    return say(damaged
      ? "That code is damaged. Start again on the new device and scan its new code."
      : "To sign in on a new device, choose \"Sign in with another device\" on it, then scan the code it shows with this device's camera.");
  }

  say("Checking…");
  /** @type {Awaited<ReturnType<typeof linkRequest>>} */
  let request;
  try {
    request = await linkRequest(scanned);
  } catch (err) {
    forgetLink();
    if (err instanceof LinkMismatch) {
      await declineLink(scanned.id);
      return say(err.message, "warning-note");
    }
    return say(errorMessage(err));
  }

  const status = h("p", { className: "message", id: "link-message", role: "status" });
  const typed = /** @type {HTMLInputElement} */ (privateField(h("input", {
    id: "link-number-typed", inputMode: "numeric", maxLength: 2, className: "link-number-input",
  })));
  const approve = /** @type {HTMLButtonElement} */ (h("button", { type: "submit", className: "primary", id: "link-approve" }, "Approve"));
  const submit = async (/** @type {Event} */ e) => {
    e.preventDefault();
    const number = readNumber(typed.value);
    if (number === null) {
      status.textContent = "Type the 2-digit number the new device shows.";
      return;
    }
    approve.disabled = true;
    if (number !== request.number) {
      forgetLink();
      await declineLink(request.id);
      return say("That isn't the number the new device shows, so this sign-in has been cancelled. If the device is yours, "
        + "start again on it.", "warning-note");
    }
    status.textContent = "Confirm it's you with your passkey…";
    try {
      const code = await approveLink(request);
      forgetLink();
      show(
        h("p", {}, "Approved. Type this code on the new device to finish signing in there:"),
        h("p", { className: "link-number", id: "link-code-show" }, `${code.slice(0, 3)} ${code.slice(3)}`),
        h("p", { className: "hint" }, "Only type it on the device in front of you. It works once."),
      );
    } catch (err) {
      status.textContent = errorMessage(err);
      approve.disabled = false;
    }
  };
  const cancel = async () => {
    forgetLink();
    await declineLink(request.id);
    say("Cancelled. The new device hasn't been signed in.");
  };

  show(
    h("p", { className: "warning-note" },
      "A new device is asking to sign in to your account and open your journal. Only approve it if it's yours and "
      + "in front of you now. If someone sent you this code, cancel: they're trying to get into your journal."),
    h("form", { id: "link-ask-form", onsubmit: submit },
      h("label", { htmlFor: "link-number-typed", id: "link-ask" }, "Which number does the new device show?"),
      typed,
      approve),
    status,
    h("button", { type: "button", className: "link", id: "link-cancel", onclick: cancel }, "This isn't my device: cancel"),
  );
}
