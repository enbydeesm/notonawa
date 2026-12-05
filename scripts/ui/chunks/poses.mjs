// The walkthrough's poses chunk. Poses on ties: the poser (the body, arms and turn pickers, saving, saving over,
// renaming and deleting my own presets, posing a part with a slider, the head's sliders moving the whole
// figure, typing a slider's number and stepping it with ▲ ▼, dragging a leg, undo, downloading a picture, laying a
// rope with taps, the ring, bamboo (its length and hanger inset) and hashira, the pencil's marks, "Add to visuals",
// a see-saw rope, the chosen rope's panel, cinches (one through three points, and one on ropes round the body only), a rope added to an upline, slack, Cancel, sliding an upline along the bamboo, tapped on a pose made through the API, and the
// tabs and foot in a row each on a phone, the Scene tab), "Allow collisions" (fixing or leaving clashes), the nav's poser (and its "Add pose
// to…": on a tie there already, or a new one), saving with the tie,
// captions, duplicating, and export and import. Taps on the 3D view are real input (Chrome's own mouse events),
// so a 3D view that doesn't draw, or picks the wrong thing, shows up here.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { readZip } from "../../../public/js/zip.js";
import { check, freshAccount, go, run, send, sleep, workDir, FORMAT } from "../harness.mjs";
import { readPose, setHardpoint } from "../../../public/js/pose-format.js";
import { BODY_PRESETS, ARMS_PRESETS } from "../../../public/js/figure-rig.js";

/**
 * The PNG downloaded into an empty folder: whether its name is as given, and
 * its width and height (from its header), once it's there.
 * @param {string} folder
 * @param {RegExp} name
 */
async function pngDownloaded(folder, name) {
  for (let i = 0; i < 50; i++) {
    const [file] = existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith(".png")) : [];
    if (file) {
      const bytes = readFileSync(path.join(folder, file));
      return [name.test(file), bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    }
    await sleep(100);
  }
  return ["no download"];
}

export default async function () {
  await freshAccount();
  console.log("Poses");
  await go("/");

  // A tap on the 3D view, at a fraction of its width and height.
  const tap = async (fx, fy) => {
    const [left, top, width, height] = await run(`const r = $("#pose-view").getBoundingClientRect(); return [r.left, r.top, r.width, r.height];`);
    const at = { x: left + fx * width, y: top + fy * height };
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", buttons: 0, clickCount: 1 });
    await sleep(250);
  };
  // A drag across the view (turning it, or moving a limb it starts on).
  const drag = async (fx0, fx1, fy0, fy1 = fy0) => {
    const [left, top, width, height] = await run(`const r = $("#pose-view").getBoundingClientRect(); return [r.left, r.top, r.width, r.height];`);
    const at = (t) => ({ x: left + (fx0 + (fx1 - fx0) * t) * width, y: top + (fy0 + (fy1 - fy0) * t) * height });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at(0), button: "left", buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 8; i++) await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at(i / 8), button: "left", buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at(1), button: "left", buttons: 0, clickCount: 1 });
    await sleep(250);
  };
  // A slider moved as a finger would: input while dragging, change when let go.
  const slide = (id, value) => `{ const el = $("#${id}"); el.value = "${value}"; el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change")); await calm(200); }`;
  const tiePoses = `(async () => {
    const tie = (await store.findTies({}))
      .ties.find((t) => t.title === "Pose test");
    return store.listPoses({ tie_id: tie.id });
  })()`;
  const openTie = `[...document.querySelectorAll(".tie-title")].find((b) => b.textContent === "Pose test").click(); await calm(1500);`;
  const topDialog = `[...document.querySelectorAll("dialog[open]")].pop()`;

  check("the nav's poser button opens the poser on its own, its hidden heading taking focus (no button ringed): Add to visuals and Save pose there to use, Close, Allow collisions ticked", await run(`
    $("#nav-poser").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await calm(500);
    const focused = document.activeElement?.id;
    const frame = $(".pose-frame").getBoundingClientRect(), allow = $(".pose-allow"), box = allow.getBoundingClientRect();
    const result = [$("#pose-add-visual").disabled, $("#pose-save").disabled, $("#pose-cancel").textContent, $("#pose-allow-collisions").checked,
      allow.textContent, frame.right - box.right < 16 && frame.bottom - box.bottom < 16,
      getComputedStyle(allow).color === getComputedStyle($("#pose-view-hint")).color, leakyFields()];
    $("#pose-cancel").click(); await calm(300);
    return [focused, ...result, !!document.querySelector("dialog.pose-editor")];`),
  ["pose-heading", false, false, "Close", true, "Allow collisions", true, true, [], false]);

  await run(`$("#add-tie").click(); await calm(600); set("#tie-title", "Pose test"); set("#tie-tie_type", "suspension");`);
  check("the Visuals + offers the model poser", await run(`
    $("#tie-add-visual").click(); await calm(300);
    return $("#tie-add-pose").textContent;`), "Model poser");
  check("it opens the poser, filling the screen, with the 3D view drawn and Pose chosen", await run(`
    $("#tie-add-pose").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await calm(500);
    const editor = $("dialog.pose-editor[open]"), r = editor.getBoundingClientRect(), view = $("#pose-view").getBoundingClientRect();
    return [Math.round(r.width) === innerWidth, Math.round(r.height) === innerHeight, view.width > 200, view.height > 150,
      $("#pose-mode-pose").getAttribute("aria-pressed"), $("#pose-part").textContent, $("#pose-undo").disabled, leakyFields()];`),
  [true, true, true, true, "true", "Tap a body part to pose it", true, []]);

  check("the view's hint bottom left, the cube top right opening the views, and Positions (Body, Arms) apart from Facing (Turn)", await run(`
    const frame = $(".pose-frame").getBoundingClientRect(), views = $("#pose-view-choice").getBoundingClientRect();
    const hint = $("#pose-view-hint"), at = hint.getBoundingClientRect();
    const closed = $("#pose-view-list").hidden;
    $("#pose-view-choice").click(); await wait(100);
    const listed = [...document.querySelectorAll("#pose-view-list button")].map((b) => b.textContent);
    $("#pose-view-0").click(); await wait(100);
    return [hint.textContent, frame.bottom - at.bottom < 16 && at.left - frame.left < 16,
      Math.round(frame.right - views.right) < 12 && Math.round(views.top - frame.top) < 12,
      $("#pose-view-choice").getAttribute("aria-label"), !!$("#pose-view-choice svg"), closed, listed, $("#pose-view-list").hidden,
      ["#pose-body-preset", "#pose-arms-preset", "#pose-orientation"].map((id) => [$(id).tagName, $(id).textContent, !!$(id + " svg")]),
      [...document.querySelectorAll("#pose-panel-pose .pose-menus .pose-row-label")].map((l) => l.textContent), $("#pose-orientation").getAttribute("aria-label"),
      [...$("#pose-panel-pose .pose-menus").querySelectorAll("button")].map((b) => [b.id, Math.round(b.getBoundingClientRect().width)])];`),
  ["Drag head for height · tap for whole body", true, true, "View from", true, true, ["Front", "Left side", "Back", "Right side", "Above"], true,
    [["BUTTON", "Body▾", true], ["BUTTON", "Arms▾", true], ["BUTTON", "Turn▾", true]], ["Facing", "Positions"], "Turn body",
    [["pose-orientation", 112], ["pose-arms-preset", 112], ["pose-body-preset", 112]]]);
  check("Pose, Rope and Scene are the tabs; undo, redo and the pencil are icons on the view; Download and Add to visuals icons at the foot", await run(`
    return [[...$("#pose-mode-pose").parentElement.children].map((b) => b.id),
      [...$(".pose-view-tools").children].map((b) => b.id).filter(Boolean),
      ["#pose-undo", "#pose-redo", "#pose-mode-draw", "#pose-download", "#pose-add-visual"].map((id) => [$(id).getAttribute("aria-label"), !!$(id + " svg"), $(id).textContent]),
      [...$("#pose-save").parentElement.children].map((b) => b.id)];`),
  [["pose-mode-pose", "pose-mode-rope", "pose-mode-scene"], ["pose-undo", "pose-redo", "pose-mode-draw"],
    [["Undo", true, ""], ["Redo", true, ""], ["Draw over the view", true, ""], ["Download picture", true, ""], ["Add to visuals", true, ""]],
    ["pose-cancel", "pose-download", "pose-add-visual", "pose-save"]]);
  // A phone 390px wide: the tabs in one row, the foot in one row, and the panel below cut part-way through a row, fading out.
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  check("on a phone, the tabs fit one row and the foot another, and the panel fades where there's more to scroll", await run(`
    const middle = (id) => { const b = $(id).getBoundingClientRect(); return Math.round((b.top + b.bottom) / 2); };
    const tabs = ["#pose-mode-pose", "#pose-mode-rope", "#pose-mode-scene"].map(middle);
    const foot = ["#pose-cancel", "#pose-download", "#pose-add-visual", "#pose-save"].map(middle);
    const fits = $("#pose-save").getBoundingClientRect().right <= innerWidth;
    $("#pose-mode-scene").click(); await calm(200); $("#pose-bamboo").click(); await calm(500);
    const panels = $("#pose-panels"), box = panels.getBoundingClientRect();
    const cut = [...document.querySelectorAll("#pose-hardpoint-sliders .pose-slider")]
      .some((r) => { const b = r.getBoundingClientRect(); return b.top < box.bottom && b.bottom > box.bottom; });
    const result = [new Set(tabs).size, new Set(foot).size, fits, panels.classList.contains("more-below"), cut, getComputedStyle($("#pose-message")).display];
    $("#pose-undo").click(); await calm(200); $("#pose-mode-pose").click(); await calm(200);
    return result;`), [1, 1, true, true, true, "none"]);
  check("on a phone, the view's hint is bottom left, clear of Allow collisions, and says what fingers do in each tab", await run(`
    const hint = $("#pose-view-hint"), box = hint.getBoundingClientRect(), allow = $(".pose-allow").getBoundingClientRect();
    const frame = $(".pose-frame").getBoundingClientRect();
    const shown = [hint.textContent, box.right <= allow.left, frame.bottom - box.bottom < 16 && box.left - frame.left < 16];
    $("#pose-mode-rope").click(); await calm(200);
    const inRope = [hint.textContent, $(".pose-allow").checkVisibility()];
    $("#pose-mode-pose").click(); await calm(200);
    return [...shown, inRope, hint.textContent];`),
  ["Drag head for height · tap for whole body", true, true, ["Drag to turn · 2 fingers to pan · pinch to zoom", false],
    "Drag head for height · tap for whole body"]);
  await send("Emulation.clearDeviceMetricsOverride");
  await sleep(500);
  const pictures = path.join(workDir, "downloads-pose-picture");
  await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: pictures });
  await run(`$("#pose-download").click();`);
  check("download saves a picture of the pose to the device, as a PNG",
    await pngDownloaded(pictures, /^notonawa-pose-\d{4}-\d{2}-\d{2}\.png$/), [true, 900, 1200]);
  // The pickers: Body…, Arms… and Turn body… each open a dialog over the poser.
  const openPicker = (button, dialog) =>
    `$("${button}").click(); for (let i = 0; i < 50 && !document.querySelector("${dialog}[open]"); i++) await wait(100); await wait(200);`;
  // Each row's name, and whether it's tinted as the one the figure's in (the divider's words, and false).
  const pickerRows = (dialog) => `[...document.querySelectorAll("${dialog} .preset-list > *")]
    .map((el) => [el.querySelector(".preset-name")?.textContent ?? el.textContent, el.classList.contains("current")])`;
  // The built-in body presets, in their order (figure-rig.js).
  const BODY_NAMES = BODY_PRESETS.map((p) => p.name);
  check("Arms… opens Arms Presets: its heading and ✕, then the search, My positions and Save new preset under it, each row with its picture, on the heading (no keyboard), the one the figure's in tinted and Save greyed out; ✕ changes nothing", await run(`
    ${openPicker("#pose-arms-preset", "#pose-arms-presets")}
    const d = $("#pose-arms-presets");
    const header = [...d.querySelector(".dialog-header").querySelectorAll("h2, button")].map((el) => el.getAttribute("aria-label") ?? el.textContent);
    const tinted = getComputedStyle($("#pose-arms-presets-b0")).backgroundColor !== getComputedStyle($("#pose-arms-presets-b1")).backgroundColor;
    for (let i = 0; i < 40 && !$("#pose-arms-presets-b0 img.preset-thumb[src]"); i++) await wait(100);
    const chips = [...$("#pose-arms-presets .preset-chips").children].map((b) => b.textContent);
    const result = [header, document.activeElement?.id, $("#pose-arms-presets-search").placeholder, $("#pose-arms-presets-save").disabled,
      ${pickerRows("#pose-arms-presets")}, tinted, leakyFields(), chips, !!$("#pose-arms-presets-b0 img.preset-thumb[src]")];
    $("#pose-arms-presets-close").click(); await calm(200);
    return [...result, !!$("#pose-arms-presets"), $("#pose-undo").disabled];`),
  [["Arms Presets", "Close"], "pose-arms-presets-title", "Search", true,
    ARMS_PRESETS.map((p, i) => [p.name, i === 0]), true, [], ["My positions", "Save new preset"], true,
    false, true]);
  check("searching narrows the list, the picker staying where it is at the same height; tapping a row anywhere chooses it and closes it, as one change to undo", await run(`
    ${openPicker("#pose-arms-preset", "#pose-arms-presets")}
    const box = () => { const r = $("#pose-arms-presets").getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; };
    const opened = box();
    const search = $("#pose-arms-presets-search");
    search.value = "BOX"; search.dispatchEvent(new Event("input")); await wait(100);
    const found = ${pickerRows("#pose-arms-presets")};
    const searched = box();
    const steady = opened[0] === searched[0] && opened[1] === searched[1] && opened[0] < 40;
    $("#pose-arms-presets-b1").click(); await calm(300);
    const after = [!!$("#pose-arms-presets"), $("#pose-undo").disabled];
    $("#pose-undo").click(); await calm(200);
    const undone = $("#pose-redo").disabled;
    $("#pose-redo").click(); await calm(200);
    ${openPicker("#pose-arms-preset", "#pose-arms-presets")}
    const now = [$("#pose-arms-presets-b1").classList.contains("current"), $("#pose-arms-presets-save").disabled];
    $("#pose-arms-presets-close").click(); await calm(200);
    return [steady, found, after, undone, now];`), [true, [["Boxtie", false]], [false, false], false, [true, true]]);
  check("Turn body…: the same kind of picker, no search or Save, the way the body faces tinted", await run(`
    ${openPicker("#pose-orientation", "#pose-turn")}
    const result = [$("#pose-turn h2").textContent, !!$("#pose-turn input"), ${pickerRows("#pose-turn")}.filter(([, on]) => on).length];
    $("#pose-turn-close").click(); await calm(200);
    return [...result, !!$("#pose-turn")];`), ["Turn body", false, 1, false]);

  check("Body Presets' rows are all one height, as the harnesses' are, none squeezed over another, each with its two pictures", await run(`
    ${openPicker("#pose-body-preset", "#pose-body-presets")}
    for (let i = 0; i < 100 && document.querySelectorAll("#pose-body-presets img.preset-thumb[src]").length < 2 * BODY_COUNT; i++) await wait(100);
    const rows = [...document.querySelectorAll("#pose-body-presets .preset-row")].map((r) => r.getBoundingClientRect());
    const heights = new Set(rows.map((r) => Math.round(r.height)));
    const apart = rows.every((r, i) => !i || r.top >= rows[i - 1].bottom - 1);
    const pictures = document.querySelectorAll("#pose-body-presets img.preset-thumb[src]").length;
    $("#pose-body-presets-close").click(); await calm(300);
    return [heights.size, [...heights][0] >= 64, apart, pictures];`.replace("BODY_COUNT", String(BODY_NAMES.length))),
  [1, true, true, 2 * BODY_NAMES.length]);

  // Saved presets. The body as it starts is the Standing preset, so it's
  // changed first (the head tipped), for there to be something to save.
  const myPresets = `(async () => {
    const list = await store.listPosePresets();
    const hidden = !(await plainOnServer("Standing tall"));
    return list.map((p) => [p.kind, hidden, p.name.includes("tall")]);
  })()`;
  await tap(0.5, 0.2);
  check("the body can be saved as a preset, named, its name sealed; it's listed under My positions, tinted, and Save greys out", await run(`
    ${slide("pose-head-0", 10)}
    ${openPicker("#pose-body-preset", "#pose-body-presets")}
    const enabled = !$("#pose-body-presets-save").disabled;
    $("#pose-body-presets-save").click(); await calm(300);
    const asked = [$("#pose-preset-title").textContent, document.activeElement?.id, $("#pose-preset-also").closest("label").textContent,
      $("#pose-preset-also").checked, leakyFields()];
    set("#pose-preset-name", " Standing tall "); $("#pose-preset-save").click();
    for (let i = 0; i < 50 && document.querySelector("#pose-preset-name"); i++) await wait(100);
    await calm(200);
    return [enabled, asked, $("#pose-body-presets-message").textContent, ${pickerRows("#pose-body-presets")},
      $("#pose-body-presets-save").disabled, await ${myPresets}];`),
  [true, ["Save this body as a preset", "pose-preset-name", " Save arms as a preset too?", false, []], "Saved, for any pose.",
    [...BODY_NAMES.map((n) => [n, false]), ["My positions", false], ["Standing tall", true]], true, [["body", true, true]]]);
  check("my presets are in alphabetical order after the built-in ones, each with save, rename and delete (red) icons, from the left; saving with the arms too adds an arms preset", await run(`
    $("#pose-body-presets-b${BODY_NAMES.indexOf("Kneeling up")}").click(); await calm(300);
    ${slide("pose-head-0", -10)}
    ${openPicker("#pose-body-preset", "#pose-body-presets")}
    $("#pose-body-presets-save").click(); await calm(300);
    set("#pose-preset-name", "Kneel, head down"); $("#pose-preset-also").checked = true; $("#pose-preset-save").click();
    for (let i = 0; i < 50 && document.querySelector("#pose-preset-name"); i++) await wait(100);
    await calm(200);
    const kinds = (await store.listPosePresets()).map((p) => p.kind);
    const said = $("#pose-body-presets-message").textContent;
    const row = [...document.querySelectorAll("#pose-body-presets .preset-row")].pop();
    const icons = [...row.querySelectorAll(".preset-icons button")].map((b) => [b.getAttribute("aria-label"), b.classList.contains("danger")]);
    return [${pickerRows("#pose-body-presets")}.slice(BODY_NAMES_LENGTH), icons, kinds, said];`.replace("BODY_NAMES_LENGTH", String(BODY_NAMES.length))),
  [[["My positions", false], ["Kneel, head down", true], ["Standing tall", false]],
    [["Save this body over Standing tall", false], ["Rename Standing tall", false], ["Delete Standing tall", true]],
    ["body", "body", "arms"], "Saved, with the arms as a preset too, for any pose."]);
  // Each icon by its name: the last row's (Standing tall), and the first of mine.
  const icon = (label) => `[...document.querySelectorAll("#pose-body-presets .preset-icons button")].find((b) => b.getAttribute("aria-label") === "${label}")`;
  check("saving over one asks first, then holds the body as it is; renaming one; deleting one asks first", await run(`
    ${icon("Save this body over Standing tall")}.click(); await calm(300);
    const overAsked = ${topDialog}.querySelector("h2").textContent;
    [...${topDialog}.querySelectorAll("button")].find((b) => b.textContent === "Save over it").click();
    for (let i = 0; i < 50 && !${pickerRows("#pose-body-presets")}.at(-1)[1]; i++) await wait(100);
    const over = ${pickerRows("#pose-body-presets")}.slice(-2);
    ${icon("Rename Kneel, head down")}.click(); await calm(300);
    const renaming = [$("#pose-preset-title").textContent, $("#pose-preset-name").value];
    set("#pose-preset-name", "Kneel"); $("#pose-preset-save").click();
    for (let i = 0; i < 50 && document.querySelector("#pose-preset-name"); i++) await wait(100);
    await calm(200);
    const renamed = ${pickerRows("#pose-body-presets")}.slice(-2);
    ${icon("Delete Standing tall")}.click(); await calm(300);
    const deleteAsked = ${topDialog}.querySelector("h2").textContent;
    [...${topDialog}.querySelectorAll("button")].find((b) => b.textContent === "Delete preset").click();
    for (let i = 0; i < 50 && ${pickerRows("#pose-body-presets")}.some(([n]) => n === "Standing tall"); i++) await wait(100);
    const after = ${pickerRows("#pose-body-presets")}.slice(-2);
    $("#pose-body-presets-close").click(); await calm(200);
    // Back to standing (the kneel, and both tips of the head), for the taps below.
    for (let i = 0; i < 3; i++) { $("#pose-undo").click(); await wait(200); }
    return [overAsked, over, renaming, renamed, deleteAsked, after, !!document.querySelector("dialog.pose-editor[open]"), leakyFields()];`),
  ['Save over "Standing tall"?', [["Kneel, head down", true], ["Standing tall", true]], ["Rename preset", "Kneel, head down"],
    [["Kneel", true], ["Standing tall", true]], 'Delete "Standing tall"?', [["My positions", false], ["Kneel", true]], true, []]);

  // The view looks at the figure's hips, in the middle: tapping them poses the pelvis.
  await tap(0.5, 0.5);
  check("tapping the figure's middle picks its hips, with Reset beside its name", await run(`
    return [$("#pose-part").textContent, [...document.querySelectorAll("#pose-sliders label")].map((l) => l.textContent),
      $("#pose-reset-part").textContent, $("#pose-reset-part").parentElement === $("#pose-part").parentElement,
      Math.round($("#pose-reset-part").getBoundingClientRect().right) === Math.round($("#pose-panel-pose").getBoundingClientRect().right),
      leakyFields()];`),
  ["Hips", ["Tilt", "Hike", "Turn"], "Reset", true, true, []]);
  check("tilting the hips is one change, the hips' angles making up for it so the legs stay; Reset puts it back", await run(`
    ${slide("pose-hips-0", 20)}
    const tilted = [$("#pose-hips-0").value, $("#pose-undo").disabled];
    $("#pose-reset-part").click(); await calm(200);
    const reset = $("#pose-hips-0").value;
    $("#pose-undo").click(); await calm(200); $("#pose-undo").click(); await calm(200);
    return [tilted, reset, $("#pose-hips-0").value];`), [["20", false], "0", "0"]);
  // The waist is just above, at the top of the hips.
  await tap(0.5, 0.43);
  check("just above the hips is the waist", await run(`
    return [$("#pose-part").textContent, [...document.querySelectorAll("#pose-sliders label")].map((l) => l.textContent)];`),
  ["Waist", ["Forward", "Lean", "Turn"]]);
  // Off the body, on the empty view to its left.
  await tap(0.08, 0.3);
  check("tapping off the body lets the part go, and the panel is as it opens", await run(`
    return [$("#pose-part").textContent, document.querySelectorAll("#pose-sliders .pose-slider").length, $("#pose-reset-part").hidden];`),
  ["Tap a body part to pose it", 0, true]);
  // The head is at the top of the view.
  await tap(0.5, 0.2);
  check("the head has its own sliders, then the whole body's under a heading with its own Reset", await run(`
    return [$("#pose-part").textContent, [...document.querySelectorAll("#pose-sliders label")].map((l) => l.textContent),
      $("#pose-whole").textContent, $("#pose-reset-whole").parentElement === $("#pose-whole").parentElement];`),
  ["Head", ["Forward", "Lean", "Turn", "Tip body", "Turn body", "Roll body", "Height (cm)", "Front to back (cm)", "Across (cm)"], "Whole body", true]);
  // Dragging the head up lifts the whole body: its Height, nothing else of
  // the head's; off the floor, the feet go en pointe.
  const heightBefore = await run(`return $("#pose-lift").value;`);
  await drag(0.5, 0.5, 0.2, 0.08);
  check("dragging the head up lifts the whole body, as one change: the head's own sliders as they were, and the feet pointed off the floor", await run(`
    const lifted = [$("#pose-part").textContent, Number($("#pose-lift").value) > ${Number(heightBefore)} + 5,
      ["pose-head-0", "pose-head-1", "pose-head-2"].map((id) => $("#" + id).value), $("#pose-undo").disabled];
    $("#pose-undo").click(); await calm(200);
    return [...lifted, $("#pose-lift").value];`),
  ["Head", true, ["0", "0", "0"], false, heightBefore]);
  const turned = `$("#pose-body-1").value`;
  check("a slider moves the body, as one change to undo", await run(`
    ${slide("pose-body-1", 20)}
    return [${turned}, $("#pose-undo").disabled];`), ["20", false]);

  // Typing into a slider's box as a person would: the box focused and
  // emptied, the text typed, then Enter.
  const typeInto = async (id, text) => {
    await run(`$("#${id}").focus(); $("#${id}").select();`);
    await send("Input.insertText", { text });
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await sleep(200);
    return run(`return [$("#${id}").value, $("#${id.replace(/-typed$/, "")}").value];`);
  };
  const turnBox = await run(`return [$("#pose-body-1-typed").getAttribute("aria-label"), $("#pose-body-1-typed").type];`);
  const typed = [await typeInto("pose-body-1-typed", "-45"), await typeInto("pose-body-1-typed", "-400"), await typeInto("pose-body-1-typed", "abc")];
  check("a slider's number can be typed, kept within its range, as one change; anything but a number is put back", [turnBox, typed, await run(`
    $("#pose-undo").click(); await calm(200);
    const undone = $("#pose-body-1").value;
    $("#pose-undo").click(); await calm(200);
    return [undone, $("#pose-body-1").value, leakyFields()];`)],
  [["Turn body, typed", "number"], [["-45", "-45"], ["-180", "-180"], ["-180", "-180"]], ["-45", "20", []]]);
  check("▲ and ▼ left of a slider's box step it by one, each a change", await run(`
    const steps = $("#pose-body-1-up").parentElement;
    const placed = steps.nextElementSibling === $("#pose-body-1-typed") && steps.previousElementSibling === $("#pose-body-1");
    $("#pose-body-1-up").click(); await calm(200);
    const up = $("#pose-body-1-typed").value;
    $("#pose-body-1-down").click(); await calm(200); $("#pose-body-1-down").click(); await calm(200);
    const down = $("#pose-body-1").value;
    for (let i = 0; i < 3; i++) { $("#pose-undo").click(); await wait(200); }
    return [placed, $("#pose-body-1-up").getAttribute("aria-label"), $("#pose-body-1-down").textContent, up, down, $("#pose-body-1").value];`),
  [true, "Turn body: up one", "▼", "21", "19", "20"]);

  // The left shin is low on the view's right, with the head selected (the
  // view's size, and so the figure's place on it, changes with the
  // selected part's sliders).
  const redoBefore = await run(`return $("#pose-redo").disabled;`);
  await drag(0.62, 0.62, 0.78, 0.6);
  // A change made clears what redo had (the typed turns undone above).
  check("dragging a leg moves it as one change, the shin selected, and undo puts it back", [redoBefore, await run(`
    const after = [$("#pose-part").textContent, $("#pose-redo").disabled];
    $("#pose-undo").click(); await calm(200);
    return [...after, $("#pose-redo").disabled, $("#pose-l_knee-0").value];`)],
  [false, ["Left knee", true, false, "0"]]);
  // Back to the head, for the steps after.
  await tap(0.5, 0.2);

  await drag(0.3, 0.6, 0.8);
  check("dragging turns the view, which undo leaves alone", await run(`
    $("#pose-undo").click(); await calm(200);
    return ${turned};`), "0");
  await run(`$("#pose-redo").click(); await calm(200);`);

  check("moving the figure from the head is one change; the head's Reset leaves it moved, the whole body's Reset stands it back up, and undo puts it back", await run(`
    ${slide("pose-shift-0", 30)} ${slide("pose-head-0", 20)}
    const moved = [$("#pose-shift-0").value, $("#pose-head-0").value];
    $("#pose-reset-part").click(); await calm(200);
    const reset = [$("#pose-shift-0").value, $("#pose-head-0").value];
    $("#pose-undo").click(); await calm(200); $("#pose-undo").click(); await calm(200); $("#pose-undo").click(); await calm(200);
    const undone = [$("#pose-shift-0").value, $("#pose-head-0").value];
    ${slide("pose-shift-0", 30)} ${slide("pose-body-0", 15)}
    $("#pose-reset-whole").click(); await calm(200);
    const whole = [$("#pose-shift-0").value, $("#pose-body-0").value];
    for (let i = 0; i < 3; i++) { $("#pose-undo").click(); await wait(200); }
    return [moved, reset, undone, whole, $("#pose-shift-0").value];`), [["30", "20"], ["30", "0"], ["0", "0"], ["0", "0"], "0"]);
  await tap(0.5, 0.5);

  const hardpoints = `["ring", "bamboo", "hashira"].map((k) => [$("#pose-" + k).textContent, $("#pose-" + k).getAttribute("aria-pressed")])`;
  const hardpointLabels = `[...document.querySelectorAll("#pose-hardpoint-sliders label")].map((l) => l.textContent)`;
  check("Rope: Rope's color, thickness and eraser, then Harnesses (Upper, Lower), labels level and buttons 40px tall; the color and thickness open one row each, a choice closing it; jute chosen to begin with, no bar over the view, and + Hardpoint at the end of the hint, opening Scene", await run(`
    $("#pose-mode-rope").click(); await calm(200);
    const menus = $("#pose-panel-rope .pose-rope-menus");
    const labels = [...menus.querySelectorAll(".pose-row-label")].map((l) => [l.textContent, Math.round(l.getBoundingClientRect().top)]);
    const buttons = [...menus.querySelectorAll(".pose-menu-buttons > button")].map((b) => [b.id, Math.round(b.getBoundingClientRect().height)]);
    // Opening over the foot of the view, just above the buttons.
    const pops = ["#pose-colors", "#pose-widths"].map((id) => [$(id).getAttribute("aria-label"), $(id).hidden, !!$(id).closest(".pose-frame")]);
    $("#pose-color").click(); await calm(100);
    const open = [$("#pose-colors").hidden, $("#pose-color").getAttribute("aria-expanded"), [...$("#pose-colors").children].map((b) => b.getAttribute("aria-label"))];
    $("#pose-color-red").click(); await calm(100);
    const red = [$("#pose-colors").hidden, $("#pose-color").classList.contains("ink-red")];
    $("#pose-color").click(); await calm(100); $("#pose-color-jute").click(); await calm(100);
    $("#pose-width").click(); await calm(100);
    const widths = [$("#pose-widths").hidden, [...$("#pose-widths .pose-pop-row").children].map((b) => b.getAttribute("aria-label"))];
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); await calm(100);
    const chip = $("#pose-hardpoint-link"), at = chip.getBoundingClientRect();
    const rope = [$("#pose-color-jute").getAttribute("aria-pressed"), $("#pose-panel-pose").hidden, $("#pose-laying-bar").hidden,
      chip.textContent, chip.getAttribute("aria-label"), chip.parentElement.classList.contains("pose-hint-row"),
      Math.round($("#pose-panel-rope").getBoundingClientRect().right - at.right) < 4, $("#pose-rope-hint").textContent];
    $("#pose-hardpoint-link").click(); await calm(200);
    return [labels[0][1] === labels[1][1], labels.map((l) => l[0]), buttons, pops, open, red, [...widths, $("#pose-widths").hidden],
      ...rope, $("#pose-mode-scene").getAttribute("aria-pressed"), $("#pose-panel-rope").hidden];`),
  [true, ["Rope", "Harnesses"], [["pose-color", 40], ["pose-width", 40], ["pose-eraser", 40], ["pose-upper-harness", 40], ["pose-lower-harness", 40]],
    [["Rope color", true, true], ["Rope thickness", true, true]], [false, "true", ["Black", "Jute", "Red", "Orange", "Green", "Blue", "Purple", "Pink"]],
    [true, true], [false, ["Thin", "Medium", "Thick"], true],
    "true", true, true, "+ Hardpoint", "Add a hardpoint in Scene", true, true,
    "Tap the body to lay a rope, point by point.", "true", true]);
  check("Scene: Hardpoint and Body shape as a switch, a ring, bamboo or hashira as chips, the one there highlighted, its sliders under it", await run(`
    const parts = [$("#pose-scene-hardpoint").getAttribute("aria-pressed"), $("#pose-scene-shape").getAttribute("aria-pressed"),
      $("#pose-scene-part-shape").hidden, ${hardpoints}, $("#pose-hardpoint-sliders").hidden];
    $("#pose-ring").click(); await calm(200);
    return [...parts, ${hardpoints}, $("#pose-ring").title, $("#pose-hardpoint-sliders").hidden, ${hardpointLabels}, leakyFields()];`),
  ["true", "false", true, [["ring", "false"], ["bamboo", "false"], ["hashira", "false"]], true,
    [["ring", "true"], ["bamboo", "false"], ["hashira", "false"]], "Remove ring", false,
    ["Across (cm)", "Height (cm)", "Front to back (cm)"], []]);
  check("a bamboo has a length and a hanger inset, 152 and 30 cm to begin with, the inset short of the middle", await run(`
    $("#pose-bamboo").click(); await calm(200);
    const labels = ${hardpointLabels}.slice(4);
    const start = [$("#pose-bamboo-4").value, $("#pose-bamboo-5").value, $("#pose-bamboo-5").max];
    ${slide("pose-bamboo-4", 90)}
    const shorter = [$("#pose-bamboo-5").value, $("#pose-bamboo-5").max];
    ${slide("pose-bamboo-5", 60)}
    const inset = $("#pose-bamboo-5").value;
    $("#pose-bamboo-5-up").click(); await calm(200);
    const stepped = $("#pose-bamboo-5").value;
    for (let i = 0; i < 3; i++) { $("#pose-undo").click(); await wait(200); }
    return [labels, start, shorter, inset, stepped, ${hardpoints}];`),
  [["Length (cm)", "Hanger inset (cm)"], ["152", "30", "71"], ["30", "40"], "40", "40",
    [["ring", "true"], ["bamboo", "false"], ["hashira", "false"]]]);

  await run(`$("#pose-mode-rope").click(); await calm(200);`);
  await tap(0.5, 0.5);
  await tap(0.5, 0.38);
  check("tapping the body lays a rope, point by point, its count, Cancel and Finish in a bar over the view", await run(`
    return [$("#pose-rope-hint").textContent, $("#pose-laying-bar").hidden, $("#pose-laying-count").textContent, $("#pose-finish-rope").disabled,
      [...$("#pose-laying-bar").children].map((c) => c.id), $("#pose-view-hint").hidden];`),
  ["Rope: 2 points. Keep tapping, then Finish.", false, "Laying rope · 2 points", false,
    ["pose-laying-count", "pose-cancel-rope", "pose-finish-rope"], true]);
  check("Undo takes back the last point first", await run(`
    $("#pose-undo").click(); await calm(200); const one = $("#pose-rope-hint").textContent;
    return one;`), "Rope: 1 point. Keep tapping, then Finish.");
  check("Cancel drops the rope being laid, and the bar goes", await run(`
    $("#pose-cancel-rope").click(); await calm(200);
    return [$("#pose-laying-bar").hidden, $("#pose-rope-hint").textContent.startsWith("Tap the body")];`),
  [true, true]);
  await tap(0.5, 0.5);
  await tap(0.5, 0.4);
  await run(`$("#pose-finish-rope").click(); await calm(200);`);

  const marks = `document.querySelectorAll("#pose-marks path").length`;
  check("the pencil: a switch over the tab; in the tab's place, the Rope tab's own rows where they were, red chosen, Done where the Harnesses are, and marks only it can draw", await run(`
    const place = (id) => { const r = $(id).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; };
    const before = [place("#pose-width"), place("#pose-color"), place("#pose-upper-harness")];
    $("#pose-mode-draw").click(); await calm(200);
    const rows = (prefix) => [prefix + "-colors", prefix + "-widths"].map((id) => $(id).getAttribute("aria-label"));
    const after = [place("#pose-mark-width"), place("#pose-mark-color")];
    const done = $("#pose-draw-done").getBoundingClientRect(), chipWas = before[2];
    return [$("#pose-mode-draw").getAttribute("aria-pressed"), $("#pose-panel-draw").hidden, $("#pose-panel-rope").hidden,
      JSON.stringify(after) === JSON.stringify(before.slice(0, 2)), Math.abs(Math.round(done.top) - chipWas[1]) < 6,
      $("#pose-draw-done").textContent, !!$("#pose-draw-done svg"), rows("#pose-mark"), rows("#pose"),
      [...document.querySelectorAll("#pose-mark-colors .swatch-tool")].map((b) => b.getAttribute("aria-label")), !!$("#pose-color-grey"),
      getComputedStyle($("#pose-mark-color-jute")).getPropertyValue("--ink").trim(),
      $("#pose-mark-color-red").getAttribute("aria-pressed"), $("#pose-marks").classList.contains("drawing"), $("#pose-view-hint").textContent, ${marks}];`),
  ["true", false, true, true, true, "Done", true, ["Line color", "Line thickness"], ["Rope color", "Rope thickness"],
    ["Black", "Jute", "Red", "Orange", "Green", "Blue", "Purple", "Pink"], false, "#b8925a", "true", true,
    "Draw with a finger", 0]);
  await drag(0.3, 0.7, 0.2, 0.3);
  check("drawing over the view adds a mark, as one change, and the view doesn't turn", await run(`
    return [${marks}, $("#pose-undo").disabled, $("#pose-marks path").getAttribute("class")];`), [1, false, "ink-red"]);
  await run(`$("#pose-mark-eraser").click(); await wait(100);`);
  await tap(0.5, 0.25);
  check("the eraser takes a mark out, and undo brings it back", await run(`
    const erased = ${marks};
    $("#pose-undo").click(); await calm(300);
    return [erased, ${marks}];`), [0, 1]);
  check("Done puts the pencil away, back to the tab it was on", await run(`
    $("#pose-draw-done").click(); await wait(100);
    return [$("#pose-mode-draw").getAttribute("aria-pressed"), $("#pose-panel-draw").hidden, $("#pose-panel-rope").hidden];`), ["false", true, false]);
  await run(`$("#pose-mode-pose").click(); await calm(200);`);
  check("the marks still show in the other tabs, but don't take taps", await run(`
    return [${marks}, $("#pose-marks").classList.contains("drawing"), getComputedStyle($("#pose-marks")).pointerEvents];`), [1, false, "none"]);
  await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: path.join(workDir, "downloads-pose-marks") });
  await run(`$("#pose-download").click();`);
  check("download still saves the picture, with the marks on it", await pngDownloaded(path.join(workDir, "downloads-pose-marks"), /\.png$/),
    [true, 900, 1200]);
  await drag(0.1, 0.2, 0.9);
  check("turning the view hides the marks", await run(`return ${marks};`), 0);

  check("Add to visuals puts a picture of the pose into the form's visuals, as a photo", await run(`
    $("#pose-add-visual").click();
    for (let i = 0; i < 100 && !/Added|Couldn't/.test($("#pose-message").textContent); i++) await wait(100);
    return [$("#pose-message").textContent, document.querySelectorAll("#tie-visuals .visual-photo img").length];`),
  ["Added to visuals, as a photo.", 1]);
  check("saved, the pose waits in the form for the tie, drawn as a picture, after the photo", await run(`
    $("#pose-save").click();
    for (let i = 0; i < 50 && !document.querySelector("#tie-visuals .visual-pose img"); i++) await wait(100);
    return [!!$("dialog.pose-editor"), [...document.querySelectorAll("#tie-visuals .photo-tile")].map((t) => t.className),
      ($("#tie-visuals .visual-pose img")?.src ?? "").startsWith("blob:")];`), [false, ["photo-tile visual-photo", "photo-tile visual-pose"], true]);
  check("…and is saved with the tie: the figure, the ring and the rope, plain, and the picture sealed like any photo", await run(`
    $("#tie-save").click(); await calm(3000); await settle();
    const [p] = await ${tiePoses};
    const tie = (await store.findTies({}))
      .ties.find((t) => t.title === "Pose test");
    const media = await store.listMedia({ tie_id: tie.id });
    return [!!document.querySelector("dialog[open]"), p.data.body, p.data.joints.l_elbow, p.data.ring, p.data.ropes.length,
      p.data.ropes[0].p.length, p.caption, media.map((m) => [m.kind, m.position]), p.position];`),
  [false, [0, 20, 0], [105, 0], [0, 195, 0], 1, 2, null, [["photo", 0]], 1]);

  check("a caption is saved encrypted and shown under the pose", await run(`
    ${openTie} $("#tie-visuals .visual-pose .photo-thumb").click(); await calm(800);
    set("#tie-pose-caption", " Lift "); $("#tie-pose-save-caption").click(); await calm(800);
    const [p] = await ${tiePoses};
    return [$("#tie-visuals .visual-pose figcaption")?.textContent, !(await plainOnServer("Lift")), p.caption, leakyFields()];`),
  ["Lift", true, "Lift", []]);
  check("its details: the caption, then one row of icons: the moves, Edit pose (in the accent), Duplicate, Copy to… and Delete; no Add as photo", await run(`
    const d = ${topDialog};
    const tools = [...d.querySelector(".viewer-tools").children].map((el) => el.id || el.className);
    const order = [...d.children].map((c) => c.className);
    return [order.indexOf("caption-wrap") < order.indexOf("viewer-tools"), tools, $("#tie-pose-edit").classList.contains("accent"), !!$("#tie-pose-photo")];`),
  [true, ["tie-pose-earlier", "tie-pose-later", "tool-divider", "tie-pose-edit", "tie-pose-duplicate", "tie-pose-copy", "tool-gap", "tie-pose-delete"],
    true, false]);
  check("Edit pose: the saved preset is in its Body… picker; a bamboo in place of the ring, then a hashira, its own sliders each; nothing kept on Cancel", await run(`
    $("#tie-pose-edit").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await calm(300);
    ${openPicker("#pose-body-preset", "#pose-body-presets")}
    const saved = ${pickerRows("#pose-body-presets")}.slice(${BODY_NAMES.length}).map(([n]) => n);
    $("#pose-body-presets-close").click(); await calm(200);
    $("#pose-mode-scene").click(); await wait(100);
    $("#pose-bamboo").click(); await calm(200);
    const bamboo = [${hardpoints}, $("#pose-rope-hint").textContent, ${hardpointLabels}];
    // Nothing's asked, whatever ropes are on it.
    $("#pose-hashira").click(); await calm(300);
    const asked = ${topDialog}.classList.contains("pose-editor");
    const hashira = [$("#pose-hashira").getAttribute("aria-pressed"), ${hardpointLabels}];
    $("#pose-cancel").click(); await calm(300);
    [...${topDialog}.querySelectorAll("button")].find((b) => b.textContent === "Discard changes").click(); await calm(300);
    const [p] = await ${tiePoses};
    return [saved, bamboo, asked, hashira, !!$("dialog.pose-editor"), p.data.ring];`),
  [["My positions", "Kneel"], [[["ring", "false"], ["bamboo", "true"], ["hashira", "false"]],
    "Tap the body to lay a rope. Tap the bamboo for an upline, or a rope to choose it.",
    ["Across (cm)", "Height (cm)", "Front to back (cm)", "Turn", "Length (cm)", "Hanger inset (cm)"]],
  true, ["true", ["Across (cm)", "Front to back (cm)", "Turn"]], false, [0, 195, 0]]);
  check("Duplicate adds a copy last, with the same pose and caption", await run(`
    $("#tie-pose-duplicate").click(); await calm(1000);
    ${topDialog}.querySelector(".dialog-cancel, [aria-label=Close]").click(); await calm(300);
    const [a, b] = await ${tiePoses};
    return [[...document.querySelectorAll("#tie-visuals .visual-pose figcaption")].map((f) => f.textContent),
      JSON.stringify(a.data) === JSON.stringify(b.data), a.id !== b.id];`),
  [["Lift", "Lift"], true, true]);
  await run(`${topDialog}.querySelector(".dialog-cancel, [aria-label=Close]").click(); await calm(300);`);

  // Export: the poses are in notonawa.json (a zip, as there's a photo now).
  const downloads = path.join(workDir, "downloads-poses");
  await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: downloads });
  await go("/data");
  check("export downloads a zip", await run(`
    $("#export").click(); for (let i = 0; i < 80 && !/Downloaded|Couldn't/.test($("#export-message").textContent); i++) await wait(100);
    return $("#export-message").textContent;`), "Downloaded.");
  await sleep(500);
  const zipped = readdirSync(downloads);
  const zipBytes = zipped.length ? readFileSync(path.join(downloads, zipped[0])) : Buffer.alloc(0);
  const zipFiles = zipped.length ? await readZip(zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.length)) : new Map();
  const zipDoc = JSON.parse(new TextDecoder().decode(zipFiles.get("notonawa.json") ?? new TextEncoder().encode("{}")));
  const exported = zipDoc.ties?.find((t) => t.title === "Pose test")?.poses ?? [];
  check("…holding each pose and its caption", exported.map((p) => [p.caption, p.data.ropes.length, p.data.body[1]]),
    [["Lift", 1, 20], ["Lift", 1, 20]]);

  await freshAccount();
  await go("/data");
  check("importing it into another journal brings the poses back, captions and all", await run(`
    const bytes = Uint8Array.from(atob(${JSON.stringify(zipBytes.toString("base64"))}), (c) => c.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([bytes], "export.zip", { type: "application/zip" }));
    $("#import-file").files = dt.files; $("#import-file").dispatchEvent(new Event("change")); await calm(2000);
    const preview = [...document.querySelectorAll("#import-preview .item")].map(flat).filter((t) => t.startsWith("Poses"));
    $("#import-go").click(); for (let i = 0; i < 100 && !/Imported|Couldn't/.test($("#import-message").textContent); i++) await wait(100);
    const listed = await ${tiePoses};
    const opened = await (await import("/js/vault.js")).open("pose", listed);
    return [preview, /Added 2 poses\\./.test($("#import-message").textContent), opened.map((p) => [p.caption, p.data.body[1]])];`),
  [["Poses | 2 in the file (added to ties, plans and workshops that don't already have poses)"], true, [["Lift", 20], ["Lift", 20]]]);

  await go("/");
  check("deleting a pose asks first, then removes it", await run(`
    ${openTie} $("#tie-visuals .visual-pose .photo-thumb").click(); await calm(800);
    $("#tie-pose-delete").click(); await calm(300);
    const asked = ${topDialog}.querySelector("h2").textContent;
    [...${topDialog}.querySelectorAll("button")].find((b) => b.textContent === "Delete pose").click(); await calm(800);
    return [asked, document.querySelectorAll("#tie-visuals .visual-pose").length, (await ${tiePoses}).length];`),
  ["Delete this pose?", 1, 1]);
  await run(`${topDialog}.querySelector(".dialog-cancel, [aria-label=Close]").click(); await calm(300);`);

  await ropes({ tap, slide, drag, topDialog });
  await bodyCinch({ tap, topDialog });
  await doubledRopes({ tap, topDialog });
  await collisions({ tap, slide, topDialog });
  await hanging({ topDialog });
  await wrapping({ tap, drag, topDialog });
  await standalone({ topDialog });
  await harnesses({ tap, topDialog });
}

/**
 * Harnesses (harness.js): the Rope tab's Upper picker, putting the Boxtie
 * on (the arms set, its ropes named for it, Undo taking it all off),
 * recoloring one of its ropes (the whole harness, or just that rope), and
 * saving ropes as my own harness (format 2's only; format 1 says so).
 * @param {{ tap: (fx: number, fy: number) => Promise<void>, topDialog: string }} options
 */
async function harnesses({ tap, topDialog }) {
  const buttonIn = `(label) => [...${topDialog}.querySelectorAll("button")].find((b) => b.textContent === label)`;
  // The nav's poser, closed at the end of standalone(): opened again, with no ropes laid.
  check("the poser's Rope tab, with no ropes on the figure", await run(`
    $("#nav-poser").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await calm(500);
    $("#pose-mode-rope").click(); await calm(300);
    return [!!document.querySelector("dialog.pose-editor[open]"), $("#pose-mode-rope").getAttribute("aria-pressed")];`),
  [true, "true"]);
  check("with the eraser on, the thickness or color turns it off (back to laying, as they were) and a second tap opens its choices, each thickness drawn in the rope's color", await run(`
    $("#pose-eraser").click(); await calm(100);
    const on = $("#pose-eraser").getAttribute("aria-pressed");
    $("#pose-width").click(); await calm(100);
    const first = [$("#pose-eraser").getAttribute("aria-pressed"), $("#pose-widths").hidden];
    $("#pose-width").click(); await calm(100);
    const second = [$("#pose-widths").hidden, [...$("#pose-widths .pose-pop-row").children].map((b) => b.classList.contains("ink-jute") && getComputedStyle(b.querySelector(".width-sample")).backgroundColor !== "rgba(0, 0, 0, 0)")];
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); await calm(100);
    $("#pose-eraser").click(); await calm(100);
    $("#pose-color").click(); await calm(100);
    const color = [$("#pose-eraser").getAttribute("aria-pressed"), $("#pose-colors").hidden];
    return [on, first, second, color];`),
  ["true", ["false", true], [false, [true, true, true]], ["false", true]]);
  check("Upper opens Upper Body Harnesses: the search, My harnesses and Save new preset, then the Boxtie, Tengu, Tenshi, Strappado and Butterfly, each with its pictures from the front and behind and the arms they set", await run(`
    $("#pose-upper-harness").click(); await calm(300);
    for (let i = 0; i < 80 && document.querySelectorAll("#pose-upper-harnesses img.preset-thumb[src]").length < 10; i++) await wait(100);
    const d = $("#pose-upper-harnesses");
    return [d.querySelector("h2").textContent, [...d.querySelector(".preset-chips").children].map((b) => b.textContent),
      [...d.querySelectorAll(".preset-row")].map((r) => [r.querySelector(".preset-name-text").textContent, r.querySelector(".preset-sub").textContent]),
      [...d.querySelectorAll(".preset-row")].filter((r) => r.querySelectorAll("img.preset-thumb[src]").length === 2).length, leakyFields()];`),
  ["Upper Body Harnesses", ["My harnesses", "Save new preset"],
    [["Boxtie", "Arms: Boxtie"], ["Tengu", "Arms: Tengu"], ["Tenshi", "Arms: Tenshi"], ["Strappado", "Arms: Strappado"], ["Butterfly", "Arms free"]], 5, []]);
  check("choosing the Boxtie puts it on as one change: the arms in Boxtie, its ropes added, a note with Undo; Undo takes it all off", await run(`
    $("#pose-upper-harnesses-b0").click(); await calm(500);
    const note = $("#pose-rope-note").textContent;
    const on = [!$("#pose-upper-harnesses"), note, !!$("#pose-rope-undo")];
    $("#pose-rope-undo").click(); await calm(400);
    const off = [$("#pose-undo").disabled, $("#pose-rope-note").textContent];
    $("#pose-redo").click(); await calm(400);
    return [on, off];`),
  [[true, "Boxtie added. Arms set to Boxtie. Undo", true], [true, ""]]);
  // The Boxtie's ropes are round the chest at the back: seen from behind, a tap there chooses one.
  await run(`$("#pose-view-2").click(); await calm(400);`);
  for (const [fx, fy] of [[0.5, 0.36], [0.5, 0.4], [0.46, 0.38], [0.54, 0.38], [0.5, 0.44], [0.5, 0.32], [0.42, 0.42], [0.58, 0.42]]) {
    await tap(fx, fy);
    if (await run(`return !!$("#pose-chosen-title");`)) break;
    await run(`$("#pose-cancel-rope")?.click(); await calm(200);`);
  }
  check("one of its ropes chosen is named for it; a new color asks whether the whole harness changes, or just that rope", await run(`
    const named = $("#pose-chosen-title")?.textContent ?? null;
    if (!named) return ["no rope tapped"];
    $("#pose-rope-color").click(); await calm(100);
    $("#pose-chosen-color-red").click(); await calm(300);
    const asked = [${topDialog}.querySelector("h2")?.textContent, ${topDialog}.textContent.includes("This rope is part of your Boxtie harness.")];
    (${buttonIn})("Whole harness").click(); await calm(400);
    return [/^Boxtie · (rope|cinch) [0-9]+$/.test(named), asked, $("#pose-rope-color").classList.contains("ink-red")];`),
  [true, ["Make it red?", true], true]);
  await run(`$("#pose-rope-letgo")?.click(); await calm(200);`);
  check("choosing another upper body harness with the Boxtie on asks whether to remove it, or add the new one on top; Remove Boxtie puts the Tengu on in its place", await run(`
    $("#pose-upper-harness").click(); await calm(300);
    $("#pose-upper-harnesses-b1").click(); await calm(400);
    const asked = [${topDialog}.querySelector("h2")?.textContent, [...${topDialog}.querySelectorAll("button")].map((b) => b.textContent).filter((t) => /Remove|top/.test(t))];
    (${buttonIn})("Remove Boxtie").click(); await calm(800);
    return [asked, $("#pose-rope-note").textContent.startsWith("Tengu added.")];`),
  [["Remove Boxtie?", ["Remove Boxtie", "Add on top"]], true]);
  check("Lower lists the futomomo for each leg, the hip harness and the booty basket sitting and standing, with what each sets; a futomomo goes on beside the other leg's without asking, another lower body harness asks; Undo takes them off", await run(`
    $("#pose-lower-harness").click(); await calm(300);
    for (let i = 0; i < 80 && document.querySelectorAll("#pose-lower-harnesses img.preset-thumb[src]").length < 10; i++) await wait(100);
    const rows = [...document.querySelectorAll("#pose-lower-harnesses .preset-row")].map((r) => [r.querySelector(".preset-name").firstChild.textContent, r.querySelector(".preset-sub")?.textContent ?? null]);
    $("#pose-lower-harnesses-b0").click(); await calm(500);
    const left = [$("#pose-rope-note").textContent];
    $("#pose-lower-harness").click(); await calm(300);
    $("#pose-lower-harnesses-b1").click(); await calm(500);
    const right = [!${topDialog}?.querySelector("h2")?.textContent?.startsWith("Remove"), $("#pose-rope-note").textContent];
    $("#pose-lower-harness").click(); await calm(300);
    $("#pose-lower-harnesses-b4").click(); await calm(400);
    const asked = ${topDialog}.querySelector("h2")?.textContent;
    (${buttonIn})("Remove Futomomo, left leg and Futomomo, right leg").click(); await calm(800);
    const basket = $("#pose-rope-note").textContent;
    for (let i = 0; i < 3; i++) { $("#pose-undo").click(); await calm(300); }
    return [rows, left[0], right, asked, basket];`),
  [[["Futomomo, left leg", "Left knee folded"], ["Futomomo, right leg", "Right knee folded"], ["Hip harness", null],
    ["Booty basket, sitting", "Body: Sitting, legs closed"], ["Booty basket, standing", "Body: Chair pose"]],
  "Futomomo, left leg added. Left knee folded. Undo", [true, "Futomomo, right leg added. Right knee folded. Undo"],
  "Remove Futomomo, left leg and Futomomo, right leg?", "Booty basket, standing added. Position set to Chair pose. Undo"]);
  check(FORMAT === 2
    ? "Save new preset asks which ropes to keep (named as the poser names them: the Tengu's now), with a picture and where it's listed, and which body position (Rope areas by default, its parts in one line, the orientation unticked); Customize shows them ticked; each rope's lock, tapped, is saved as set; with Arms, it saves my harness, listed under My harnesses with the arms it's saved in"
    : "Save new preset says saving harnesses needs the newer format", await run(`
    $("#pose-upper-harness").click(); await calm(300);
    $("#pose-upper-harnesses-save").click(); await calm(500);
    if (${FORMAT} !== 2) {
      const said = ${topDialog}.querySelector("h2")?.textContent;
      ${topDialog}.querySelector("button")?.click(); await calm(300);
      $("#pose-upper-harnesses-close").click(); await calm(300);
      return said;
    }
    const ropes = [...document.querySelectorAll("#pose-harness-ropes .pose-harness-rope-name")].map((n) => n.textContent);
    const asked = [$("#pose-harness-title").textContent, ropes.length > 0, ropes.every((n) => n.startsWith("Tengu · ")),
      $("#pose-harness-upper").checked, $("#pose-harness-quick-rope").getAttribute("aria-pressed"), $("#pose-harness-orientation").checked, leakyFields()];
    const line = $("#pose-harness-parts").textContent;
    $("#pose-harness-customize").click(); await calm(300);
    const ticked = [...document.querySelectorAll("#pose-harness-checklist input:checked")].map((b) => b.id.replace("pose-harness-joint-", ""));
    asked.push(line.length > 0 && !line.includes("_"), ticked.includes("chest"), $("#pose-harness-parts").closest("[hidden]") !== null);
    $("#pose-harness-done").click(); await calm(300);
    $("#pose-harness-quick-arms").click(); await calm(400);
    asked.push($("#pose-harness-parts").textContent, $("#pose-harness-orientation").checked, Boolean($("#pose-harness-preview").getAttribute("src")));
    // The first rope's lock, as on the figure, tapped the other way.
    const lock = document.querySelector("#pose-harness-ropes .pose-harness-lock");
    const wasLocked = lock.getAttribute("aria-pressed") === "true";
    lock.click(); await calm(200);
    asked.push(lock.getAttribute("aria-pressed") === String(!wasLocked), document.querySelector("#pose-harness-ropes input[type=checkbox]").checked);
    $("#pose-harness-name").value = "My boxtie";
    $("#pose-harness-save").click(); await calm(800);
    const rows = [...document.querySelectorAll("#pose-upper-harnesses .preset-list > *")].map((el) => el.querySelector(".preset-name-text")?.textContent ?? el.textContent);
    const mine = [...document.querySelectorAll("#pose-upper-harnesses .preset-row")].pop()?.querySelector(".preset-sub")?.textContent;
    const saved = (await store.listPosePresets()).filter((p) => p.kind === "harness").map((p) => [p.name, p.data.group, p.data.ropes.length > 0, !!p.data.ropes[0].f === !wasLocked]);
    $("#pose-upper-harnesses-close").click(); await calm(300);
    return [asked, rows.slice(-2), mine, saved];`),
  FORMAT === 2
    ? [["Save ropes as a harness", true, true, true, "true", false, [], true, true, true, "Left & right shoulder, elbow, and wrist", false, true, true, true],
      ["My harnesses", "My boxtie"], "Arms: Tengu", [["My boxtie", "upper", true, true]]]
    : "Your journal needs updating first");
  if (FORMAT === 2) {
    check("a lower body harness saved from the booty basket in the chair pose with Body (which ticks the orientation) keeps the body's position, tip and height, named for the pose; put on again, it sets it", await run(`
      $("#pose-lower-harness").click(); await calm(300);
      $("#pose-lower-harnesses-b4").click(); await calm(800);
      $("#pose-lower-harness").click(); await calm(300);
      $("#pose-lower-harnesses-save").click(); await calm(500);
      for (const box of document.querySelectorAll("#pose-harness-ropes input[type=checkbox]")) {
        box.checked = box.closest("label, div")?.textContent.includes("Booty basket"); box.dispatchEvent(new Event("change"));
      }
      $("#pose-harness-lower").checked = true; $("#pose-harness-lower").dispatchEvent(new Event("change"));
      $("#pose-harness-quick-body").click(); await calm(400);
      const said = [$("#pose-harness-parts").textContent, $("#pose-harness-orientation").checked];
      $("#pose-harness-name").value = "My basket";
      $("#pose-harness-save").click(); await calm(800);
      const sub = [...document.querySelectorAll("#pose-lower-harnesses .preset-row")].pop()?.querySelector(".preset-sub")?.textContent;
      const saved = (await store.listPosePresets()).find((p) => p.name === "My basket")?.data;
      $("#pose-lower-harnesses-close").click(); await calm(300);
      $("#pose-undo").click(); await calm(400);
      $("#pose-lower-harness").click(); await calm(300);
      document.querySelector("#pose-lower-harnesses [id^=pose-lower-harnesses-s-]").click(); await calm(800);
      return [said, sub, saved?.group, saved?.posture?.body, $("#pose-rope-note").textContent];`),
    [["All except arms", true], "Body: Chair pose", "lower", [40, 0, 0],
      "My basket added. Position set to Chair pose. Undo"]);
  }
  await run(`$("#pose-cancel").click(); await calm(500); (${buttonIn})("Discard changes")?.click(); await calm(500);`);
}

/**
 * Dangle: a body in the air, on a line to a ring off to its side,
 * comes to rest under the ring; a body standing on the floor has no button.
 * @param {{ topDialog: string }} helpers
 */
async function hanging({ topDialog }) {
  const seeded = {
    v: 1, joints: {}, body: [0, 0, 0], lift: 130, shift: [0, 0], shape: [50, 50, 25, 184], camera: [0, 8, 380, 110, 0, 0],
    ring: [40, 250, 0], bamboo: null, hashira: null, ropes: [{ c: "red", w: 2, p: [["chest", 0, 0, 0], ["ring", 0, 0, 0]] }],
  };
  const tiePose = `(async () => {
    const tie = (await store.findTies({}))
      .ties.find((t) => t.title === "Hang test");
    return (await store.listPoses({ tie_id: tie.id }))[0];
  })()`;
  await run(`
    const tie = await store.saveTie(null, { tie_type: "suspension", tie_date: "2026-10-05", title: "Hang test" });
    await store.addPose({ tie_id: tie }, { data: ${JSON.stringify(seeded)}, caption: null });`);
  await go("/");
  await run(`[...document.querySelectorAll(".tie-title")].find((b) => b.textContent === "Hang test").click(); await calm(1500);
    $("#tie-visuals .visual-pose .photo-thumb").click(); await calm(800); $("#tie-pose-edit").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await calm(500); $("#pose-mode-rope").click(); await calm(300);`);
  check("a body in the air has Dangle in the Rope tab, at the end of the hint just before the hardpoint's chip; at rest, tapping it again says so; Undo puts the body back", await run(`
    const box = (id) => $(id).getBoundingClientRect();
    const [hint, dangle, chip] = [box("#pose-rope-hint"), box("#pose-hang"), box("#pose-hardpoint-link")];
    const shown = [!$("#pose-hang").hidden, $("#pose-hang").textContent, !!$("#pose-eraser svg"), $("#pose-eraser").textContent,
      hint.right <= dangle.left && dangle.right <= chip.left, Math.abs(dangle.top - chip.top) < 12];
    $("#pose-hang").click(); await calm(500);
    $("#pose-hang").click(); await calm(400);
    const said = $("#pose-rope-note").textContent;
    $("#pose-undo").click(); await calm(400);
    const undone = $("#pose-undo").disabled;
    $("#pose-redo").click(); await calm(400);
    return [shown, said, undone];`),
  [[true, "Dangle", true, "", true, true], "It's hanging as low as its lines allow.", true]);
  check("it swings the body under the ring, as one piece, saved with the pose", await run(`
    $("#pose-save").click();
    for (let i = 0; i < 100 && !/Pose saved|Couldn't/.test(${topDialog}.textContent); i++) await wait(100);
    const saved = (await ${tiePose}).data;
    // The ring is 40 cm to its left: the body went most of the way across, and came down a little.
    return [saved.shift[0] > 25, saved.lift < 130, saved.joints.l_hip];`),
  [true, true, [0, 0, 0]]);
}

/**
 * Wrap lays a turn of rope round the part tapped, undone as one; a chosen
 * rope's white dots move a point when dragged and choose it when tapped:
 * its layer, a point added beside it, Remove; and the eye makes the rope
 * see-through.
 * @param {{ tap: (fx: number, fy: number) => Promise<void>, drag: (fx0: number, fx1: number, fy0: number, fy1?: number) => Promise<void>, topDialog: string }} helpers
 */
async function wrapping({ tap, drag, topDialog }) {
  const tiePose = `(async () => {
    const tie = (await store.findTies({}))
      .ties.find((t) => t.title === "Wrap test");
    return (await store.listPoses({ tie_id: tie.id }))[0];
  })()`;
  const seeded = {
    v: 1, joints: {}, body: [0, 0, 0], lift: 99, shift: [0, 0], shape: [50, 50, 25, 184], camera: [0, 8, 380, 110, 0, 0],
    ring: null, bamboo: null, hashira: null, ropes: [],
  };
  await run(`$("#tie-close")?.click(); await calm(500);
    [...${topDialog}?.querySelectorAll("button") ?? []].find((b) => b.textContent === "Discard changes")?.click(); await calm(300);
    const tie = await store.saveTie(null, { tie_type: "floor", tie_date: "2026-10-06", title: "Wrap test" });
    await store.addPose({ tie_id: tie }, { data: ${JSON.stringify(seeded)}, caption: null });`);
  await go("/");
  await run(`[...document.querySelectorAll(".tie-title")].find((b) => b.textContent === "Wrap test").click(); await calm(1500);
    $("#tie-visuals .visual-pose .photo-thumb").click(); await calm(800); $("#tie-pose-edit").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await calm(500); $("#pose-mode-rope").click(); await calm(300);`);
  const count = `[$("#pose-wrap-count [aria-hidden]").textContent, $("#pose-wrap-count .visually-hidden").textContent]`;
  check("the Rope tab has Wrap top middle, between undo and the views, + over −; off, its turns greyed out; on, + makes it two turns and the help says what a tap does", await run(`
    const box = (id) => $(id).getBoundingClientRect();
    const [left, wrap, views, more, fewer] = [box(".pose-view-tools"), box(".pose-wrap-row"), box("#pose-view-choice"), box("#pose-wrap-more"), box("#pose-wrap-fewer")];
    const placed = [left.right < wrap.left && wrap.right < views.left, Math.abs(wrap.top - left.top) < 2,
      Math.abs((wrap.left - left.right) - (views.left - wrap.right)) < 3, more.bottom <= fewer.top && Math.abs(more.left - fewer.left) < 1];
    const off = [$("#pose-wrap").getAttribute("aria-pressed"), $("#pose-wrap-fewer").disabled, $("#pose-wrap-more").disabled, ${count}];
    $("#pose-wrap").click(); await calm(200);
    $("#pose-wrap-more").click(); await calm(200);
    return [placed, off, $("#pose-wrap").getAttribute("aria-pressed"), ${count}, $("#pose-rope-hint").textContent];`),
  [[true, true, true, true], ["false", true, true, ["1", "1 turn"]], "true", ["2", "2 turns"], "Wrap: tap an arm, a leg or the body to lay a turn of rope round it there."]);
  await tap(0.5, 0.42);
  check("a tap on the chest lays two turns round it, twenty-five points; Undo takes the whole wrap back", await run(`
    const laid = $("#pose-laying-count").textContent;
    $("#pose-undo").click(); await calm(300);
    return [laid, $("#pose-laying-count").textContent];`),
  ["Laying rope · 25 points", "Laying rope · 0 points"]);
  await run(`$("#pose-wrap-fewer").click(); await calm(200);`);
  await tap(0.5, 0.42);
  check("while laying, the point row is the last point laid's: its layer changes there, and ‹ › and the +s wait for the rope to be chosen", await run(`
    const row = [!!$("#pose-point-row"), $("#pose-point-dot").getAttribute("aria-label"), $("#pose-point-layer").getAttribute("aria-label"),
      ["prev", "next", "before", "after"].map((b) => $("#pose-point-" + b).disabled)];
    $("#pose-point-forward").click(); await calm(200);
    const up = $("#pose-point-layer").getAttribute("aria-label");
    $("#pose-point-back").click(); await calm(200);
    const back = $("#pose-point-layer").getAttribute("aria-label");
    // Below 0, pressed into the body, down to −2.
    for (let i = 0; i < 3; i++) { $("#pose-point-back").click(); await calm(200); }
    const pressed = [$("#pose-point-layer").getAttribute("aria-label"), $("#pose-point-back").disabled];
    for (let i = 0; i < 2; i++) { $("#pose-point-forward").click(); await calm(200); }
    return [row, up, back, pressed, $("#pose-point-layer").getAttribute("aria-label"), $("#pose-laying-count").textContent];`),
  [[true, "Point 13, the last laid", "Layer 0", [true, true, true, true]], "Layer 1", "Layer 0", ["Layer −2", true], "Layer 0", "Laying rope · 13 points"]);
  check("one turn is thirteen points, back to where it began, all round the chest; finished, it's a rope", await run(`
    const laid = $("#pose-laying-count").textContent;
    $("#pose-finish-rope").click(); await calm(300);
    $("#pose-wrap").click(); await calm(200);
    return [laid, $("#pose-laying-bar").hidden, $("#pose-wrap").getAttribute("aria-pressed")];`),
  ["Laying rope · 13 points", true, "false"]);
  // Tapping it where it began chooses it; its dots show, and the help says what they do.
  await tap(0.5, 0.42);
  check("chosen, the help says what its dots do, and Wrap is put away", await run(`
    return [$("#pose-rope-hint").textContent, $("#pose-wrap").closest(".pose-wrap-row").hidden];`),
  ["Drag a dot to move its point, or tap it to choose it (it turns white; ‹ › choose the next). Cinch and Add rope start from the white point, or the black × if none is chosen.", true]);
  check("with no point chosen, the point row is there, greyed out: a tap on one of its buttons says to select a point first, and does nothing else", await run(`
    const row = $("#pose-point-row");
    const greyed = ["back", "forward", "before", "prev", "next", "after", "remove"].map((b) => $("#pose-point-" + b).getAttribute("aria-disabled"));
    const before = [$("#pose-point-tip").hidden, row.classList.contains("unchosen"), $("#pose-point-layer").getAttribute("aria-label")];
    $("#pose-point-forward").click(); await calm(200);
    return [greyed, before, !$("#pose-point-tip").hidden, $("#pose-point-tip").textContent, $("#pose-point-layer").getAttribute("aria-label"), $("#pose-laying-bar").hidden];`),
  [["true", "true", "true", "true", "true", "true", "true"], [true, true, "Layer –"], true, "Select a point first", "Layer –", true]);
  /** The layer as the row shows it: "Layer 2", or "L2" where it's narrow. */
  const layerShown = `[...$("#pose-point-layer").children].filter((c) => getComputedStyle(c).display !== "none").map((c) => c.textContent)`;
  check("the spot Cinch and Add rope start from is a small black ×, no dot or circle round it; the row reads +‹ ‹ ● › +› round the white dot, with Layer in full, and fits", await run(`
    const spot = $("#pose-spot");
    const box = spot?.getBBox();
    const parts = spot ? [...spot.children].map((c) => c.tagName) : [];
    const order = [...$("#pose-point-row .pose-point-add").children].map((c) => c.id);
    const fits = () => { const r = $("#pose-point-row"); return r.scrollWidth <= r.clientWidth + 1; };
    return [!!spot, parts, box && box.height <= 12 && box.width <= 12, getComputedStyle(spot?.querySelector("path")).stroke, order,
      getComputedStyle($("#pose-point-dot")).backgroundColor, ${layerShown}, fits()];`),
  [true, ["path", "path"], true, "rgb(34, 34, 34)", ["pose-point-before", "pose-point-prev", "pose-point-dot", "pose-point-next", "pose-point-after"],
    "rgb(255, 255, 255)", ["Layer –"], true]);
  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
  check("…and on a 320px phone it fits, Layer shortened to L", await run(`
    await calm(400);
    const r = $("#pose-point-row");
    const inside = [...r.querySelectorAll("button")].every((b) => b.getBoundingClientRect().right <= r.getBoundingClientRect().right + 0.5);
    return [${layerShown}, r.scrollWidth <= r.clientWidth + 1, inside];`),
  [["L–"], true, true]);
  await send("Emulation.clearDeviceMetricsOverride");
  await run(`await calm(400);`);
  // Its first point's dot is under the same spot: tapped, the point's chosen.
  await tap(0.5, 0.42);
  check("a dot tapped chooses its point: its row no longer greyed (Layer 0, Send backward taking it below, nothing before the rope's first point), and a plain black › on the view, no taller than a medium rope there, where a point would go", await run(`
    const mark = $("#pose-beside-after");
    return [$("#pose-point-layer")?.getAttribute("aria-label"), $("#pose-point-row").classList.contains("unchosen"), $("#pose-point-back")?.hasAttribute("aria-disabled"),
      $("#pose-point-back")?.disabled, $("#pose-point-before")?.disabled, $("#pose-point-after")?.disabled,
      !!mark, !!$("#pose-beside-before"), mark ? [...mark.children].map((c) => c.tagName) : null, mark?.getBBox().height <= 12, !!$("#pose-rope-options").children.length];`),
  ["Layer 0", false, false, false, true, false, true, false, ["path", "path"], true, true]);
  check("‹ and › choose the point before and after along the rope (none before the first), the white dot saying which", await run(`
    const first = [$("#pose-point-dot").getAttribute("aria-label"), $("#pose-point-prev").disabled, $("#pose-point-next").disabled];
    $("#pose-point-next").click(); await calm(300);
    const second = [$("#pose-point-dot").getAttribute("aria-label"), $("#pose-point-prev").disabled];
    $("#pose-point-prev").click(); await calm(300);
    return [first, second, $("#pose-point-dot").getAttribute("aria-label")];`),
  [["Point 1 of 13", true, false], ["Point 2 of 13", false], "Point 1 of 13"]);
  check("Bring forward puts it a layer out, shown by its dot; a point added after it is chosen, at its layer; Remove takes that one out", await run(`
    $("#pose-point-forward").click(); await calm(300);
    const forward = [$("#pose-point-layer").getAttribute("aria-label"), $("#pose-point-back").disabled, document.querySelectorAll("#pose-beside .pose-layer-mark").length];
    $("#pose-point-after").click(); await calm(300);
    const added = [$("#pose-point-layer").getAttribute("aria-label"), document.querySelectorAll("#pose-beside .pose-layer-mark").length, !!$("#pose-beside-before"),
      $("#pose-point-dot").getAttribute("aria-label")];
    $("#pose-point-remove").click(); await calm(300);
    return [forward, added, $("#pose-rope-note").textContent, $("#pose-point-row").classList.contains("unchosen")];`),
  [["Layer 1", false, 1], ["Layer 1", 2, true, "Point 2 of 14"], "Point taken out.", true]);
  check("the eye makes the whole rope see-through, and solid again; a see-through rope can still be chosen", await run(`
    $("#pose-rope-see-through").click(); await calm(300);
    const on = [$("#pose-rope-see-through").getAttribute("aria-pressed"), $("#pose-rope-see-through").title];
    $("#pose-rope-see-through").click(); await calm(300);
    const off = $("#pose-rope-see-through").getAttribute("aria-pressed");
    $("#pose-rope-see-through").click(); await calm(300);
    return [on, off];`),
  [["true", "See-through: tap to make it solid"], "false"]);
  check("Delete rope takes the whole rope away, saying so; Undo brings it back", await run(`
    $("#pose-rope-delete").click(); await calm(300);
    const gone = [$("#pose-rope-note").textContent, $("#pose-rope-options").children.length];
    $("#pose-undo").click(); await calm(300);
    return [gone, $("#pose-redo").disabled];`),
  [["Rope deleted.", 0], false]);
  // Undone, it's not chosen: tapping it chooses it again.
  await tap(0.5, 0.42);
  // Chosen again and taken out: the first point goes, as before.
  await tap(0.5, 0.42);
  check("its first point chosen again and removed: it says so, and the rope stays chosen", await run(`
    const chosenRow = !!$("#pose-point-row");
    $("#pose-point-remove").click(); await calm(300);
    return [chosenRow, $("#pose-rope-note").textContent, !$("#pose-rope-options").hidden && !!$("#pose-rope-options").children.length];`),
  [true, "Point taken out.", true]);
  // Its last point is still there: dragged down the body, it moves.
  await drag(0.5, 0.5, 0.42, 0.52);
  check("a white dot dragged moves its point over the skin, as one change, saved with the pose", await run(`
    $("#pose-save").click();
    for (let i = 0; i < 100 && !/Pose saved|Couldn't/.test(${topDialog}.textContent); i++) await wait(100);
    const [rope] = (await ${tiePose}).data.ropes;
    const [first, last] = [rope.p[0], rope.p[rope.p.length - 1]];
    // Twelve points left, every one on the trunk; the last no longer where the wrap ended (level with its start); see-through; locked, as a new rope is.
    return [rope.p.length, rope.p.every((p) => ["chest", "spine", "pelvis"].includes(p[0])), last[0] !== "chest" || Math.abs(last[2] - first[2]) > 30, rope.t, rope.f];`),
  [12, true, true, true, true]);
  check("the poser's ropes follow the skin: a point tapped on the waist bent forward is drawn where it was tapped", await run(`
    const { followsSkin, makeSkeleton, posed, ropePoint, toBone, onBone } = await import("/js/pose-skeleton.js");
    const { newPose, bonePoint } = await import("/js/pose-format.js");
    const skeleton = makeSkeleton();
    const start = newPose();
    const pose = { ...start, joints: { ...start.joints, spine: [-55, 0, 0] } };
    posed(skeleton, pose);
    const tapped = onBone(skeleton, "spine", [0, 4, 14]);
    const point = bonePoint("spine", toBone(skeleton, "spine", tapped));
    return [followsSkin(), ropePoint(skeleton, point, pose).distanceTo(tapped) < 0.15];`),
  [true, true]);
}

/**
 * The poser opened on its own (the nav's button): Save pose and Add to
 * visuals ask where ("Add pose to…"), on a tie there already or a new one,
 * and the one chosen last comes first next time. Uses "Collision test",
 * made through the store by collisions().
 * @param {{ topDialog: string }} helpers
 */
async function standalone({ topDialog }) {
  const onTie = (/** @type {string} */ title, /** @type {string} */ what) => `(async () => {
    const tie = (await store.findTies({}))
      .ties.find((t) => t.title === "${title}");
    return tie ? store["${what === "media" ? "listMedia" : "listPoses"}"]({ tie_id: tie.id }) : null;
  })()`;
  const waitFor = (/** @type {string} */ expr) => `for (let i = 0; i < 100 && !(${expr}); i++) await wait(100);`;
  const rows = `[...document.querySelectorAll("#add-to-list .add-to-row")]`;
  const row = (/** @type {string} */ title) => `${rows}.find((r) => r.querySelector(".item-title").textContent === "${title}")`;
  const buttonIn = `(label) => [...${topDialog}.querySelectorAll("button")].find((b) => b.textContent === label)`;

  // "Collision test"'s form is still open from collisions(): the nav's
  // poser is opened from the view, with nothing over it.
  await run(`$("#tie-close")?.click(); await calm(500); (${buttonIn})("Discard changes")?.click(); await calm(300);`);
  check("the nav's poser: Save pose asks where, in one sheet: the poser's icon, one search, All chosen, Recent with each kind's tab icon, and + Tie, + Plan, + Workshop", await run(`
    $("#nav-poser").click();
    ${waitFor(`document.querySelector("dialog.pose-editor[open]")`)}
    await calm(500);
    $("#pose-save").click();
    ${waitFor(row("Collision test"))}
    const tie = ${row("Collision test")};
    return [$("#add-to-heading").textContent, !!$(".add-to-head .pose-icon"), $("#add-to-search").placeholder,
      ["all", "tie", "plan", "workshop"].map((k) => [$("#add-to-filter-" + k).textContent, $("#add-to-filter-" + k).getAttribute("aria-pressed")]),
      $("#add-to-list-label").textContent, !!tie.querySelector("svg"), tie.querySelector(".badge").textContent,
      $("#add-to-new-label").textContent,
      [...document.querySelectorAll("#add-to-new .add-to-make")].map((b) => [b.textContent, !!b.querySelector("svg")]),
      // + Workshop has the most room, its label clear of its edges.
      (() => { const [t, , w] = [...document.querySelectorAll("#add-to-new .add-to-make")].map((b) => b.getBoundingClientRect().width); return w > t; })(),
      [...document.querySelectorAll("#add-to-new .add-to-make")].every((b) => b.scrollWidth <= b.clientWidth), leakyFields()];`),
  ["Add pose to…", true, "Search ties, plans, workshops",
    [["All", "true"], ["Ties", "false"], ["Plans", "false"], ["Workshops", "false"]],
    "Recent", true, "Tie", "Create new", [["+Tie", true], ["+Plan", true], ["+Workshop", true]], true, true, []]);

  const posesBefore = (await run(`return await ${onTie("Collision test", "poses")};`)).length;
  check("nothing's said while choosing; choosing a tie saves the pose on it at once, the poser staying open", await run(`
    const asking = $("#pose-message").textContent;
    ${row("Collision test")}.click();
    ${waitFor(`$("#pose-message").textContent.startsWith("Pose")`)}
    return [asking, $("#pose-message").textContent, !!document.querySelector("dialog.pose-editor[open]"), !document.querySelector(".add-to-sheet"),
      (await ${onTie("Collision test", "poses")}).length];`),
  ["", "Pose added to tie “Collision test”.", true, true, posesBefore + 1]);

  check("Add to visuals asks too, the tie chosen last first; choosing it adds a picture of the pose as a photo", await run(`
    $("#pose-add-visual").click();
    ${waitFor(`${rows}.length`)}
    const first = ${rows}[0].querySelector(".item-title").textContent;
    ${rows}[0].click();
    ${waitFor(`$("#pose-message").textContent.startsWith("Picture")`)}
    return [first, $("#pose-message").textContent, (await ${onTie("Collision test", "media")}).length];`),
  ["Collision test", "Picture added to tie “Collision test”.", 1]);

  check("…and both kept, Close doesn't ask", await run(`
    $("#pose-cancel").click(); await calm(500);
    return !!document.querySelector("dialog.pose-editor[open]");`), false);

  check("typing a name nothing has offers to make one called that, of each kind; a chip offers only its own", await run(`
    $("#nav-poser").click();
    ${waitFor(`document.querySelector("dialog.pose-editor[open]")`)}
    await calm(500);
    $("#pose-save").click();
    ${waitFor(`${rows}.length`)}
    const search = $("#add-to-search");
    search.value = "Hip harness"; search.dispatchEvent(new Event("input")); await calm(600);
    const all = [$("#add-to-new-label").textContent, [...document.querySelectorAll("#add-to-new .add-to-make")].map((b) => b.textContent),
      $("#add-to-message").textContent];
    $("#add-to-filter-workshop").click(); await wait(100);
    const one = [...document.querySelectorAll("#add-to-new .add-to-make")].map((b) => b.textContent);
    $("#add-to-filter-all").click(); await wait(100);
    return [all, one];`),
  [["Create “Hip harness” as a new…", ["+Tie", "+Plan", "+Workshop"], "Nothing matches."], ["+Workshop"]]);

  check("+ Tie opens the tie form over the poser: named, the pose in its visuals, and Not saved yet at the top", await run(`
    $("#add-to-new-tie").click();
    ${waitFor(`document.querySelector("#tie-visuals .visual-pose")`)}
    return [$("#tie-title").value, document.querySelectorAll("#tie-visuals .visual-pose").length, $("#tie-form").firstElementChild.className,
      $("#tie-form-unsaved").textContent, !!document.querySelector("dialog.pose-editor[open]")];`),
  ["Hip harness", 1, "unsaved-bar", "Not saved yet. Save this tie to keep the pose.", true]);

  check("closing it asks first, even with nothing else changed", await run(`
    $("#tie-close").click(); await calm(400);
    const asked = [${topDialog}.querySelector("h2").textContent, !!(${buttonIn})("Discard tie")];
    (${buttonIn})("Keep editing").click(); await calm(300);
    return [...asked, !!$("#tie-form")];`), ["Discard this new tie?", true, true]);

  check("saving it saves the pose with it, back in the poser; next time the new tie is first", await run(`
    set("#tie-tie_type", "floor");
    $("#tie-save").click();
    ${waitFor(`!document.querySelector("#tie-form") && $("#pose-message").textContent`)}
    const said = $("#pose-message").textContent;
    const poses = (await ${onTie("Hip harness", "poses")})?.length;
    $("#pose-save").click();
    ${waitFor(`${rows}.length`)}
    const first = ${rows}[0].querySelector(".item-title").textContent;
    // A phone's screen, short: the sheet fits it, the list scrolling under
    // the new ones' bar, pinned to the bottom; ✕ top right closes it.
    const sheet = $(".add-to-sheet"), box = sheet.getBoundingClientRect(), foot = $("#add-to-foot").getBoundingClientRect();
    const close = $("#add-to-close").getBoundingClientRect(), head = $(".add-to-head").getBoundingClientRect();
    const scroll = $("#add-to-scroll");
    // Filtered to few, it stays where it was, as tall.
    $("#add-to-filter-workshop").click(); await calm(200);
    const filtered = sheet.getBoundingClientRect();
    $("#add-to-filter-all").click(); await calm(200);
    const layout = [Math.abs(box.height - (innerHeight - 32)) < 2, filtered.top === box.top && filtered.height === box.height,
      Math.abs(box.bottom - foot.bottom) < 2, getComputedStyle($("#add-to-foot")).position,
      getComputedStyle(scroll).overflowY, Math.abs(head.right - close.right) < 2, !!$(".add-to-sheet .dialog-cancel"),
      $("#add-to-close").getAttribute("aria-label")];
    $("#add-to-close").click(); await calm(300);
    const closed = !document.querySelector(".add-to-sheet");
    $("#pose-cancel").click(); await calm(500);
    return [said, poses, first, layout, closed, !!document.querySelector("dialog.pose-editor[open]")];`),
  ["Saved on the new tie.", 1, "Hip harness", [true, true, true, "sticky", "auto", true, false, "Close"], true, false]);

  check("+ Plan from Add to visuals opens the plan form over the poser: named, the picture in its visuals, Not saved yet", await run(`
    $("#nav-poser").click();
    ${waitFor(`document.querySelector("dialog.pose-editor[open]")`)}
    await calm(500);
    $("#pose-add-visual").click();
    ${waitFor(`${rows}.length`)}
    const search = $("#add-to-search");
    search.value = "Ladder plan"; search.dispatchEvent(new Event("input")); await calm(600);
    $("#add-to-new-plan").click();
    ${waitFor(`document.querySelector("#plan-visuals .visual-photo")`)}
    return [$("#plan-title").value, document.querySelectorAll("#plan-visuals .visual-photo").length,
      $("#plan-form-unsaved").textContent, !!document.querySelector("dialog.pose-editor[open]"), location.pathname];`),
  ["Ladder plan", 1, "Not saved yet. Save this plan to keep the picture of the pose.", true, "/"]);

  check("saving it saves the picture with it, back in the poser, still open", await run(`
    $("#plan-save").click();
    ${waitFor(`!document.querySelector("#plan-dialog") && $("#pose-message").textContent`)}
    const said = $("#pose-message").textContent;
    const plan = (await store.listItems("plans", "false")).find((p) => p.title === "Ladder plan");
    const media = plan ? await store.listMedia({ plan_id: plan.id }) : null;
    const open = !!document.querySelector("dialog.pose-editor[open]");
    $("#pose-cancel").click(); await calm(500);
    return [said, media?.length, open, !!document.querySelector("dialog.pose-editor[open]")];`),
  ["Saved on the new plan.", 1, true, false]);
}

/**
 * A see-saw rope and a cinch, tapped on a pose made through the API (so
 * where its ropes are on the view is known): arms out to the sides under a
 * ring, a see-saw from wrist to wrist over it, and uplines from each elbow.
 * @param {{ tap: (fx: number, fy: number) => Promise<void>, slide: (id: string, value: number) => string, topDialog: string }} helpers
 */
async function ropes({ tap, slide, drag, topDialog }) {
  // Fixed waits here, not calm(): a tap on a rope picks from the view as
  // last drawn, and the waits give headless Chrome's slow 3D drawing time
  // to catch up (with calm() these steps sometimes tapped the old view).
  const RING = ["ring", 0, 0, 0];
  const joints = { l_shoulder: [0, 90, 0], r_shoulder: [0, 90, 0] };
  const seeded = {
    v: 1, joints, body: [0, 0, 0], lift: 99, shift: [0, 0], camera: [0, 8, 380, 150, 0, 0], ring: [0, 250, 0], bamboo: null, hashira: null,
    ropes: [
      { c: "red", w: 3, p: [["l_wrist", 0, -80, 0], RING, ["r_wrist", 0, -80, 0]], s: true },
      { c: "blue", w: 3, p: [["l_elbow", 0, 0, 0], RING] },
      { c: "green", w: 3, p: [["r_elbow", 0, 0, 0], RING] },
    ],
  };
  const tiePose = `(async () => {
    const tie = (await store.findTies({}))
      .ties.find((t) => t.title === "Rope test");
    return (await store.listPoses({ tie_id: tie.id }))[0];
  })()`;
  await run(`
    const tie = await store.saveTie(null, { tie_type: "suspension", tie_date: "2026-10-02", title: "Rope test" });
    await store.addPose({ tie_id: tie }, { data: ${JSON.stringify(seeded)}, caption: null });`);
  // As stored, every joint listed.
  const stored = await run(`return (await ${tiePose}).data;`);
  await go("/");
  // Where a spot on a rope is on the view, as fractions of its width and
  // height: the pose posed as the view poses it, through its camera.
  const spot = async (data, rope, segment, t) => run(`
    const three = await import("/js/vendor/three.js");
    const { makeSkeleton, posed } = await import("/js/pose-skeleton.js");
    const { ropeLine } = await import("/js/pose-cinch.js");
    // As the poser opens it: an older pose's shoulders turned as they turn now.
    const data = (await import("/js/pose-format.js")).readPose(${JSON.stringify(data)});
    const skeleton = makeSkeleton(); posed(skeleton, data);
    const line = ropeLine(skeleton, data, ${rope});
    const point = line[${segment}].clone().lerp(line[${segment + 1}], ${t});
    const r = $("#pose-view").getBoundingClientRect();
    const camera = new three.PerspectiveCamera(38, r.width / r.height, 5, 5000);
    const [yaw, pitch, distance, height, tx, tz] = data.camera;
    const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
    camera.position.set(tx + Math.sin(y) * Math.cos(p) * distance, height + Math.sin(p) * distance, tz + Math.cos(y) * Math.cos(p) * distance);
    camera.lookAt(tx, height, tz);
    camera.updateMatrixWorld();
    const at = point.project(camera);
    return [(at.x + 1) / 2, (1 - at.y) / 2];`);
  /** Where a spot on a rope is drawn, as fractions of the view (a tie-on dot's place). */
  const tiedSpot = async (data, point) => run(`
    const three = await import("/js/vendor/three.js");
    const { makeSkeleton, posed } = await import("/js/pose-skeleton.js");
    const { spotPoint } = await import("/js/pose-cinch.js");
    const data = (await import("/js/pose-format.js")).readPose(${JSON.stringify(data)});
    const skeleton = makeSkeleton(); posed(skeleton, data);
    const point = spotPoint(skeleton, data, ${JSON.stringify(point)});
    const r = $("#pose-view").getBoundingClientRect();
    const camera = new three.PerspectiveCamera(38, r.width / r.height, 5, 5000);
    const [yaw, pitch, distance, height, tx, tz] = data.camera;
    const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
    camera.position.set(tx + Math.sin(y) * Math.cos(p) * distance, height + Math.sin(p) * distance, tz + Math.cos(y) * Math.cos(p) * distance);
    camera.lookAt(tx, height, tz);
    camera.updateMatrixWorld();
    const at = point.project(camera);
    return [(at.x + 1) / 2, (1 - at.y) / 2];`);
  const tapRope = async (data, rope, segment, t) => {
    await sleep(300);
    // The view changes size as the panel below it does: wait for it to settle.
    await run(`let last = ""; for (let i = 0; i < 30; i++) {
      const r = $("#pose-view").getBoundingClientRect(), now = r.width + "x" + r.height;
      if (now === last) break; last = now; await wait(120); }`);
    const [fx, fy] = await spot(data, rope, segment, t);
    await tap(fx, fy);
  };
  const editPose = `$("#tie-pose-edit").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await wait(500);`;
  // The viewer may still say "Pose saved." from the last save: wait for
  // this one's "Saving…" first, then for it to finish.
  const savePose = `$("#pose-save").click();
    for (let i = 0; i < 50 && !/Saving/.test(${topDialog}.textContent); i++) await wait(50);
    for (let i = 0; i < 100 && !/Pose saved|Couldn't/.test(${topDialog}.textContent); i++) await wait(100);`;

  await run(`[...document.querySelectorAll(".tie-title")].find((b) => b.textContent === "Rope test").click(); await wait(1500);
    $("#tie-visuals .visual-pose .photo-thumb").click(); await wait(800); ${editPose}
    $("#pose-mode-rope").click(); await wait(300);`);
  await tapRope(stored, 0, 0, 0.5);
  check("tapping a rope gives its own panel: Selected rope over its color, its name, the lock, the eye, Delete rope and ✕; Runs free (ticked: it's a see-saw) at the view's bottom right; then Cinch and Add rope side by side, and Start ◀ ▶ End (where the ring sits along it), not slack", await run(`
    const seesaw = $("#pose-seesaw");
    const actions = $("#pose-cinch-start").parentElement.getBoundingClientRect();
    const head = [...$(".pose-chosen-head").children].filter((c) => !c.hidden).map((c) => c.id);
    const view = $(".pose-frame").getBoundingClientRect(), box = seesaw.parentElement.getBoundingClientRect();
    return [$("#pose-chosen-label").textContent, /^Rope 1( – .+)?$/.test($("#pose-chosen-title").textContent), head, $("#pose-panel-rope .pose-rope-menus").hidden,
      seesaw.closest(".pose-view-foot") !== null && view.right - box.right < 16 && view.bottom - box.bottom < 16,
      seesaw?.checked, seesaw?.parentElement.textContent, seesaw?.parentElement.title,
      $("#pose-cinch-start").textContent, $("#pose-added-start").textContent, !!$("#pose-along-start"),
      Math.round($("#pose-cinch-start").getBoundingClientRect().left) === Math.round(actions.left),
      Math.round($("#pose-added-start").getBoundingClientRect().right) === Math.round(actions.right),
      $("#pose-rope-hint").textContent, $("#pose-view-hint").textContent, !!$("#pose-slack"),
      $("label[for=pose-seesaw-start]")?.textContent, Number($("#pose-seesaw-start")?.min) > 0, leakyFields()];`),
  ["Selected rope", true, ["pose-rope-color", "pose-chosen-title", "pose-rope-lock", "pose-rope-see-through", "pose-rope-delete", "pose-rope-letgo"], true, true, true, "Runs free",
    "Runs free over the ring: pulling one end moves the other", "Cinch", "Add rope", false, true, true,
    "Drag a dot to move its point, or tap it to choose it (it turns white; ‹ › choose the next). Cinch and Add rope start from the white point, or the black × if none is chosen.", "Tap anywhere else to let it go", false,
    "Start ◀ ▶ End", true, []]);
  check("the lock, left of the eye: open and plain on a rope saved without it; tapped, shut and yellow; again, open; Runs free stays as it was", await run(`
    const lock = () => $("#pose-rope-lock");
    const look = () => [lock().getAttribute("aria-pressed"), lock().querySelectorAll("path").length && lock().querySelector("path:nth-child(2)").getAttribute("d"),
      getComputedStyle(lock()).backgroundColor === getComputedStyle($("#pose-rope-see-through")).backgroundColor];
    const order = lock().nextElementSibling === $("#pose-rope-see-through");
    const open = look();
    lock().click(); await calm(300);
    const shut = [...look(), $("#pose-seesaw").disabled, $("#pose-seesaw").checked];
    lock().click(); await calm(300);
    return [order, open, shut, look()[0]];`),
  // Its background as the (plain) eye's while open; the pressed yellow while shut.
  [true, ["false", "M8 11V7a4 4 0 0 1 7.6-1.7", true], ["true", "M8 11V7a4 4 0 0 1 8 0v4", false, false, true], "false"]);
  await send("Emulation.setDeviceMetricsOverride", { width: 320, height: 640, deviceScaleFactor: 1, mobile: true });
  check("on a 320px phone the heading's color, name and buttons all fit on one line, none over another", await run(`
    await calm(400);
    const head = $(".pose-chosen-head").getBoundingClientRect();
    const boxes = [...$(".pose-chosen-head").children].filter((c) => !c.hidden).map((c) => c.getBoundingClientRect());
    const inside = boxes.every((b) => b.left >= head.left - 0.5 && b.right <= head.right + 0.5);
    const apart = boxes.every((a, i) => boxes.every((b, j) => i >= j || a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5));
    const row = (sel) => Math.round($(sel).getBoundingClientRect().top);
    return [inside, apart, document.documentElement.scrollWidth <= 320, row("#pose-rope-lock") === row("#pose-rope-letgo")];`),
  [true, true, true, true]);
  await send("Emulation.clearDeviceMetricsOverride");
  await run(`await calm(400);`);
  // The left upper arm, halfway along: where to tap to pose it.
  const upperArm = await run(`
    const three = await import("/js/vendor/three.js");
    const { makeSkeleton, posed, onBone } = await import("/js/pose-skeleton.js");
    const data = (await import("/js/pose-format.js")).readPose(${JSON.stringify(stored)});
    const skeleton = makeSkeleton(); posed(skeleton, data);
    $("#pose-mode-pose").click(); await wait(400);
    const point = onBone(skeleton, "l_shoulder", [0, -14, 0]);
    const r = $("#pose-view").getBoundingClientRect();
    const camera = new three.PerspectiveCamera(38, r.width / r.height, 5, 5000);
    const [yaw, pitch, distance, height] = data.camera;
    const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
    camera.position.set(Math.sin(y) * Math.cos(p) * distance, height + Math.sin(p) * distance, Math.cos(y) * Math.cos(p) * distance);
    camera.lookAt(0, height, 0);
    camera.updateMatrixWorld();
    const at = point.project(camera);
    return [(at.x + 1) / 2, (1 - at.y) / 2];`);
  await tap(upperArm[0], upperArm[1]);
  check("raising one arm of a see-saw lowers the other, as one change", await run(`
    const part = $("#pose-part").textContent;
    ${slide("pose-l_shoulder-0", 110)}
    ${savePose}
    const saved = (await ${tiePose}).data;
    return [part, saved.joints.l_shoulder[0], saved.joints.r_shoulder[0] < 90, saved.ropes[0].s];`), ["Left shoulder", 110, true, true]);

  const afterSeesaw = await run(`return (await ${tiePose}).data;`);
  await run(`${editPose} $("#pose-mode-rope").click(); await wait(300);`);
  await tapRope(afterSeesaw, 1, 0, 0.5);
  await run(`$("#pose-cinch-start").click(); await wait(200);`);
  const cinchHint = await run(`return $("#pose-rope-hint").textContent;`);
  await tapRope(afterSeesaw, 2, 0, 0.5);
  check("Cinch, another upline, then Finish ties a cinch, taut, with Move the body ticked; Finish with one point says what's missing", [cinchHint, await run(`
    const tapped = $("#pose-rope-hint").textContent;
    $("#pose-finish-rope").click(); await wait(300);
    const length = $("#pose-cinch-length");
    return [tapped, $("#pose-rope-note").textContent, length.value === length.max, Number(length.max) > 10, $("#pose-cinch-body").checked];`)],
  ["Cinch: 1 point. Tap uplines, ropes or the body to tie it through, then Finish.",
    ["Cinch: 2 points. Tap uplines, ropes or the body to tie it through, then Finish.", "Cinch tied. Shorten it to pull the upline aside.", true, true, true]]);
  check("a cinch chosen: Cinch pressed, Slide and Add rope dimmed, Move the body at the view's bottom right, its length in the box", await run(`
    return [$("#pose-cinch-start").getAttribute("aria-pressed"), $("#pose-added-start").disabled,
      $("#pose-cinch-body").closest(".pose-view-foot") !== null, $("#pose-cinch-length").closest(".pose-setting-box.active") !== null,
      $("label[for=pose-cinch-length]").textContent, $("#pose-rope-hint").textContent];`),
  ["true", true, true, true, "Length (cm)", "Shorten the cinch to pull the upline aside. Tap Cinch again when you're done."]);
  check("shortening it pulls the uplines together, and the arms with them; saved with the pose", await run(`
    const max = Number($("#pose-cinch-length").max);
    { const el = $("#pose-cinch-length"); el.value = String(max - 10); el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change")); await wait(500); }
    ${savePose}
    const saved = (await ${tiePose}).data;
    const cinch = saved.ropes[3];
    return [cinch.l === max - 10, cinch.p.map((p) => [p[0], p[1], p[2]]), "still" in cinch,
      saved.joints.l_shoulder.join() !== ${JSON.stringify(afterSeesaw.joints.l_shoulder.join())}];`),
  [true, [["rope", 1, 0], ["rope", 2, 0]], false, true]);

  // A second cinch, a bridge: the left upline, the right, the left again.
  const cinched = await run(`return (await ${tiePose}).data;`);
  await run(`${editPose} $("#pose-mode-rope").click(); await wait(300);`);
  await tapRope(cinched, 1, 0, 0.3);
  await run(`$("#pose-cinch-start").click(); await wait(200);`);
  await tapRope(cinched, 2, 0, 0.3);
  await tapRope(cinched, 1, 0, 0.15);
  check("a second cinch on the same uplines, through three points, back to the first", await run(`
    $("#pose-finish-rope").click(); await wait(300);
    ${savePose}
    const saved = (await ${tiePose}).data;
    return [saved.ropes.length, saved.ropes[4].p.map((p) => [p[0], p[1]]), saved.ropes[4].l > 0];`),
  [5, [["rope", 1], ["rope", 2], ["rope", 1]], true]);

  // A rope added to the right upline, out to the body; then slack on it.
  const bridged = await run(`return (await ${tiePose}).data;`);
  await run(`${editPose} $("#pose-mode-rope").click(); await wait(300);`);
  await tapRope(bridged, 2, 0, 0.7);
  await run(`$("#pose-added-start").click(); await wait(200);`);
  const addedHint = await run(`return [$("#pose-rope-hint").textContent, $("#pose-cancel-rope").disabled];`);
  await tap(0.5, 0.45);
  check("Add rope starts a rope at the dot, laid as any rope, ended with Finish", [addedHint, await run(`
    for (let i = 0; i < 50 && !$("#pose-rope-hint").textContent.includes("2 points"); i++) await wait(100);
    const laid = $("#pose-rope-hint").textContent;
    $("#pose-finish-rope").click(); await wait(300);
    return [laid, $("#pose-finish-rope").disabled];`)],
  [["Added rope: 1 point. Keep tapping, then Finish.", false], ["Added rope: 2 points. Keep tapping, then Finish.", true]]);
  // The right upline above its two bends (the cinches), toward the ring.
  await tapRope(bridged, 2, 2, 0.5);
  // An upline has a Length: 30 cm more lowers the arm it's tied to as far
  // as it goes, and the rest is slack.
  check("…an upline's Length raised lowers the arm on it, the rest slack, saved with the pose", await run(`
    if (!$("#pose-length") || $("#pose-slack")) return ["no length slider", $("#pose-rope-hint").textContent];
    const before = JSON.stringify((await ${tiePose}).data.joints);
    { const el = $("#pose-length"); el.value = String(Number(el.value) + 30); el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change")); await calm(200); }
    ${savePose}
    const saved = (await ${tiePose}).data;
    const slack = saved.ropes[2].k ?? 0;
    return [saved.ropes.length, saved.ropes[5].p[0].slice(0, 2), saved.ropes[5].p.length, slack > 0 && slack < 30, JSON.stringify(saved.joints) !== before];`),
  [6, ["rope", 2], 2, true, true]);

  // Where the added rope is tied on has a dot when it's chosen: dragged
  // along the upline, it slides there, as one change.
  const tied = await run(`return (await ${tiePose}).data;`);
  await run(`${editPose} $("#pose-mode-rope").click(); await wait(300);`);
  await tapRope(tied, 5, 0, 0.6);
  const [ax, ay] = await tiedSpot(tied, tied.ropes[5].p[0]);
  const from = tied.ropes[5].p[0][3], to = from < 500 ? from + 400 : from - 400;
  const [bx, by] = await tiedSpot(tied, ["rope", 2, 0, to]);
  await drag(ax, bx, ay, by);
  check("the added rope's tie-on dot dragged along the upline slides it there, still tied on, saved with the pose", await run(`
    ${savePose}
    const saved = (await ${tiePose}).data;
    return [saved.ropes.length, saved.ropes[5].p[0][0], saved.ropes[5].p[0][1], Math.abs(saved.ropes[5].p[0][3] - ${from}) > 200];`),
  [6, "rope", 2, true]);

  // On a bamboo in place of the ring (the uplines move to its middle).
  const onBamboo = setHardpoint(readPose(await run(`return (await ${tiePose}).data;`)), "bamboo");
  await run(`${editPose} $("#pose-mode-rope").click(); await wait(300); $("#pose-bamboo").click(); await wait(500);`);
  await sleep(300);
  // Above its three bends (the cinches), toward the bamboo.
  const [fx, fy] = await spot(onBamboo, 1, 3, 0.5);
  const across = await run(`return $("#pose-view").getBoundingClientRect().width;`);
  // A finger's width to one side of the upline, not on it.
  await tap(fx + 12 / across, fy);
  check("a tap beside an upline still chooses it; tied to a bamboo, it has Slide between Cinch and Add rope", await run(`
    const at = (id) => $(id).getBoundingClientRect();
    return [!!$("#pose-cinch-start"), $("#pose-along-start")?.textContent, $("#pose-along-start")?.parentElement === $("#pose-cinch-start")?.parentElement,
      at("#pose-cinch-start").right < at("#pose-along-start").left && at("#pose-along-start").right < at("#pose-added-start").left];`),
  [true, "Slide", true, true]);
  check("Slide puts its position in the box in place of the slack, sliding the upline along the bamboo; tapping Slide again ends it", await run(`
    $("#pose-along-start").click(); await wait(300);
    const labels = [...document.querySelectorAll("#pose-rope-options .pose-setting-box label")].map((l) => l.textContent);
    const pressed = $("#pose-along-start").getAttribute("aria-pressed");
    const range = [$("#pose-along-bamboo").min, $("#pose-along-bamboo").max];
    ${slide("pose-along-bamboo", -40)}
    $("#pose-along-bamboo-down").click(); await wait(200);
    const value = $("#pose-along-bamboo").value;
    $("#pose-along-start").click(); await wait(200);
    const back = [!!$("#pose-along-bamboo"), !!$("#pose-length")];
    ${savePose}
    const saved = (await ${tiePose}).data;
    return [labels, pressed, range, value, back, saved.ropes[1].p.at(-1), saved.ropes[2].p.at(-1), saved.ropes[3].l > 0];`),
  [["Position (cm)"], "true", ["-76", "76"], "-41", [false, true], ["bamboo", -410, 0, 0], ["bamboo", 0, 0, 0], true]);
}

/**
 * Ropes round the body only (no hardpoint): two wraps across the front,
 * one over the chest and one over the belly. Each has a Length (two
 * points); cinched together from the first, Move the body bends the trunk
 * to bring them closer.
 * @param {{ tap: (fx: number, fy: number) => Promise<void>, topDialog: string }} helpers
 */
async function bodyCinch({ tap, topDialog }) {
  const base = {
    v: 1, joints: {}, body: [0, 0, 0], lift: 99, shift: [0, 0], camera: [0, 8, 380, 110, 0, 0], ring: null, bamboo: null, hashira: null, ropes: [],
  };
  // Each wrap straight across, 30 cm in front of its bone (toward the
  // camera): a straight line across the front of the body would be inside
  // it, so the view would show the body over it.
  const seeded = await run(`
    const { makeSkeleton, posed, onBone, toBone } = await import("/js/pose-skeleton.js");
    const { readPose } = await import("/js/pose-format.js");
    const data = readPose(${JSON.stringify(base)});
    const skeleton = makeSkeleton(); posed(skeleton, data);
    const wrap = (bone, c) => {
      const at = onBone(skeleton, bone);
      const side = (dx) => [bone, ...toBone(skeleton, bone, at.clone().set(at.x + dx, at.y, at.z + 30))];
      return { c, w: 3, p: [side(-15), side(15)] };
    };
    // With its shape, so the poser opens it as it is (one without is an older pose, its ropes moved).
    return { ...${JSON.stringify(base)}, shape: data.shape, ropes: [wrap("chest", "red"), wrap("spine", "blue")] };`);
  const tiePose = `(async () => {
    const tie = (await store.findTies({}))
      .ties.find((t) => t.title === "Body cinch test");
    return (await store.listPoses({ tie_id: tie.id }))[0];
  })()`;
  await run(`
    const tie = await store.saveTie(null, { tie_type: "floor", tie_date: "2026-10-04", title: "Body cinch test" });
    await store.addPose({ tie_id: tie }, { data: ${JSON.stringify(seeded)}, caption: null });`);
  const stored = await run(`return (await ${tiePose}).data;`);
  await go("/");
  await run(`[...document.querySelectorAll(".tie-title")].find((b) => b.textContent === "Body cinch test").click(); await wait(1500);
    $("#tie-visuals .visual-pose .photo-thumb").click(); await wait(800); $("#tie-pose-edit").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await wait(500); $("#pose-mode-rope").click(); await wait(300);`);
  /** Taps a rope halfway along, where the view shows it. @param {number} rope */
  const tapRope = async (rope) => {
    await sleep(300);
    const [fx, fy] = await run(`
      let last = ""; for (let i = 0; i < 30; i++) {
        const r = $("#pose-view").getBoundingClientRect(), now = r.width + "x" + r.height;
        if (now === last) break; last = now; await wait(120); }
      const three = await import("/js/vendor/three.js");
      const { makeSkeleton, posed } = await import("/js/pose-skeleton.js");
      const { ropeLine } = await import("/js/pose-cinch.js");
      const data = (await import("/js/pose-format.js")).readPose(${JSON.stringify(stored)});
      const skeleton = makeSkeleton(); posed(skeleton, data);
      const line = ropeLine(skeleton, data, ${rope});
      const point = line[0].clone().lerp(line[1], 0.5);
      const r = $("#pose-view").getBoundingClientRect();
      const camera = new three.PerspectiveCamera(38, r.width / r.height, 5, 5000);
      const [yaw, pitch, distance, height] = data.camera;
      const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
      camera.position.set(Math.sin(y) * Math.cos(p) * distance, height + Math.sin(p) * distance, Math.cos(y) * Math.cos(p) * distance);
      camera.lookAt(0, height, 0);
      camera.updateMatrixWorld();
      const at = point.project(camera);
      return [(at.x + 1) / 2, (1 - at.y) / 2];`);
    await tap(fx, fy);
  };
  await tapRope(0);
  check("a rope round the body, with no upline anywhere, has Cinch as well as Add rope, and a Length from 0 to twice its own", await run(`
    const length = $("#pose-length");
    return [/^Rope [0-9]+ – /.test($("#pose-chosen-title")?.textContent ?? ""), $("#pose-cinch-start")?.textContent, $("#pose-added-start")?.textContent,
      !!$("#pose-slack"), length?.min, Number(length?.max) === 2 * Number(length?.value), Number(length?.value) > 20];`),
  [true, "Cinch", "Add rope", false, "0", true, true]);
  check("raising its Length gives it slack, the body staying put", await run(`
    const el = $("#pose-length"), was = Number(el.value);
    el.value = String(was + 25); el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change")); await wait(400);
    return [Number($("#pose-length").value) === was + 25, $("#pose-length").max === String(2 * was)];`),
  [true, true]);
  // Back to taut.
  await run(`{ const el = $("#pose-length"); el.value = String(Number(el.max) / 2); el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change")); await wait(400); }`);
  await run(`$("#pose-cinch-start").click(); await wait(200);`);
  await tapRope(1);
  check("Cinch to the other wrap ties it, with Move the body ticked, to draw them together", await run(`
    $("#pose-finish-rope").click(); await wait(300);
    const length = $("#pose-cinch-length");
    return [$("#pose-rope-note").textContent, $("#pose-cinch-body")?.checked, length?.value === length?.max, $("#pose-rope-hint").textContent];`),
  ["Cinch tied. Shorten it to draw them together.", true, true,
    "Shorten the cinch to draw them together. Tap Cinch again when you're done."]);
  check("shortening it bends the body to bring the wraps together, and is saved with the pose; the body's place stays", await run(`
    const max = Number($("#pose-cinch-length").max);
    { const el = $("#pose-cinch-length"); el.value = String(Math.floor(max / 2)); el.dispatchEvent(new Event("input")); el.dispatchEvent(new Event("change")); await wait(500); }
    $("#pose-save").click();
    for (let i = 0; i < 100 && !/Pose saved|Couldn't/.test(${topDialog}.textContent); i++) await wait(100);
    const saved = (await ${tiePose}).data;
    const cinch = saved.ropes[2];
    const bent = ["spine", "chest"].some((j) => (saved.joints[j] ?? [0, 0, 0]).some((a) => a !== 0));
    return [cinch?.l === Math.floor(max / 2), cinch?.p.map((p) => [p[0], p[1], p[2]]), JSON.stringify(saved.body), saved.lift, bent];`),
  [true, [["rope", 0, 0], ["rope", 1, 0]], "[0,0,0]", 99, true]);
}

/**
 * Two ropes laid at once: the thickness popover's second row, each
 * thickness as a double line; each tap lays a point on both, side by side.
 * @param {{ tap: (fx: number, fy: number) => Promise<void>, topDialog: string }} helpers
 */
async function doubledRopes({ tap, topDialog }) {
  const base = {
    v: 1, joints: {}, body: [0, 0, 0], lift: 99, shift: [0, 0], camera: [0, 8, 380, 110, 0, 0], ring: null, bamboo: null, hashira: null, ropes: [],
  };
  const seeded = await run(`
    const { readPose } = await import("/js/pose-format.js");
    return { ...${JSON.stringify(base)}, shape: readPose(${JSON.stringify(base)}).shape };`);
  const tiePose = `(async () => {
    const tie = (await store.findTies({})).ties.find((t) => t.title === "Two ropes test");
    return (await store.listPoses({ tie_id: tie.id }))[0];
  })()`;
  await run(`
    const tie = await store.saveTie(null, { tie_type: "floor", tie_date: "2026-10-05", title: "Two ropes test" });
    await store.addPose({ tie_id: tie }, { data: ${JSON.stringify(seeded)}, caption: null });`);
  await go("/");
  await run(`[...document.querySelectorAll(".tie-title")].find((b) => b.textContent === "Two ropes test").click(); await wait(1500);
    $("#tie-visuals .visual-pose .photo-thumb").click(); await wait(800); $("#tie-pose-edit").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await wait(500); $("#pose-mode-rope").click(); await wait(300);`);
  check("the rope thickness popover has a second row, each thickness as a double line", await run(`
    $("#pose-width").click(); await calm(200);
    const rows = [...document.querySelectorAll("#pose-widths .pose-pop-row")];
    return [rows.length, rows.map((r) => [...r.children].map((b) => b.id)),
      [...rows[1].querySelectorAll(".width-double")].map((d) => d.querySelectorAll(".width-sample").length),
      $("#pose-width-2-double").getAttribute("aria-label")];`),
  [2, [["pose-width-1", "pose-width-2", "pose-width-3"], ["pose-width-1-double", "pose-width-2-double", "pose-width-3-double"]],
    [2, 2, 2], "Two medium ropes at once"]);
  check("choosing one closes it; the button then shows a double line, the choice pressed, and Wrap is put away", await run(`
    $("#pose-width-2-double").click(); await calm(200);
    return [$("#pose-widths").hidden, [...$("#pose-width").querySelectorAll(".width-sample")].filter((e) => !e.hidden).length,
      $("#pose-width-2-double").getAttribute("aria-pressed"), $("#pose-width-2").getAttribute("aria-pressed"), document.querySelector(".pose-wrap-row").hidden];`),
  [true, 2, "true", "false", true]);
  // Down the front of the body: the chest, the spine and the pelvis, where the view shows them.
  const spots = await run(`
    let last = ""; for (let i = 0; i < 30; i++) {
      const r = $("#pose-view").getBoundingClientRect(), now = r.width + "x" + r.height;
      if (now === last) break; last = now; await wait(120); }
    const three = await import("/js/vendor/three.js");
    const { makeSkeleton, posed, onBone } = await import("/js/pose-skeleton.js");
    const { readPose } = await import("/js/pose-format.js");
    const data = readPose(${JSON.stringify(seeded)});
    const skeleton = makeSkeleton(); posed(skeleton, data);
    const r = $("#pose-view").getBoundingClientRect();
    const camera = new three.PerspectiveCamera(38, r.width / r.height, 5, 5000);
    const [yaw, pitch, distance, height, tx, tz] = data.camera;
    const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
    camera.position.set(tx + Math.sin(y) * Math.cos(p) * distance, height + Math.sin(p) * distance, tz + Math.cos(y) * Math.cos(p) * distance);
    camera.lookAt(tx, height, tz);
    camera.updateMatrixWorld();
    return ["chest", "spine", "pelvis"].map((bone) => { const at = onBone(skeleton, bone).project(camera); return [(at.x + 1) / 2, (1 - at.y) / 2]; });`);
  for (const [fx, fy] of spots) await tap(fx, fy);
  check("each tap lays a point on both ropes", await run(`return $("#pose-laying-count").textContent;`), "Laying 2 ropes · 3 points each");
  check("Undo takes back the last tap's pair", await run(`
    $("#pose-undo").click(); await calm(200);
    return $("#pose-laying-count").textContent;`), "Laying 2 ropes · 2 points each");
  await tap(...spots[2]);
  check("Finish makes two ropes the same color and thickness, side by side a medium rope's width apart, saved with the pose", await run(`
    $("#pose-finish-rope").click(); await calm(300);
    $("#pose-save").click();
    for (let i = 0; i < 100 && !/Pose saved|Couldn't/.test(${topDialog}.textContent); i++) await wait(100);
    const saved = (await ${tiePose}).data;
    const { makeSkeleton, posed, ropePoint } = await import("/js/pose-skeleton.js");
    const skeleton = makeSkeleton(); posed(skeleton, saved);
    const [a, b] = saved.ropes;
    const apart = a.p.map((p, i) => ropePoint(skeleton, p, saved).distanceTo(ropePoint(skeleton, b.p[i], saved)));
    return [saved.ropes.length, a.p.length, b.p.length, a.c === b.c && a.w === b.w && a.w === 2, apart.every((d) => d > 0.9 && d < 2.2)];`),
  [2, 3, 3, true, true]);
}

/**
 * "Allow collisions": a forearm folded into the belly is left where it's
 * put while it's ticked; unticked, the poser offers to fix it (as one
 * change) or leave it; and a move made while it's unticked is settled.
 * @param {{ tap: (fx: number, fy: number) => Promise<void>, slide: (id: string, value: number) => string, topDialog: string }} helpers
 */
async function collisions({ tap, slide, topDialog }) {
  const seeded = {
    v: 1, joints: { l_shoulder: [20, 0, -80] }, body: [0, 0, 0], lift: 99, shift: [0, 0], camera: [0, 8, 380, 110, 0, 0],
    ring: null, bamboo: null, hashira: null, ropes: [],
  };
  await run(`
    const tie = await store.saveTie(null, { tie_type: "floor", tie_date: "2026-10-03", title: "Collision test" });
    await store.addPose({ tie_id: tie }, { data: ${JSON.stringify(seeded)}, caption: null });`);
  await go("/");
  await run(`[...document.querySelectorAll(".tie-title")].find((b) => b.textContent === "Collision test").click(); await calm(1500);
    $("#tie-visuals .visual-pose .photo-thumb").click(); await calm(800); $("#tie-pose-edit").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await calm(500);`);
  // The left forearm, halfway along: where to tap to pose the elbow.
  const forearm = await run(`
    const three = await import("/js/vendor/three.js");
    const { makeSkeleton, posed, onBone } = await import("/js/pose-skeleton.js");
    const { readPose } = await import("/js/pose-format.js");
    const data = readPose(${JSON.stringify(seeded)});
    const skeleton = makeSkeleton(); posed(skeleton, data);
    const point = onBone(skeleton, "l_elbow", [0, -12, 0]);
    const r = $("#pose-view").getBoundingClientRect();
    const camera = new three.PerspectiveCamera(38, r.width / r.height, 5, 5000);
    const [yaw, pitch, distance, height] = data.camera;
    const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180;
    camera.position.set(Math.sin(y) * Math.cos(p) * distance, height + Math.sin(p) * distance, Math.cos(y) * Math.cos(p) * distance);
    camera.lookAt(0, height, 0);
    camera.updateMatrixWorld();
    const at = point.project(camera);
    return [(at.x + 1) / 2, (1 - at.y) / 2];`);
  await tap(forearm[0], forearm[1]);
  const buttonIn = `(label) => [...${topDialog}.querySelectorAll("button")].find((b) => b.textContent === label)`;
  check("with Allow collisions ticked, a forearm folded into the belly stays where it's put", await run(`
    const part = $("#pose-part").textContent;
    ${slide("pose-l_elbow-0", 150)}
    return [part, $("#pose-allow-collisions").checked, $("#pose-l_elbow-0").value];`), ["Left elbow", true, "150"]);
  check("unticking it asks to fix the collisions; fixing them brings the forearm out, as one change to undo", await run(`
    const box = $("#pose-allow-collisions"); box.click(); await calm(800);
    const asked = [${topDialog}.querySelector("h2")?.textContent, !!(${buttonIn})("Leave them")];
    (${buttonIn})("Fix them now").click(); await calm(800);
    const fixed = [$("#pose-message").textContent, $("#pose-undo").disabled];
    $("#pose-undo").click(); await calm(300);
    return [asked, fixed, $("#pose-l_elbow-0").value, box.checked];`),
  [["Fix the collisions?", true], ["Fixed: the body parts are back within reach and apart.", false], "150", false]);
  check("leaving them changes nothing; a move made unticked is settled", await run(`
    const box = $("#pose-allow-collisions"); box.click(); await calm(200); box.click(); await calm(800);
    (${buttonIn})("Leave them").click(); await calm(500);
    const left = $("#pose-l_elbow-0").value;
    ${slide("pose-l_elbow-0", 0)}
    ${slide("pose-l_elbow-0", 150)}
    return [left, Number($("#pose-l_elbow-0").value) < 150];`), ["150", true]);
  // Ticked again for the next time the poser opens, as it is by default.
  await run(`$("#pose-allow-collisions").click(); await calm(200); $("#pose-cancel").click(); await calm(500);
    (${buttonIn})("Discard changes")?.click(); await calm(500);`);
}
