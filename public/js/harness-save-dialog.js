// Saving some of a pose's ropes as a harness, from the Upper or Lower
// picker's Save new preset: its name, which picker lists it, and which
// ropes (each named as the poser names it, with its lock: whether its
// lengths stay as they are when the body moves, as it is on the figure
// unless tapped here; a picture of the figure with
// only those ticked beside the list, framed on the figure from the view as
// it was). Ropes tied to a hardpoint aren't listed: a harness goes on the
// body wherever it is. Under them, which joints' positions it keeps
// (harness-positions.js): quick buttons (Rope areas, the default, Arms,
// Body, All, None), the set in one line, and Customize to tick them one by
// one; and whether to keep the whole body's orientation too (ticked by
// Body and All). The picture shows the joints kept in yellow. It opens
// over the picker, as the poser's other questions do (dialog.js).

import { h, privateField, showMessage } from "./dom.js";
import { errorMessage } from "./api.js";
import { MAX_NAME } from "./pose-presets-ui.js";
import { ropeLabel, harnessFrom, harnessRopes } from "./harness.js";
import { CHOICE_WORDS, LIMB_PARTS, ORIENTED, POSITION_CHOICES, TRUNK_JOINTS, jointsFor, partWord, partsSummary } from "./harness-positions.js";
import { PART_LABELS } from "./figure-rig.js";
import { HARDPOINTS, setLocked } from "./pose-format.js";
import { TOOL_ICONS } from "./tool-icons.js";

/** @typedef {import("./pose-format.js").Pose} Pose */
/** @typedef {import("./harness.js").Harness} Harness */

/**
 * The hardpoint a rope's tied to, if any.
 * @param {import("./pose-format.js").Rope} rope
 * @returns {string | null}
 */
const hardpointOf = (rope) => /** @type {string | undefined} */ (rope.p.find((p) => HARDPOINTS.includes(/** @type {any} */ (p[0])))?.[0]) ?? null;

/**
 * @param {{
 *   pose: Pose,
 *   group: "upper" | "lower",
 *   harnessName: (source: string) => string,
 *   positions: { name: string | null, kind: string, data: any }[],
 *   picture: (pose: Pose, highlight: string[]) => Promise<Blob>,
 *   save: (name: string, harness: Harness) => Promise<void>,
 * }} options harnessName: an applied harness's name, for its ropes; positions: my saved presets
 *   (not used yet); picture: the figure with only the ropes ticked, the joints kept shown in yellow
 * @returns {Promise<boolean>} whether one was saved
 */
export function askHarness({ pose, group, harnessName, positions: _positions, picture, save }) {
  return new Promise((resolve) => {
    let saved = false;
    const input = privateField(h("input", { type: "text", id: "pose-harness-name", maxLength: MAX_NAME, required: true }));
    const message = h("p", { className: "message", id: "pose-harness-message", "aria-live": "polite" });
    const saveButton = /** @type {HTMLButtonElement} */ (h("button", { type: "submit", className: "primary", id: "pose-harness-save" }, "Save harness"));
    const groupBox = (/** @type {"upper" | "lower"} */ g, /** @type {string} */ words) => h("label", { className: "inline" },
      privateField(h("input", { type: "radio", name: "pose-harness-group", id: `pose-harness-${g}`, value: g, checked: g === group })), " ", words);
    /** The quick button the joints kept are, or null once ticked by hand. */
    /** @type {import("./harness-positions.js").PositionChoice | null} */
    let choice = "rope";
    /** @type {Set<string>} */
    let joints = new Set();
    const orientation = /** @type {HTMLInputElement} */ (h("input", { type: "checkbox", id: "pose-harness-orientation", onchange: () => redraw() }));
    const quick = POSITION_CHOICES.map((c) => h("button", { type: "button", id: `pose-harness-quick-${c}`, "aria-pressed": String(c === choice),
      onclick: () => {
        choice = c;
        // Body and All keep the orientation too, unless unticked.
        orientation.checked = ORIENTED.includes(c);
        redraw();
      } }, CHOICE_WORDS[c]));
    /** @type {Map<string, HTMLInputElement>} */
    const jointBoxes = new Map();
    const jointBox = (/** @type {string} */ name, /** @type {string} */ words) => {
      const box = /** @type {HTMLInputElement} */ (h("input", { type: "checkbox", id: `pose-harness-joint-${name}`, onchange: () => {
        if (box.checked) joints.add(name); else joints.delete(name);
        choice = null;
        redraw();
      } }));
      jointBoxes.set(name, box);
      return h("label", { className: "pose-harness-rope", htmlFor: box.id }, box, words);
    };
    const summary = h("span", { id: "pose-harness-parts" });
    const customize = h("button", { type: "button", className: "pose-harness-toggle", id: "pose-harness-customize", "aria-expanded": "false", onclick: () => open(true) }, "Customize ▾");
    const summaryRow = h("div", { className: "pose-harness-summary" }, summary, customize);
    const checklist = h("div", { className: "pose-harness-checklist", id: "pose-harness-checklist", hidden: true },
      h("div", { className: "pose-harness-done" },
        h("button", { type: "button", className: "pose-harness-toggle", id: "pose-harness-done", onclick: () => open(false) }, "Done ▴")),
      h("div", { className: "pose-harness-joints" }, TRUNK_JOINTS.map((n) => jointBox(n, /** @type {Record<string, string>} */ (PART_LABELS)[n] ?? n))),
      h("div", { className: "pose-harness-joints" },
        h("p", { className: "pose-harness-side" }, "Left"), h("p", { className: "pose-harness-side" }, "Right"),
        LIMB_PARTS.flatMap((p) => {
          const words = partWord(p).charAt(0).toUpperCase() + partWord(p).slice(1);
          return [jointBox(`l_${p}`, words), jointBox(`r_${p}`, words)];
        })));
    /** Customize shows the checklist in place of the line; Done puts the line back. @param {boolean} on */
    function open(on) {
      checklist.hidden = !on;
      summaryRow.hidden = on;
      customize.setAttribute("aria-expanded", String(on));
      (on ? /** @type {HTMLElement} */ (checklist.querySelector("button")) : customize).focus();
    }
    /** @type {HTMLInputElement[]} */
    const boxes = [];
    /** Each listed rope's lock, as it'll be saved: as on the figure until tapped. @type {Map<number, boolean>} */
    const locks = new Map();
    /** A rope's lock button. @param {number} i */
    const lockButton = (i) => {
      const button = h("button", { type: "button", className: "tool icon-tool pose-harness-lock", id: `pose-harness-lock-${i}` });
      const show = () => {
        const on = /** @type {boolean} */ (locks.get(i));
        button.setAttribute("aria-pressed", String(on));
        button.setAttribute("aria-label", on ? "Lengths locked: unlock" : "Lock its lengths");
        button.title = on ? "Saved with its lengths locked: tap to let them change" : "Saved with its lengths free: tap to lock them";
        button.replaceChildren(TOOL_ICONS[on ? "locked" : "unlocked"]());
      };
      button.addEventListener("click", (event) => {
        event.preventDefault();
        locks.set(i, !locks.get(i));
        show();
      });
      show();
      return button;
    };
    // Ropes tied to a hardpoint (uplines) aren't listed: they can't be in a harness.
    const rows = pose.ropes.flatMap((rope, i) => {
      if (hardpointOf(rope)) return [];
      const box = /** @type {HTMLInputElement} */ (h("input", { type: "checkbox", id: `pose-harness-rope-${i}`, value: String(i), checked: true }));
      box.addEventListener("change", () => redraw());
      boxes.push(box);
      locks.set(i, !!rope.f);
      return [h("label", { className: "pose-harness-rope", htmlFor: box.id },
        box, lockButton(i), h("span", { className: `pose-chosen-dot ink-${rope.c}`, "aria-hidden": "true" }),
        h("span", { className: "pose-harness-rope-name" }, ropeLabel(pose, i, harnessName)))];
    });
    const img = /** @type {HTMLImageElement} */ (h("img", { className: "pose-harness-preview", id: "pose-harness-preview", alt: "The figure with the ropes ticked" }));
    /** @type {string | null} */
    let url = null;
    let drawing = Promise.resolve();
    const chosen = () => boxes.filter((b) => b.checked).map((b) => Number(b.value));

    function redraw() {
      const kept = harnessRopes(pose, chosen());
      saveButton.disabled = kept.length === 0;
      // A quick button's set follows the ropes ticked (Rope areas); one ticked by hand stays.
      if (choice) joints = new Set(jointsFor(choice, kept.map((i) => pose.ropes[i])));
      for (const b of quick) b.setAttribute("aria-pressed", String(b.id === `pose-harness-quick-${choice}`));
      for (const [name, box] of jointBoxes) box.checked = joints.has(name);
      summary.textContent = partsSummary(joints);
      const highlight = [...joints];
      const shown = { ...pose, ropes: kept.map((i) => pose.ropes[i]).map((r) => ({
        ...r, p: r.p.map((p) => (p[0] === "rope" ? /** @type {typeof p} */ (["rope", kept.indexOf(/** @type {number} */ (p[1])), p[2], p[3]]) : p)),
      })) };
      drawing = drawing.then(async () => {
        try {
          const next = URL.createObjectURL(await picture(shown, highlight));
          if (url) URL.revokeObjectURL(url);
          url = next;
          img.src = next;
        } catch {
          // No picture: the list still says which.
        }
      });
    }

    const form = h("form", { method: "dialog" },
      h("label", { htmlFor: "pose-harness-name" }, "Name"), input,
      h("div", { className: "pose-harness-groups", role: "radiogroup", "aria-labelledby": "pose-harness-group-label" },
        h("span", { id: "pose-harness-group-label" }, "List it under"), groupBox("upper", "Upper"), groupBox("lower", "Lower")),
      h("div", { className: "pose-harness-pick" },
        h("div", { className: "pose-harness-col" },
          h("p", { className: "pose-harness-heading" }, "Selected Ropes (see figure)"),
          h("div", { className: "pose-harness-ropes", id: "pose-harness-ropes" },
            rows.length ? rows : h("p", { className: "hint" }, "There are no ropes on the body yet."))),
        img),
      h("p", { className: "pose-harness-heading", id: "pose-harness-pos-label" }, "Body Position (see figure)"),
      h("div", { className: "pose-harness-quick", role: "group", "aria-labelledby": "pose-harness-pos-label" }, quick),
      summaryRow, checklist,
      h("label", { className: "pose-harness-choice", htmlFor: orientation.id }, orientation,
        h("span", {}, "Keep whole body orientation", h("span", { className: "hint pose-harness-sub" }, "(height, tip, turn, roll, etc)"))),
      message,
      h("div", { className: "dialog-buttons" }, saveButton,
        h("button", { type: "button", id: "pose-harness-cancel", onclick: () => dialog.close() }, "Cancel")));
    const dialog = h("dialog", { className: "pose-harness-dialog", "aria-labelledby": "pose-harness-title", onclose: () => {
      dialog.remove();
      drawing.then(() => { if (url) URL.revokeObjectURL(url); });
      resolve(saved);
    } }, h("h2", { id: "pose-harness-title" }, "Save ropes as a harness"), form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name) {
        showMessage(message, "Give it a name.", true);
        return;
      }
      if (!harnessRopes(pose, chosen()).length) {
        showMessage(message, "Tick a rope to keep.", true);
        return;
      }
      const picked = /** @type {"upper" | "lower"} */ (/** @type {HTMLInputElement | null} */ (form.querySelector("input[name=pose-harness-group]:checked"))?.value ?? group);
      // The ropes' locks as set here.
      const locked = [...locks].reduce((p, [i, on]) => setLocked(p, i, on), pose);
      const { name: _name, ...made } = harnessFrom(locked, chosen(), { name, group: picked, joints: [...joints], orientation: orientation.checked });
      saveButton.disabled = true;
      showMessage(message, "Saving…");
      try {
        await save(name, /** @type {Harness} */ (made));
        saved = true;
        dialog.close();
      } catch (err) {
        showMessage(message, `Couldn't save: ${errorMessage(err)}`, true);
        saveButton.disabled = false;
      }
    });
    document.body.append(dialog);
    dialog.showModal();
    input.focus();
    redraw();
  });
}
