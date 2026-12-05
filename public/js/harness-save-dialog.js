// Saving some of a pose's ropes as a harness, from the Upper or Lower
// picker's Save new preset: its name, which picker lists it, and which
// ropes (each named as the poser names it, a picture of the figure with
// only those ticked beside the list). Ropes tied to a hardpoint can't be
// ticked: a harness goes on the body wherever it is. Under them, which body
// position it keeps (harness-positions.js: the parts with rope, the arms,
// the body or all, each named for a preset it matches), and whether the
// whole body's orientation (its tip and height) too; the picture, from the
// view as it was, shows those parts in yellow. It opens over the picker, as
// the poser's other questions do (dialog.js).

import { h, privateField, showMessage } from "./dom.js";
import { errorMessage } from "./api.js";
import { MAX_NAME } from "./pose-presets-ui.js";
import { ropeLabel, harnessFrom, harnessRopes } from "./harness.js";
import { POSITION_CHOICES, ORIENTED, choiceLabel, jointsFor } from "./harness-positions.js";
import { HARDPOINTS } from "./pose-format.js";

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
 * }} options harnessName: an applied harness's name, for its ropes; positions: my saved presets,
 *   to name the positions; picture: the figure with only the ropes ticked, from the view as it
 *   was, the joints kept shown in yellow
 * @returns {Promise<boolean>} whether one was saved
 */
export function askHarness({ pose, group, harnessName, positions, picture, save }) {
  return new Promise((resolve) => {
    let saved = false;
    const input = privateField(h("input", { type: "text", id: "pose-harness-name", maxLength: MAX_NAME, required: true }));
    const message = h("p", { className: "message", id: "pose-harness-message", "aria-live": "polite" });
    const saveButton = /** @type {HTMLButtonElement} */ (h("button", { type: "submit", className: "primary", id: "pose-harness-save" }, "Save harness"));
    const groupBox = (/** @type {"upper" | "lower"} */ g, /** @type {string} */ words) => h("label", { className: "inline" },
      privateField(h("input", { type: "radio", name: "pose-harness-group", id: `pose-harness-${g}`, value: g, checked: g === group })), " ", words);
    /** The body position kept: the parts with rope unless another's chosen. */
    /** @type {import("./harness-positions.js").PositionChoice} */
    let choice = "rope";
    const orientation = /** @type {HTMLInputElement} */ (h("input", { type: "checkbox", id: "pose-harness-orientation", onchange: () => redraw() }));
    /** @type {Map<string, HTMLElement>} */
    const choiceWords = new Map();
    const choices = POSITION_CHOICES.map((c) => {
      const words = h("span", {});
      choiceWords.set(c, words);
      return h("label", { className: "pose-harness-choice", htmlFor: `pose-harness-pos-${c}` },
        privateField(h("input", { type: "radio", name: "pose-harness-pos", id: `pose-harness-pos-${c}`, value: c, checked: c === choice,
          onchange: () => {
            choice = c;
            // Body only and Entire body keep the orientation too, unless unticked.
            orientation.checked = ORIENTED.includes(c);
            redraw();
          } })), words);
    });
    /** @type {HTMLInputElement[]} */
    const boxes = [];
    const rows = pose.ropes.map((rope, i) => {
      const tied = hardpointOf(rope);
      const box = /** @type {HTMLInputElement} */ (h("input", { type: "checkbox", id: `pose-harness-rope-${i}`, value: String(i), checked: !tied, disabled: !!tied }));
      box.addEventListener("change", () => redraw());
      boxes.push(box);
      return h("label", { className: tied ? "pose-harness-rope tied" : "pose-harness-rope", htmlFor: box.id },
        box, h("span", { className: `pose-chosen-dot ink-${rope.c}`, "aria-hidden": "true" }),
        h("span", { className: "pose-harness-rope-name" }, ropeLabel(pose, i, harnessName)),
        tied ? h("span", { className: "hint" }, `Tied to the ${tied}`) : null);
    });
    const img = /** @type {HTMLImageElement} */ (h("img", { className: "pose-harness-preview", id: "pose-harness-preview", alt: "The figure with the ropes ticked" }));
    /** @type {string | null} */
    let url = null;
    let drawing = Promise.resolve();
    const chosen = () => boxes.filter((b) => b.checked).map((b) => Number(b.value));

    function redraw() {
      const kept = harnessRopes(pose, chosen());
      saveButton.disabled = kept.length === 0;
      const tip = orientation.checked ? pose.body : null;
      for (const c of POSITION_CHOICES) /** @type {HTMLElement} */ (choiceWords.get(c)).textContent = choiceLabel(c, pose.joints, tip, positions);
      const highlight = jointsFor(choice, kept.map((i) => pose.ropes[i]));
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
      h("p", { className: "pose-row-label" }, "Selected Ropes (see figure)"),
      h("div", { className: "pose-harness-pick" },
        h("div", { className: "pose-harness-ropes", id: "pose-harness-ropes" }, rows.length ? rows : h("p", { className: "hint" }, "There are no ropes on the figure yet.")),
        img),
      h("p", { className: "pose-row-label", id: "pose-harness-pos-label" }, "Body Position (see figure)"),
      h("div", { className: "pose-harness-choices", role: "radiogroup", "aria-labelledby": "pose-harness-pos-label" }, choices),
      h("label", { className: "pose-harness-choice", htmlFor: orientation.id }, orientation, "Include whole body orientation (height, tip, etc)"),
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
      const { name: _name, ...made } = harnessFrom(pose, chosen(), { name, group: picked, positions: choice, orientation: orientation.checked });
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
