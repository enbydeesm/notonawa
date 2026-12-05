// Account view: my passkeys, where I'm signed in, my recovery code and
// recovery email, and signing out.

import { api, errorMessage } from "../api.js";
import { forgetPushDevice } from "../push.js";
import { dataGrid } from "../data-grid.js";
import { h, $, showMessage, privateField, infoButton } from "../dom.js";
import { choose } from "../dialog.js";
import { formatDate } from "../format.js";
import { withReauth } from "../auth-flows.js";
import { addPasskey, replaceRecoveryCode, turnOnEscrow, turnOffEscrow } from "../key-flows.js";
import { escrowKeyFor } from "../crypto/escrow.js";
import { lock } from "../vault.js";
import { wipeCaches } from "../cache/db.js";
import { forgetPasskeys } from "../webauthn.js";
import { showNav } from "../nav.js";
import { navigate } from "../navigate.js";
import { readRecoveryEmail, newRecoveryEmailHash } from "../recovery-email.js";

/**
 * @param {HTMLElement} root the view's element
 */
export function mount(root) {
  /** @param {string | null} iso a timestamp */
  const day = (iso) => (iso ? formatDate(iso.slice(0, 10)) : "never");

  /**
   * Runs an action, then reloads the page's lists; errors show under it.
   * @param {HTMLElement} message
   * @param {() => Promise<unknown>} action
   */
  async function attempt(message, action) {
    showMessage(message, "");
    try {
      await action();
      await load();
    } catch (err) {
      showMessage(message, errorMessage(err), true);
    }
  }

  /**
   * @param {Record<string, any>} passkey
   * @param {number} count how many I have
   */
  function renderPasskey(passkey, count) {
    const message = $("#passkey-message");
    const rename = () => attempt(message, async () => {
      const name = await askName(passkey.name);
      if (name !== null) await api(`/api/account/passkeys/${passkey.id}`, { method: "PATCH", body: { name } });
    });
    const remove = () => attempt(message, async () => {
      const ok = await choose({
        title: `Remove "${passkey.name}"?`,
        message: "You won't be able to sign in with it any more, and anywhere signed in with it will be signed out.",
        choices: [{ label: "Remove passkey", value: "remove", style: "solid-danger" }],
      });
      if (ok) await withReauth(() => api(`/api/account/passkeys/${passkey.id}`, { method: "DELETE" }));
    });
    /** @type {import("../data-grid.js").GridRow} */
    const row = {
      className: "passkey-row",
      cells: [
        h("div", {}, h("div", { className: "grid-title passkey-name" }, passkey.name),
          h("div", { className: "grid-meta passkey-unlocks" }, passkey.unlocks
            ? "Unlocks your journal"
            : "Signs in only: unlock with your recovery code (once, if it can unlock after that)")),
        day(passkey.created_at),
        day(passkey.last_used_at),
      ],
      actions: [
        { icon: "rename", label: `Rename "${passkey.name}"`, className: "passkey-rename", onclick: rename },
        count > 1 ? { icon: "delete", label: `Remove "${passkey.name}"`, className: "passkey-remove", onclick: remove } : null,
      ],
    };
    return row;
  }

  /**
   * @param {Record<string, any>} session
   * @returns {import("../data-grid.js").GridRow}
   */
  function renderSession(session) {
    const end = () => attempt($("#session-message"), () => api(`/api/account/sessions/${session.id}`, { method: "DELETE" }));
    return {
      className: "session-row",
      cells: [
        h("div", { className: "grid-title session-with" }, session.passkey_name ?? "Recovery code",
          session.current ? h("span", { className: "badge" }, "This device") : null),
        day(session.created_at),
        day(session.last_used_at),
      ],
      actions: [session.current ? null : { icon: "signout", label: "Sign this device out", className: "session-end", onclick: end }],
    };
  }

  /**
   * A small dialog asking for a passkey's name. null if cancelled.
   * @param {string} current
   * @returns {Promise<string | null>}
   */
  function askName(current) {
    return new Promise((resolve) => {
      /** @type {string | null} */
      let result = null;
      const input = privateField(h("input", { id: "rename-input", value: current, maxLength: 60, "aria-label": "Passkey name" }));
      const form = h("form", { onsubmit: (/** @type {Event} */ e) => { e.preventDefault(); result = input.value; dialog.close(); } },
        input,
        h("div", { className: "dialog-buttons" },
          h("button", { type: "submit", className: "primary" }, "Save"),
          h("button", { type: "button", onclick: () => dialog.close() }, "Cancel")));
      const dialog = h("dialog", { onclose: () => { dialog.remove(); resolve(result); } }, h("h2", {}, "Rename passkey"), form);
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  async function load() {
    const account = await api("/api/account");
    $("#passkeys").replaceChildren(dataGrid({
      className: "passkeys-grid", label: "Your passkeys", columns: ["Passkey", "Added", "Last used"],
      rows: account.passkeys.map((/** @type {any} */ p) => renderPasskey(p, account.passkeys.length)),
    }));
    $("#sessions").replaceChildren(dataGrid({
      className: "sessions-grid", label: "Where you're signed in", columns: ["Signed in with", "Since", "Last active"],
      rows: account.sessions.map(renderSession),
    }));
    /** @type {HTMLButtonElement} */ ($("#end-others")).hidden = account.sessions.length < 2;
    $("#recovery-status").textContent = account.has_recovery_code
      ? "You have a recovery code. Making a new one replaces it."
      : "You don't have a recovery code. Make one so you can get back in if you lose your passkeys.";
    showRecoveryEmail(account.has_recovery_email);
    await showEscrow(account);
  }

  /**
   * Shows the operator recovery card, on a site that has an escrow key: on
   * or off, an Update when the escrow is sealed to an older key, and each
   * recovery code that we gave the account.
   * @param {{ escrow: boolean, has_recovery_email: boolean, recoveries: { at: string, unlocked: boolean }[] }} account
   */
  async function showEscrow(account) {
    const key = escrowKeyFor(location.hostname);
    $("#escrow-card").hidden = !key;
    if (!key) return;
    const { escrow_key_id: keyId } = await api("/api/keys");
    const stale = account.escrow && keyId !== key.id;
    const status = !account.escrow
      ? "Off. Only you can open your journal. If you lose every passkey and your recovery code, it is lost."
      : "On. If you lose every passkey and your recovery code, we can restore your journal. This also means we can open it.";
    const extra = [
      stale ? "Our recovery key changed: update it to keep this working." : "",
      account.escrow && !account.has_recovery_email ? "Add a recovery email too: without one, we can't check it's you." : "",
    ].filter(Boolean).join(" ");
    $("#escrow-status").textContent = extra ? `${status} ${extra}` : status;
    const on = /** @type {HTMLButtonElement} */ ($("#escrow-on"));
    on.hidden = account.escrow && !stale;
    on.textContent = stale ? "Update" : "Turn on";
    /** @type {HTMLButtonElement} */ ($("#escrow-off")).hidden = !account.escrow;
    $("#recoveries").replaceChildren(account.recoveries.length === 0 ? "" : dataGrid({
      className: "recoveries-grid", label: "Recovery codes we gave you", columns: ["Date", "Journal"],
      rows: account.recoveries.map((r) => ({
        className: "recovery-row",
        cells: [h("div", { className: "grid-title" }, day(r.at)), r.unlocked ? "Restored" : "Sign-in only"],
        actions: [],
      })),
    }));
  }

  $("#escrow-on").addEventListener("click", () => attempt($("#escrow-message"), async () => {
    const ok = await choose({
      title: "Turn on operator recovery?",
      message: "If you lose every passkey and your recovery code, we can restore your journal. This means we can open it. "
        + "We do it only when you ask, and only after you prove your recovery email is yours.",
      choices: [{ label: "Turn on", value: "on" }],
    });
    // Asks for a passkey (or the recovery code) first, as proof.
    if (ok) await turnOnEscrow();
  }));

  $("#escrow-off").addEventListener("click", () => attempt($("#escrow-message"), async () => {
    const ok = await choose({
      title: "Turn off operator recovery?",
      message: "Only you can then open your journal. If you lose every passkey and your recovery code, it is lost for good. "
        + "Our daily backups keep the old copy for up to 30 days.",
      choices: [{ label: "Turn off", value: "off", style: "solid-danger" }],
    });
    if (ok) await turnOffEscrow();
  }));

  /**
   * Shows the recovery email card: the form when there's none, otherwise
   * Change and Remove (the address itself can't be shown: we never have it).
   * @param {boolean} isSet
   * @param {boolean} [changing] showing the form to replace one that's set
   */
  function showRecoveryEmail(isSet, changing = false) {
    $("#email-status").textContent = isSet
      ? "A recovery email is set. We can't see it. If you ever lose every passkey and your recovery code, contact us from that address."
      : "None set. Add one so we can check it's you if you ever lose every passkey and your recovery code.";
    $("#email-form").hidden = isSet && !changing;
    $("#email-cancel").hidden = !changing;
    $("#email-actions").hidden = !isSet || changing;
  }

  infoButton($("#email-info-button"));

  $("#email-form").addEventListener("submit", (e) => {
    e.preventDefault();
    /** @type {HTMLInputElement} */
    const field = $("#recovery-email");
    /** @type {HTMLInputElement} */
    const again = $("#recovery-email-again");
    const message = $("#email-message");
    attempt(message, async () => {
      const email = readRecoveryEmail(field.value);
      if (!email) throw new Error("That doesn't look like an email address.");
      if (readRecoveryEmail(again.value) !== email) throw new Error("The two addresses don't match.");
      showMessage(message, "Saving…");
      // Hashed once, before asking to confirm it's you, as it takes a moment.
      const body = await newRecoveryEmailHash(email);
      await withReauth(() => api("/api/account/recovery-email", { method: "PUT", body }));
      field.value = "";
      again.value = "";
      showMessage(message, "Saved.");
    });
  });

  $("#email-change").addEventListener("click", () => {
    showMessage($("#email-message"), "");
    showRecoveryEmail(true, true);
  });
  $("#email-cancel").addEventListener("click", () => {
    showMessage($("#email-message"), "");
    showRecoveryEmail(true);
  });

  $("#email-remove").addEventListener("click", () => attempt($("#email-message"), async () => {
    const ok = await choose({
      title: "Remove your recovery email?",
      message: "If you lose every passkey and your recovery code, we won't be able to check the account is yours.",
      choices: [{ label: "Remove", value: "remove", style: "solid-danger" }],
    });
    if (ok) await withReauth(() => api("/api/account/recovery-email", { method: "DELETE" }));
  }));

  $("#add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = /** @type {HTMLInputElement} */ ($("#add-name"));
    attempt($("#passkey-message"), async () => {
      // Asks for a passkey (or the recovery code) first, as proof: the key is
      // wrapped for the new passkey.
      await addPasskey(name.value);
      name.value = "";
    });
  });

  $("#end-others").addEventListener("click", () =>
    attempt($("#session-message"), () => api("/api/account/sessions/end-others", { method: "POST" })));

  $("#new-code").addEventListener("click", () => attempt($("#recovery-message"), async () => {
    const ok = await choose({
      title: "Make a new recovery code?",
      message: "Your current code will stop working.",
      choices: [{ label: "Make a new code", value: "new" }],
    });
    if (ok) await replaceRecoveryCode();
  }));

  $("#sign-out").addEventListener("click", async () => {
    try {
      // This device's notifications stop first, while still signed in.
      await forgetPushDevice();
      await api("/api/auth/logout", { method: "POST", body: {} });
      lock();
      await wipeCaches();
      navigate("/signin", { replace: true });
    } catch (err) {
      showMessage($("#sign-out-message"), errorMessage(err), true);
    }
  });

  $("#delete-account").addEventListener("click", async () => {
    const message = $("#delete-message");
    showMessage(message, "");
    if (!(await confirmDeleteAccount())) return;
    try {
      const { passkey_ids } = await withReauth(() => api("/api/account", { method: "DELETE" }));
      // Its notifications went with it on the server; this device's
      // subscription with its push service goes too.
      await forgetPushDevice({ serverToo: false });
      lock({ quiet: true });
      await wipeCaches();
      await forgetPasskeys(passkey_ids);
      showNav(false);
      root.replaceChildren(
        h("h1", {}, "Account deleted"),
        h("section", { className: "card" },
          h("p", {}, "Your account and everything in your journal have been deleted."),
          h("p", { className: "hint" }, "Your device may still list a passkey for nōtonawa. You can remove it in your " +
            "device's or password manager's settings."),
          h("a", { href: "/signin" }, "Back to the sign-in page")));
    } catch (err) {
      showMessage(message, "Couldn't delete your account: " + errorMessage(err), true);
    }
  });

  /**
   * Asks the user to type "delete" before the final button works, so it can't
   * be done with a slip of the finger.
   * @returns {Promise<boolean>}
   */
  function confirmDeleteAccount() {
    return new Promise((resolve) => {
      let confirmed = false;
      const input = privateField(h("input", { id: "delete-confirm", "aria-describedby": "delete-confirm-hint" }));
      const button = h("button", { type: "submit", className: "danger solid", disabled: true }, "Delete everything");
      input.addEventListener("input", () => { button.disabled = input.value.trim().toLowerCase() !== "delete"; });
      const form = h("form", { onsubmit: (/** @type {Event} */ e) => { e.preventDefault(); confirmed = true; dialog.close(); } },
        h("label", { for: "delete-confirm", id: "delete-confirm-hint" }, "Type delete to confirm"),
        input,
        h("div", { className: "dialog-buttons" },
          button,
          h("button", { type: "button", onclick: () => dialog.close() }, "Cancel")));
      const dialog = h("dialog", { onclose: () => { dialog.remove(); resolve(confirmed); } },
        h("h2", {}, "Delete your account?"),
        h("p", {}, "Your journal (every tie, plan, person, location and tag), your passkeys and your recovery code " +
          "will be deleted straight away."),
        h("p", { className: "warning-line" }, "THIS CAN'T BE UNDONE."),
        form);
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  load().catch((err) => showMessage($("#passkey-message"), "Couldn't load your account: " + errorMessage(err), true));
}
