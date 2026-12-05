// The poser's pickers, in place of plain menus: Body presets and Arms
// presets, and the Rope tab's Upper and Lower harnesses (the built-in
// ones, then a divider, "My positions" or "My harnesses", and my saved
// ones; each row with a picture of it on the figure; a search box, then a
// chip showing only mine and Save new preset; on each of mine Save over
// (positions), Rename and Delete), and Turn body (where the whole body
// faces). Tapping a row anywhere but its
// icons chooses it and closes the picker; ✕ closes it with nothing changed.
// The row the figure is in already is tinted. Each opens over the poser,
// as its other questions do (dialog.js), on its heading, so a phone's
// keyboard doesn't open for the search box until it's tapped.

import { h, privateField, showMessage, opensOnTap } from "./dom.js";
import { choose } from "./dialog.js";
import { errorMessage } from "./api.js";
import { dialogHeader, iconButton } from "./dialog-icons.js";
import { presetList } from "./preset-list.js";
import { FORWARD_FIRST } from "./hip-order.js";
import { RAISE_FIRST } from "./shoulder.js";
import { savedPresets, savePreset, renamePreset, overwritePreset, deletePreset, presetLabel } from "./pose-presets.js";
import { askPresetName } from "./pose-presets-ui.js";
import { MAX_PRESETS, inPreset, bodyPresetFrom, armsPresetFrom } from "./figure-rig.js";
import { builtInFor, positionLine } from "./harness.js";

/** @typedef {import("./figure-rig.js").Posture} Posture */
/** @typedef {import("./pose-presets.js").SavedPreset} SavedPreset */
/** @typedef {import("./harness.js").Harness} Harness */

/**
 * Pictures for a picker's rows, the figure from the front and from behind,
 * drawn one at a time (the poser has one picture view) and only while the
 * picker's open; their URLs go with it.
 * @param {(data: Record<string, any>) => Promise<Blob[]>} draw
 * @param {Promise<void>} closed
 */
function thumbnails(draw, closed) {
  /** @type {string[]} */
  const urls = [];
  let done = false;
  let queue = Promise.resolve();
  closed.then(() => {
    done = true;
    for (const url of urls) URL.revokeObjectURL(url);
  });
  /** @param {Record<string, any>} data @returns {HTMLElement} */
  return (data) => {
    const imgs = [0, 1].map(() => /** @type {HTMLImageElement} */ (h("img", { className: "preset-thumb", alt: "" })));
    const box = h("span", { className: "preset-thumb-box", "aria-hidden": "true" }, imgs);
    queue = queue.then(async () => {
      if (done) return;
      try {
        const blobs = await draw(data);
        if (done) return;
        blobs.forEach((blob, i) => {
          const url = URL.createObjectURL(blob);
          urls.push(url);
          if (imgs[i]) imgs[i].src = url;
        });
      } catch {
        // No picture: the row still has its name.
      }
    });
    return box;
  };
}

/**
 * The row under a picker's search box: "My positions" (or "My harnesses"),
 * showing only mine, and Save new preset.
 * @param {string} id @param {string} mineWords @param {() => void} onChange @param {() => void} onSave
 */
function chipRow(id, mineWords, onChange, onSave) {
  const mineChip = h("button", {
    type: "button", className: "tool chip-tool preset-mine-chip", id: `${id}-mine`, "aria-pressed": "false",
    onclick: () => {
      mineChip.setAttribute("aria-pressed", String(mineChip.getAttribute("aria-pressed") !== "true"));
      onChange();
    },
  }, mineWords);
  const saveButton = /** @type {HTMLButtonElement} */ (h("button", { type: "button", className: "tool chip-tool preset-save", id: `${id}-save`, onclick: onSave }, "Save new preset"));
  return { element: h("div", { className: "preset-chips" }, mineChip, saveButton), mineOnly: () => mineChip.getAttribute("aria-pressed") === "true", saveButton };
}

/**
 * A picker's dialog: its heading row (the heading, anything beside it, ✕),
 * then what's put in it. A searchable one keeps one height at the top of
 * the screen (app.css).
 * @param {{ id: string, title: string, beside?: HTMLElement[], body: HTMLElement[], searchable?: boolean }} options
 * @returns {{ dialog: HTMLDialogElement, heading: HTMLHeadingElement, closed: Promise<void> }}
 */
function pickerDialog({ id, title, beside = [], body, searchable = false }) {
  const heading = h("h2", { id: `${id}-title` }, title);
  /** @type {() => void} */
  let resolve = () => {};
  const closed = new Promise((r) => { resolve = () => r(undefined); });
  const dialog = h("dialog", { className: searchable ? "preset-picker searchable" : "preset-picker", id, "aria-labelledby": `${id}-title`, onclose: () => { dialog.remove(); resolve(); } },
    dialogHeader(heading, [...beside, iconButton("close", { label: "Close", id: `${id}-close`, onclick: () => dialog.close() })]),
    ...body);
  document.body.append(dialog);
  dialog.showModal();
  heading.focus();
  return { dialog, heading, closed };
}

/**
 * One row of a picker: its picture, its name as the button keyboards use
 * (with a line under it, a harness's position), tapping it anywhere
 * choosing it.
 * @param {{ id: string, name: string, current: boolean, choose: () => void, icons?: HTMLElement[],
 *   thumb?: HTMLElement | null, sub?: string | null }} row
 * @returns {HTMLElement}
 */
function pickerRow({ id, name, current, choose: pick, icons = [], thumb = null, sub = null }) {
  return opensOnTap(h("div", { className: current ? "preset-row current" : "preset-row", id },
    thumb,
    h("button", { type: "button", className: "preset-name", "aria-current": current ? "true" : "false", onclick: pick },
      sub ? [h("span", { className: "preset-name-text" }, name), h("span", { className: "preset-sub" }, sub)] : name),
    icons.length ? h("span", { className: "preset-icons" }, icons) : null), pick);
}

/** The divider between the built-in ones and mine. @param {string} words */
const divider = (words) => h("div", { className: "preset-divider", role: "separator" }, h("span", {}, words));

const KIND_WORDS = /** @type {const} */ ({
  body: { title: "Body Presets", saved: "this body" },
  arms: { title: "Arms Presets", saved: "these arms" },
});

/**
 * Body or Arms presets.
 * @param {{
 *   kind: "body" | "arms",
 *   builtIn: readonly { name: string }[],
 *   posture: (kind: "body" | "arms") => Posture,
 *   apply: (preset: Record<string, any>) => void,
 *   picture?: (preset: Record<string, any>) => Promise<Blob[]>,
 * }} options posture: the figure now, for presets of a kind (for body ones, as it would be on the
 *   default body, as body presets are); apply: puts a preset on it; picture: the figure in one
 * @returns {Promise<void>} once closed
 */
export function pickPreset({ kind, builtIn, posture, apply, picture }) {
  const id = `pose-${kind}-presets`;
  const words = KIND_WORDS[kind];
  const other = kind === "body" ? "arms" : "body";
  /** The figure's angles now, as a preset of a kind (without a name). */
  const now = (/** @type {"body" | "arms"} */ k = kind) => {
    const { name: _name, ...data } = k === "body" ? bodyPresetFrom(posture(k), "") : armsPresetFrom(posture(k), "");
    // A body preset says its hips turn Forward first, and an arms preset its shoulders Raise first;
    // older ones, without, are turned when read (pose-presets.js).
    return { ...data, v: k === "body" ? FORWARD_FIRST : RAISE_FIRST };
  };
  const matches = (/** @type {Record<string, any>} */ data) => inPreset(kind, posture(kind), /** @type {any} */ (data), { liftWithin: 1 });

  /** @type {SavedPreset[]} */
  let mine = [];
  const search = privateField(h("input", {
    type: "search", id: `${id}-search`, placeholder: "Search", "aria-label": "Search presets", oninput: () => draw(),
  }));
  const list = h("div", { className: "preset-list", id: `${id}-list` });
  const message = h("p", { className: "message", id: `${id}-message`, "aria-live": "polite" });
  const chips = chipRow(id, "My positions", () => draw(), () => saveNew());
  const { saveButton } = chips;
  const { dialog, closed } = pickerDialog({ id, title: words.title, body: [search, chips.element, list, message], searchable: true });
  /** Each preset's picture, made once. @type {Map<object, HTMLElement>} */
  const pictures = new Map();
  const thumb = picture ? thumbnails(picture, closed) : null;
  const pictureOf = (/** @type {Record<string, any>} */ data) => {
    if (!thumb) return null;
    if (!pictures.has(data)) pictures.set(data, thumb(data));
    return /** @type {HTMLElement} */ (pictures.get(data));
  };

  /** Chooses one: the figure moves into it and the picker closes. */
  const pick = (/** @type {Record<string, any>} */ data) => {
    apply(data);
    dialog.close();
  };

  function draw() {
    const all = mine.filter((p) => p.kind === kind);
    // Nothing to save when the figure's in one already.
    saveButton.disabled = [...builtIn, ...all.map((p) => p.data)].some((p) => matches(p));
    saveButton.title = saveButton.disabled ? "The figure is in one of these already" : `Save ${words.saved} as a preset`;
    const shown = presetList({
      builtIn: builtIn.map((p, i) => ({ p, i })), builtInName: ({ p }) => p.name, mine: all, mineName: presetLabel,
    }, search.value);
    /** @type {HTMLElement[]} */
    const rows = chips.mineOnly() ? [] : shown.builtIn.map(({ p, i }) => pickerRow({
      id: `${id}-b${i}`, name: p.name, current: matches(p), choose: () => pick(p), thumb: pictureOf(p),
    }));
    if (shown.mine.length) {
      if (rows.length) rows.push(divider("My positions"));
      for (const preset of shown.mine) rows.push(mineRow(preset));
    } else if (chips.mineOnly() && !search.value.trim()) {
      rows.push(h("p", { className: "hint" }, "You haven't saved any yet. Save new preset keeps the figure's as one."));
    }
    if (rows.length === 0) rows.push(h("p", { className: "hint" }, "No presets have that in their name."));
    list.replaceChildren(...rows);
  }

  /** @param {SavedPreset} preset */
  function mineRow(preset) {
    const label = presetLabel(preset);
    return pickerRow({
      id: `${id}-s-${preset.id}`, name: label, current: matches(preset.data), choose: () => pick(preset.data), thumb: pictureOf(preset.data),
      icons: [
        iconButton("save", { label: `Save ${words.saved} over ${label}`, onclick: () => saveOver(preset) }),
        iconButton("rename", { label: `Rename ${label}`, onclick: () => rename(preset) }),
        iconButton("delete", { label: `Delete ${label}`, onclick: () => remove(preset) }),
      ],
    });
  }

  async function saveNew() {
    if (mine.length >= MAX_PRESETS) {
      showMessage(message, `You can keep up to ${MAX_PRESETS} presets. Delete one to save another.`, true);
      return;
    }
    const data = now(), otherData = now(other);
    let both = false;
    const done = await askPresetName({
      title: kind === "body" ? "Save this body as a preset" : "Save these arms as a preset", action: "Save preset",
      also: `Save ${other} as a preset too?`,
      save: async (name, also) => {
        // Both or neither: refused before either is saved when there's room for one.
        if (also && mine.length + 2 > MAX_PRESETS) {
          throw new Error(`there's room for one more preset (you can keep up to ${MAX_PRESETS}). Untick "Save ${other}" or delete one.`);
        }
        await savePreset(kind, name, data);
        if (also) await savePreset(other, name, otherData);
        both = also;
      },
    });
    if (done) {
      showMessage(message, both ? `Saved, with the ${other} as a preset too, for any pose.` : "Saved, for any pose.");
      draw();
    }
  }

  /** @param {SavedPreset} preset */
  async function saveOver(preset) {
    const choice = await choose({
      title: `Save over "${presetLabel(preset)}"?`,
      message: `It will hold ${words.saved} as they are now. Poses already made from it stay as they are.`,
      choices: [{ label: "Save over it", value: "save" }],
    });
    if (choice !== "save") return;
    try {
      await overwritePreset(preset.id, now());
      showMessage(message, "Saved.");
      draw();
    } catch (err) {
      showMessage(message, `Couldn't save it: ${errorMessage(err)}`, true);
    }
  }

  /** @param {SavedPreset} preset */
  async function rename(preset) {
    const done = await askPresetName({
      title: "Rename preset", value: preset.name ?? "", action: "Rename", save: (name) => renamePreset(preset.id, name),
    });
    if (done) draw();
  }

  /** @param {SavedPreset} preset */
  async function remove(preset) {
    const choice = await choose({
      title: `Delete "${presetLabel(preset)}"?`,
      message: "Poses already made from it stay as they are.",
      choices: [{ label: "Delete preset", value: "delete", style: "solid-danger" }],
    });
    if (choice !== "delete") return;
    try {
      await deletePreset(preset.id);
      showMessage(message, "");
      draw();
    } catch (err) {
      showMessage(message, `Couldn't delete it: ${errorMessage(err)}`, true);
    }
  }

  draw();
  savedPresets().then((list) => {
    mine = list;
    draw();
  }, () => showMessage(message, "Couldn't load your saved presets. The built-in ones are here.", true));
  return closed;
}

/** The harness pickers' words. */
const GROUP_WORDS = /** @type {const} */ ({ upper: "Upper Body Harnesses", lower: "Lower Body Harnesses" });

/**
 * Upper or Lower harnesses: the built-in ones, then mine listed there.
 * Choosing one puts it on (apply); Save new preset asks which of the
 * pose's ropes to keep as one (saveNew, resolving true once one's saved).
 * @param {{
 *   group: "upper" | "lower",
 *   apply: (harness: Harness, source: string, name: string) => void,
 *   saveNew: (group: "upper" | "lower") => Promise<boolean>,
 *   picture?: (harness: Harness) => Promise<Blob[]>,
 * }} options
 * @returns {Promise<void>} once closed
 */
export function pickHarness({ group, apply, saveNew, picture }) {
  const id = `pose-${group}-harnesses`;
  /** @type {SavedPreset[]} */
  let mine = [];
  const search = privateField(h("input", {
    type: "search", id: `${id}-search`, placeholder: "Search", "aria-label": "Search harnesses", oninput: () => draw(),
  }));
  const list = h("div", { className: "preset-list", id: `${id}-list` });
  const message = h("p", { className: "message", id: `${id}-message`, "aria-live": "polite" });
  const chips = chipRow(id, "My harnesses", () => draw(), async () => {
    if (mine.length >= MAX_PRESETS) {
      showMessage(message, `You can keep up to ${MAX_PRESETS} presets. Delete one to save another.`, true);
      return;
    }
    if (await saveNew(group)) {
      mine = await savedPresets();
      showMessage(message, "Saved, for any pose.");
      draw();
    }
  });
  const { dialog, closed } = pickerDialog({ id, title: GROUP_WORDS[group], body: [search, chips.element, list, message], searchable: true });
  /** @type {Map<object, HTMLElement>} */
  const pictures = new Map();
  const thumb = picture ? thumbnails(/** @type {any} */ (picture), closed) : null;
  const pictureOf = (/** @type {Harness} */ data) => {
    if (!thumb) return null;
    if (!pictures.has(data)) pictures.set(data, thumb(data));
    return /** @type {HTMLElement} */ (pictures.get(data));
  };
  const mineHere = () => mine.filter((p) => p.kind === "harness" && p.data?.group === group);
  const positionsOf = () => mine.map((p) => ({ name: p.name, kind: p.kind, data: p.data }));

  /** @param {Harness} harness @param {string} source @param {string} name */
  const pick = (harness, source, name) => {
    apply(harness, source, name);
    dialog.close();
  };

  function draw() {
    const builtIn = builtInFor(group).map((p, i) => ({ p, i }));
    const shown = presetList({ builtIn, builtInName: ({ p }) => p.name, mine: mineHere(), mineName: presetLabel }, search.value);
    /** @type {HTMLElement[]} */
    const rows = chips.mineOnly() ? [] : shown.builtIn.map(({ p, i }) => pickerRow({
      id: `${id}-b${i}`, name: p.name, current: false, choose: () => pick(p, /** @type {string} */ (p.key), p.name),
      thumb: pictureOf(p), sub: positionLine(p),
    }));
    if (shown.mine.length) {
      if (rows.length) rows.push(divider("My harnesses"));
      for (const preset of shown.mine) rows.push(mineRow(preset));
    } else if (chips.mineOnly() && !search.value.trim()) {
      rows.push(h("p", { className: "hint" }, "You haven't saved any yet. Save new preset keeps ropes you've laid as one."));
    }
    if (rows.length === 0) rows.push(h("p", { className: "hint" }, builtIn.length || search.value.trim()
      ? "No harnesses have that in their name." : "No built-in ones here yet. Save new preset keeps ropes you've laid as one."));
    list.replaceChildren(...rows);
  }

  /** @param {SavedPreset} preset */
  function mineRow(preset) {
    const label = presetLabel(preset);
    const harness = /** @type {Harness} */ (preset.data);
    return pickerRow({
      id: `${id}-s-${preset.id}`, name: label, current: false, choose: () => pick(harness, preset.id, label),
      thumb: pictureOf(harness), sub: positionLine(harness, positionsOf()),
      icons: [
        iconButton("rename", { label: `Rename ${label}`, onclick: async () => {
          const done = await askPresetName({ title: "Rename harness", value: preset.name ?? "", action: "Rename", save: (name) => renamePreset(preset.id, name) });
          if (done) draw();
        } }),
        iconButton("delete", { label: `Delete ${label}`, onclick: async () => {
          const choice = await choose({
            title: `Delete "${label}"?`, message: "Poses it's already on keep its ropes.",
            choices: [{ label: "Delete harness", value: "delete", style: "solid-danger" }],
          });
          if (choice !== "delete") return;
          try {
            await deletePreset(preset.id);
            mine = mine.filter((p) => p.id !== preset.id);
            showMessage(message, "");
            draw();
          } catch (err) {
            showMessage(message, `Couldn't delete it: ${errorMessage(err)}`, true);
          }
        } }),
      ],
    });
  }

  draw();
  savedPresets().then((got) => {
    mine = got;
    draw();
  }, () => showMessage(message, "Couldn't load your saved harnesses. The built-in ones are here.", true));
  return closed;
}

/**
 * Turn body: where the whole body faces.
 * @param {{
 *   orientations: readonly { name: string, body: readonly number[] }[],
 *   body: readonly number[],
 *   apply: (body: number[]) => void,
 * }} options body: the body's turn now
 * @returns {Promise<void>} once closed
 */
export function pickTurn({ orientations, body, apply }) {
  const id = "pose-turn";
  const list = h("div", { className: "preset-list", id: `${id}-list` });
  const { dialog, closed } = pickerDialog({ id, title: "Turn body", body: [list] });
  list.replaceChildren(...orientations.map((o, i) => pickerRow({
    id: `${id}-${i}`, name: o.name, current: o.body.every((n, k) => Math.abs(n - body[k]) < 0.05),
    choose: () => {
      apply([...o.body]);
      dialog.close();
    },
  })));
  return closed;
}
