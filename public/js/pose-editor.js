// The poser: a dialog filling the screen, over the form it was opened from
// (a separate view would close that form), as the drawing pad is. It shows
// the figure in 3D (pose-scene.js) with two ways of working:
//
//   Pose  tap a body part, then move it with the sliders below, or drag
//         an arm or a leg by any part of it (pose-ik.js: the joints above
//         the part held turn to follow the finger); the hips
//         move the whole body (tipping it over, turning it, lifting it,
//         moving it across and front to back), and the head has the
//         lifting and moving too; dragging the head lifts or lowers the
//         whole body, as its Height slider does. The feet follow gravity
//         (pose-gravity.js): flat on the floor, onto their balls as the
//         heels lift, en pointe once off it.
//         A starting position for the body, and one for the arms (each
//         keeping the other), or a quick turn of the whole body, from the
//         menus. The body and arms menus also have my saved presets, and
//         save the position now as one (pose-presets.js: the account's own,
//         for every pose).
//   Rope  tap the body, point after point, to lay a rope; tap the
//         hardpoint (a ring or bamboo for uplines, or a hashira to tie
//         to). "Finish rope" ends one. The eraser takes out the rope
//         tapped. One hardpoint at a time can be added, moved and taken
//         away (a bamboo's length and where its lines hang from too).
//         Tapping a rope chooses it: a rope over the ring or bamboo and
//         back can be a see-saw (pose-constraints.js: moving one end
//         moves the other); "Cinch from here" ties a cinch from where it
//         was tapped to the next upline, rope or body part tapped, and a
//         cinch chosen has its length, shortening it pulling the upline
//         aside (pose-cinch.js), and the body with it if "Move the body"
//         is ticked.
//   Pencil  draw over the view, flat on the screen (pose-marks.js): the
//         marks go in the pictures, aren't saved with the pose, and hide
//         when the view turns. Fingers only draw here, so it can't turn.
//
// One finger dragging anywhere else turns the view round the figure; two pinch to zoom
// and drag to pan. Sliders work as a phone's touch would want, with a
// finger, rather than dragging handles in 3D, each with ▲ and ▼ beside
// its box to step it by one. "Add to visuals" puts a
// picture of the view so far into the item's visuals, as a photo; the
// download button saves the same picture to the device.
//
// Undo and redo go back over everything since the poser opened, except the
// view. Nothing else is saved here: editPose resolves with the new pose,
// and the Visuals section saves it.

import { h, showMessage, privateField } from "./dom.js";
import { capitalise, today } from "./format.js";
import { choose } from "./dialog.js";
import {
  PART_LABELS, startJoints, BODY_PRESETS, ARMS_PRESETS, ORIENTATIONS, BODY_MOVES, LIFT_RANGE, jointNamed, withArmsPreset,
  clampJoint,
} from "./figure-rig.js";
import { canReach } from "./joint-limits.js";
import { pickPreset, pickTurn, pickHarness } from "./preset-picker.js";
import { askHarness } from "./harness-save-dialog.js";
import { applyHarness, bodySetOn, roomFor, ropeLabel, harnessNamed, sourceOf, positionLine, harnessesOn, groupNamed, setWords } from "./harness.js";
import { popover } from "./pose-popover.js";
import { savedPresets, savePreset } from "./pose-presets.js";
import { canSaveHarnesses } from "./store/index.js";
import {
  PICK_COLORS as COLORS, WIDTHS, HARDPOINT_RANGES, SHIFT_RANGE, RING_POINT, newPose, readPose, setJoint, setBody, setLift, setShift,
  setCamera, panCamera, typedNumber, clamp, maxInset, hangs, onBody, layerOf, setLayer, withLayer, setSeeThrough, setLocked,
  hardpointOf, setHardpoint, moveHardpoint, hardpointPointsLost, bambooPoint, hashiraPoint,
  bonePoint, addPoint, movePoint, removePoint, moveSpot, pointSpot, carryOn, MAX_ROPE_POINTS, MAX_POINTS, pointCount, ROPE_RADIUS, finishRope, removeRope, cantAdd, withPosture, startHistory, change, look, undo, redo,
  samePose, isCinch, isUpline, setRopeColor, setGroupColor, removeHarnesses, MAX_ROPES, hasLength, pullsUplines, canSeesaw, setSeesaw, cantCinch, cantCinchAt, cantAddTo, addCinch, setCinchLength, setSlack, SLACK_RANGE, ropeSpot, ROPE, forSaving, moveAlongBamboo,
} from "./pose-format.js";
import { poseView, poseImage } from "./pose-scene.js";
import { SHAPE_RANGES, SHAPE_SLIDERS, DEFAULT_SHAPE, standingLift, sameShape } from "./figure-body.js";
import { loadSettings, saveDefaultShape } from "./settings.js";
import { canDrag, dragTo, onPlane, dragJoints, limbJoints } from "./pose-ik.js";
import { makeSkeleton, posed, toBone, ropePoint, withShape, withBodyPresetOn, onDefaultBody, withHipsOn, keptLowest, onBone } from "./pose-skeleton.js";
import { Vector3 } from "./vendor/three.js";
import { pairPoints, pairGap, cantAddToPair } from "./pose-double.js";
import { keepAwake } from "./wake-lock.js";
import { depths, clashingParts, settleClashes, behindBody, contactAccepted, clashesLeft, fixClashes } from "./pose-contact.js";
import { cinchPoints, spotOn, segmentLength } from "./pose-cinch.js";
import { grounded } from "./pose-gravity.js";
import { cinchBody, keepRopes, keepLocked, keepSeesaws, lockedStretches, ropeLength, setRopeLength } from "./pose-constraints.js";
import { uplineStretch, uplineLength, setUplineLength, seesawSides, seesawLengths, setSeesawStart, SEESAW_END } from "./pose-uplines.js";
import { hang, canHang } from "./pose-hang.js";
import { skinOf, wrapRound, MAX_WRAPS } from "./pose-surface.js";
import { toViewUnits, marksShow, addMark, markAt } from "./pose-marks.js";
import { marksLayer, withMarks } from "./pose-marks-ui.js";
import { besideLayer } from "./pose-beside-ui.js";
import { besidePoint, addBeside } from "./pose-points.js";
import { TOOL_ICONS } from "./tool-icons.js";
import { scenePanel } from "./pose-scene-panel.js";
import { chosenRopeView, chosenRopeChecks, pointRow } from "./pose-rope-panel.js";
import { viewHint, ropeHint, hardpointLostNote, pointGoneNote } from "./pose-hints.js";
import { saveFile } from "./download.js";
import { registerDraft } from "./form-drafts.js";
/** The joints the Hips sliders turn: the pelvis, and the hips that keep the legs where they were. */
const HIPS_MOVE = Object.freeze(["hips", "l_hip", "r_hip", "spine"]);

/** @typedef {import("./pose-format.js").Pose} Pose */
/** @typedef {import("./pose-format.js").Rope} Rope */
/** @typedef {import("./drawing-format.js").Color} Color */
/** @typedef {import("./drawing-format.js").Width} Width */
/** @typedef {import("./figure-rig.js").BodyPreset} BodyPreset */
/** @typedef {import("./figure-body.js").Shape} Shape */
/** @typedef {import("./figure-rig.js").ArmsPreset} ArmsPreset */
/** @typedef {import("./pose-format.js").RopePoint} RopePoint */
/** @typedef {import("./drawing-format.js").Stroke} Stroke */

const WIDTH_NAMES = /** @type {const} */ ({ 1: "Thin", 2: "Medium", 3: "Thick" });
/** Quick views: [yaw, pitch], keeping the distance and height. */
const VIEWS = /** @type {const} */ ([["Front", 0, 8], ["Left side", 90, 8], ["Back", 180, 8], ["Right side", -90, 8], ["Above", 25, 70]]);
/** Points closer than this (view units) to the last one aren't added to a pencil mark. */
const MARK_STEP = 2;
/** How far a pointer moves (CSS px) before a tap becomes a drag. */
const DRAG_START = 8;
/** The view's height in the room per CSS px of the canvas, at a distance of 1 (its 38° field of view). */
const PAN_PER_PX = 2 * Math.tan(19 * Math.PI / 180);

/** The downloaded picture's size, as the visuals' full-size picture of a pose (poses-ui.js). */
const PICTURE = { width: 900, height: 1200, type: "image/png" };
/** The pickers' pictures of a position or harness (two, front and back), and the Save harness dialog's. */
const THUMB = { width: 96, height: 128, type: "image/png" };
const PREVIEW = { width: 240, height: 320, type: "image/png" };
/** Where the pictures are seen from: a little round from the front, and from behind. */
const FRONT_YAW = 20;
const BACK_YAW = 200;
/** The joints a picture keeps in view (the head's top is added). */
const FRAME_JOINTS = Object.freeze(["chest", "spine", "l_shoulder", "r_shoulder", "l_elbow", "r_elbow", "l_wrist", "r_wrist",
  "l_hip", "r_hip", "l_knee", "r_knee", "l_ankle", "r_ankle", "l_toes", "r_toes"]);
/** The whole figure's shift sliders, in the order of its numbers. */
const SHIFT_SLIDERS = /** @type {const} */ (["Across (cm)", "Front to back (cm)"]);

/** Each hardpoint's sliders: their labels, in the order of its numbers. */
const HARDPOINT_SLIDERS = /** @type {const} */ ({
  ring: ["Across (cm)", "Height (cm)", "Front to back (cm)"],
  bamboo: ["Across (cm)", "Height (cm)", "Front to back (cm)", "Turn", "Length (cm)", "Hanger inset (cm)"],
  hashira: ["Across (cm)", "Front to back (cm)", "Turn"],
});

// The last rope and pencil colors and width chosen, kept while the page is
// open: ropes start jute, the pencil red, so marks stand out from ropes.
/** @type {Color} */
let lastRopeColor = "jute";
/** @type {Color} */
let lastMarkColor = "red";
/** @type {Width} */
let lastWidth = 2;
/** The thickness popover's doubled row: two ropes laid at once, side by side (pose-double.js). */
let lastDoubled = false;
// "Allow collisions", ticked until it's unticked, kept while the page is
// open: body parts can go into each other, clashes showing orange while
// the move is made. Unticked, clashes, shown red, are settled when let go
// (pose-contact.js). Either way, joints keep to their ranges and to the
// limits that depend on several movements (joint-limits.js): at first
// ticking it turned those off too, which allowed horrific poses.
let allowCollisions = true;

/**
 * Opens the poser on a pose (or a new one, standing, in the account's
 * default body if one's saved).
 * @param {Pose | null} start
 * @param {{
 *   addToVisuals?: (picture: Blob) => Promise<void>,
 *   standalone?: boolean,
 *   place?: (placing: { pose: Pose } | { picture: Blob }, busy: () => void) => Promise<{ text: string, saved: boolean } | null>,
 *   keepAs?: { target: unknown },
 *   restored?: boolean,
 * }} [options] addToVisuals:
 *   puts a picture of the pose (a PNG) into the item's visuals (the button's left out without it);
 *   standalone: opened on its own (the nav's button), not from an item: Cancel is Close, and
 *   Save pose and Add to visuals ask place where to put the pose or its picture
 *   (standalone-poser.js; it calls busy once it's chosen, while it saves), staying open after
 *   keepAs: where the pose goes, kept with the form's draft if the journal locks itself while
 *   the poser is open (form-drafts.js; standalone, kept on its own);
 *   restored: opened again after such a lock, so closing asks first even before any change
 * @returns {Promise<Pose | null>} the new pose, or null if cancelled (always null standalone)
 */
export async function editPose(start, { addToVisuals, standalone = false, place, keepAs, restored = false } = {}) {
  /** The body new poses start with (null: the in-between one). @type {Shape | null} */
  let defaultShape = (await loadSettings().catch(() => null))?.default_shape ?? null;
  const fresh = () => (defaultShape ? withShape(makeSkeleton(), newPose(), defaultShape) : newPose());
  return new Promise((resolve) => {
    let history = startHistory(start ? readPose(start) : fresh());
    /** A slider being dragged: its pose, not yet a change (it is when let go). @type {Pose | null} */
    let draft = null;
    /** The tab shown. @type {"pose" | "rope" | "scene"} */
    let mode = "pose";
    /** The pencil's on: fingers draw over the view, in any tab. */
    let drawing = false;
    /** The part being posed. @type {string | null} */
    let selected = null;
    /** The rope being laid. @type {Rope | null} */
    let laying = null;
    /**
     * What's being laid: a rope, a cinch (Add cinch: its points on ropes or
     * the body, tied when finished) or a rope added to another (Add rope:
     * its first point a spot on that one).
     * @type {"rope" | "cinch" | "added"}
     */
    let layingKind = "rope";
    /** How many points the rope being laid had before each tap, so Undo takes a whole wrap back. @type {number[]} */
    let layingTaps = [];
    /** Wrap: a tap on the body lays a turn round that part (pose-surface.js), this many turns. */
    let wrapping = false;
    let wrapTurns = 1;
    let erasing = false;
    /**
     * The rope chosen (tapped in Rope mode), where on it, and the point of
     * it chosen (its dot tapped: its layer, points beside it, Remove).
     * @type {{ index: number, segment: number, along: number, point?: number } | null}
     */
    let chosen = null;
    /**
     * "Move along bamboo": the chosen rope's point on the bamboo being slid
     * along it, which its one slider shows in place of the bamboo's.
     * @type {{ index: number, point: number } | null}
     */
    let sliding = null;
    /** The pencil's eraser is on. */
    let erasingMarks = false;
    /** The skeleton the poser measures ropes with (the view has its own). */
    const measuring = makeSkeleton();
    /**
     * The contact counted as fine (pose-contact.js): what the pose opened
     * with, lowered as parts are pulled apart; a preset, a reset or a new
     * body shape is fine as it comes. What goes past it with collisions
     * allowed is a clash left, which unticking offers to fix.
     */
    let accepted = contactAccepted(measuring, history.pose);
    /** The ropes' color. @type {Color} */
    let color = lastRopeColor;
    /** The pencil's. @type {Color} */
    let markColor = lastMarkColor;
    /** @type {Width} */
    let width = lastWidth;
    /** Laying two ropes at once, side by side (the doubled row). */
    let doubled = lastDoubled;
    /**
     * The taps of the two ropes being laid at once (pose-double.js): `laying`
     * is the first, `layingPair` the second, both worked out from these.
     * @type {import("./pose-double.js").PairTap[]}
     */
    let pairTaps = [];
    /** The second of two ropes laid at once. @type {Rope | null} */
    let layingPair = null;
    /** @type {Pose | null} */
    let result = null;
    /**
     * My saved presets (pose-presets.js), for my harnesses' names on their
     * ropes and the positions they're saved in. Loaded as the poser opens.
     * @type {import("./pose-presets.js").SavedPreset[]}
     */
    let myPresets = [];
    savedPresets().then((list) => {
      myPresets = list;
      drawSoon();
    }, () => {});
    /** A harness's name, by its key or id, for its ropes' names. @param {string} source */
    const harnessName = (source) => harnessNamed(source, myPresets.map((p) => ({ id: p.id, name: p.name })));
    /**
     * A pose as the pickers picture it: nothing but the figure (and its
     * ropes, if kept).
     * @param {Pose} pose @param {boolean} [ropes]
     * @returns {Pose}
     */
    const pictureBase = (pose, ropes = false) => {
      const { marks: _marks, ...rest } = pose;
      return { ...rest, ring: null, bamboo: null, hashira: null, ropes: ropes ? rest.ropes : [] };
    };
    /**
     * A pose seen from a side, framed on the figure as it is (kneeling,
     * seated or lying, not where a standing one's middle would be), from
     * the hips up when only the upper body matters.
     * @param {Pose} pose @param {number} yaw @param {boolean} [upper] @param {number} [pitch]
     * @returns {Pose}
     */
    const framed = (pose, yaw, upper = false, pitch = 6) => {
      posed(measuring, pose);
      const at = [...FRAME_JOINTS.map((j) => onBone(measuring, j)), onBone(measuring, "head", [0, 24, 0])];
      const hips = onBone(measuring, "l_hip").y;
      const shown = upper ? at.filter((p) => p.y >= hips - 12) : at;
      const ys = shown.map((p) => p.y);
      const turn = yaw * Math.PI / 180;
      const across = shown.map((p) => p.x * Math.cos(turn) - p.z * Math.sin(turn));
      const [low, high] = [Math.min(...ys) - (upper ? 2 : 6), Math.max(...ys) + 4];
      const wide = Math.max(...across) - Math.min(...across) + 16;
      const xs = shown.map((p) => p.x), zs = shown.map((p) => p.z);
      // The picture is 3 wide for 4 high: far enough back for the taller of the two.
      const need = Math.max(high - low, wide * 4 / 3);
      return setCamera(pose, [yaw, pitch, need * 1.75, (low + high) / 2, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2]);
    };
    /** A pose's two pictures, front and back. @param {Pose} pose @param {boolean} [upper] */
    const twoPictures = async (pose, upper = false) => [await poseImage(framed(pose, FRONT_YAW, upper), THUMB), await poseImage(framed(pose, BACK_YAW, upper), THUMB)];

    const current = () => draft ?? history.pose;

    const view = poseView();
    view.canvas.id = "pose-view";
    view.canvas.className = "pose-canvas";
    view.canvas.setAttribute("role", "img");
    view.canvas.setAttribute("aria-label", "The figure: drag to turn the view, two fingers to pan, pinch to zoom, tap a part to pose it");

    const message = h("p", { className: "message", id: "pose-message", "aria-live": "polite" });
    /** @param {string} text @param {boolean} [isError] */
    const say = (text, isError = false) => showMessage(message, text, isError);

    // --- the tabs and the view's own tools ---------------------------------------

    /**
     * @param {string} id @param {string} label @param {string} className
     * @param {() => void} onclick @param {...any} children
     */
    const toggle = (id, label, className, onclick, ...children) => h("button", {
      type: "button", id, className: `tool ${className}`.trim(), "aria-label": label, title: label, "aria-pressed": "false", onclick,
    }, ...children);
    // Pose, Rope and Scene across the top, as one switch.
    const poseTab = toggle("pose-mode-pose", "Pose the figure", "pose-tab", () => setMode("pose"), "Pose");
    const ropeTab = toggle("pose-mode-rope", "Lay ropes", "pose-tab", () => setMode("rope"), "Rope");
    const sceneTab = toggle("pose-mode-scene", "The hardpoint and the body's shape", "pose-tab", () => setMode("scene"), "Scene");
    /**
     * A button showing an icon, its name in aria-label and title.
     * @param {string} id @param {string} label @param {import("./tool-icons.js").ToolIcon} kind @param {() => void} onclick
     * @param {string} [className]
     */
    const iconButton = (id, label, kind, onclick, className = "tool icon-tool") => h("button", {
      type: "button", className, id, "aria-label": label, title: label, onclick,
    }, TOOL_ICONS[kind]());
    // Over the view, top left: undo, redo and the pencil (drawing over the
    // view, in any tab).
    const undoButton = iconButton("pose-undo", "Undo", "undo", doUndo, "tool icon-tool pose-float-button");
    const redoButton = iconButton("pose-redo", "Redo", "redo", doRedo, "tool icon-tool pose-float-button");
    const drawTab = toggle("pose-mode-draw", "Draw over the view", "icon-tool pose-float-button", () => setDrawing(!drawing), TOOL_ICONS.pencil());
    // At the foot, beside Save pose: getting the picture out.
    const downloadButton = iconButton("pose-download", "Download picture", "download", download, "tool icon-tool pose-foot-icon");
    // Opened on its own, Add to visuals asks which tie, plan or workshop
    // the picture's for ("Add pose to…").
    const addVisualButton = addToVisuals || (standalone && place)
      ? iconButton("pose-add-visual", "Add to visuals", "addVisual", addPicture, "tool icon-tool pose-foot-icon") : null;
    // Over the view, top right: the cube, opening the quick views.
    const viewList = h("div", { className: "pose-view-list", id: "pose-view-list", role: "menu", hidden: true },
      VIEWS.map(([name, yaw, pitch], i) => h("button", {
        type: "button", className: "pose-view-item", id: `pose-view-${i}`, role: "menuitem", onclick: () => {
          showViews(false);
          const [, , distance, height, x, z] = current().camera;
          lookAt([yaw, pitch, distance, height, x, z]);
        },
      }, name)));
    const viewMenu = h("button", {
      type: "button", className: "tool icon-tool pose-float-button pose-view-menu", id: "pose-view-choice", "aria-label": "View from",
      title: "View from: front, side, back or above", "aria-haspopup": "menu", "aria-expanded": "false", onclick: () => showViews(viewList.hidden === true),
    }, TOOL_ICONS.views(), h("span", { className: "pose-chevron", "aria-hidden": "true" }, "▾"));
    /** @param {boolean} open */
    function showViews(open) {
      viewList.hidden = !open;
      viewMenu.setAttribute("aria-expanded", String(open));
    }
    const marks = marksLayer();
    const beside = besideLayer();
    // "Allow collisions" bottom right, as muted as the hint (Pose only).
    const allowBox = h("input", { type: "checkbox", id: "pose-allow-collisions", checked: allowCollisions, onchange: () => setAllowed(allowBox.checked) });
    const allowLabel = h("label", { className: "pose-allow", htmlFor: "pose-allow-collisions" }, allowBox, "Allow collisions");
    // The view's hint, bottom left: what fingers do in the tab (pose-hints.js).
    const viewHintLine = h("p", { className: "pose-view-hint", id: "pose-view-hint", "aria-hidden": "true" });

    // --- the Pose panel ----------------------------------------------------------

    // The pickers for the body's and arms' presets, and where the body
    // faces (preset-picker.js).
    /** @type {(kind: "body" | "arms") => void} */
    // A body preset's height is for the default body, so the body's turned
    // into that to compare and save, and a preset put on it the same way
    // (pose-skeleton.js): Standing stands on the floor whatever the height.
    const openPresets = (kind) => pickPreset({
      kind, builtIn: kind === "body" ? BODY_PRESETS : ARMS_PRESETS,
      picture: (preset) => {
        const base = pictureBase(history.pose);
        return twoPictures(kind === "body" ? withBodyPresetOn(measuring, base, /** @type {BodyPreset} */ (preset))
          : withPosture(base, withArmsPreset(base, /** @type {ArmsPreset} */ (preset))), kind === "arms");
      },
      posture: (of) => (of === "body" ? onDefaultBody(measuring, history.pose) : history.pose),
      apply: (preset) => commit(kind === "body"
        ? withBodyPresetOn(measuring, history.pose, /** @type {BodyPreset} */ (preset))
        : withPosture(history.pose, withArmsPreset(history.pose, /** @type {ArmsPreset} */ (preset))), true),
    });
    /**
     * A picker's button: its icon, its name, and ▾ (it opens a list).
     * @param {string} id @param {string} label @param {import("./tool-icons.js").ToolIcon} icon @param {() => void} onclick
     */
    const pickerButton = (id, label, icon, onclick) => h("button", {
      type: "button", className: "tool pose-picker", id, "aria-haspopup": "dialog", onclick,
    }, TOOL_ICONS[icon](), h("span", { className: "pose-picker-name" }, label), h("span", { className: "pose-chevron", "aria-hidden": "true" }, "▾"));
    const bodyButton = pickerButton("pose-body-preset", "Body", "bodyPosition", () => openPresets("body"));
    const armsButton = pickerButton("pose-arms-preset", "Arms", "armsPosition", () => openPresets("arms"));
    // Where the body faces is a different kind of choice, so it stands apart.
    const turnButton = pickerButton("pose-orientation", "Turn", "facing", () => pickTurn({
      orientations: ORIENTATIONS, body: history.pose.body, apply: (body) => commit({ ...history.pose, body: /** @type {[number, number, number]} */ (body) }),
    }));
    turnButton.setAttribute("aria-label", "Turn body");
    const partName = h("h3", { className: "pose-part", id: "pose-part" });
    const sliders = h("div", { className: "pose-sliders", id: "pose-sliders" });
    const resetPart = h("button", { type: "button", className: "tool", id: "pose-reset-part", onclick: resetSelected }, "Reset");
    // The part's name, with Reset at the end of the same row.
    const posePanel = h("div", { className: "pose-panel", id: "pose-panel-pose" },
      // Facing on the left, then Positions: Arms, then Body (as the Rope tab's Upper and Lower).
      h("div", { className: "pose-menus" },
        h("div", { className: "pose-menu-group", role: "group", "aria-labelledby": "pose-facing-label" },
          h("span", { className: "pose-row-label", id: "pose-facing-label" }, "Facing"),
          h("div", { className: "pose-menu-buttons" }, turnButton)),
        h("span", { className: "pose-menu-divider", "aria-hidden": "true" }),
        h("div", { className: "pose-menu-group pose-positions", role: "group", "aria-labelledby": "pose-positions-label" },
          h("span", { className: "pose-row-label", id: "pose-positions-label" }, "Positions"),
          h("div", { className: "pose-menu-buttons" }, armsButton, bodyButton))),
      h("div", { className: "pose-part-row" }, partName, resetPart), sliders);

    // --- the Scene panel -----------------------------------------------------------

    const scene = scenePanel({
      onHardpoint: (kind) => toggleHardpoint(kind),
      onSaveShape: saveShapeAsDefault,
      onLoadDefault: () => commit(withShape(measuring, history.pose, DEFAULT_SHAPE)),
      // Back to my model (the app's own if I haven't saved one).
      onResetShape: () => commit(withShape(measuring, history.pose, defaultShape ?? DEFAULT_SHAPE)),
    });

    /** Saves the body shown as the one new poses start with ("Save as my model"). */
    async function saveShapeAsDefault() {
      const shape = /** @type {Shape} */ ([...current().shape]);
      scene.saveShapeButton.disabled = true;
      try {
        await saveDefaultShape(shape);
        defaultShape = shape;
        say("Saved as your model. New poses will start with this body.");
      } catch (err) {
        say(`Couldn't save your model: ${err instanceof Error ? err.message : "try again"}`, true);
      }
      drawScenePanel();
    }

    // --- the Rope panel ----------------------------------------------------------

    /**
     * The Rope tab's tools and the pencil's, in the same place, so turning
     * the pencil on moves nothing: a small label ("Rope", "Pencil") over
     * the color (a circle, opening the colors), the thickness (opening the
     * three) and the eraser; then a divider, and what's on the right (the
     * Harnesses pickers, or Done). Each has its own color; the thickness is
     * shared. A choice is for the next rope or line.
     * @param {string} prefix the buttons' ids, e.g. "pose" (pose-color, pose-color-red) or "pose-mark"
     * @param {string} label the small label @param {string} what "Rope" or "Line", for their groups' names
     * @param {string} eraserLabel @param {() => void} onEraser
     * @param {(c: Color) => void} onPick @param {HTMLElement} right
     * @param {() => boolean} isErasing whether the eraser's on: tapping the
     *   color or thickness then turns it off (back to laying, as they were)
     *   rather than opening their choices; a second tap opens them
     */
    const styleRows = (prefix, label, what, eraserLabel, onEraser, onPick, right, isErasing, doubles = false) => {
      const colors = COLORS.map((c) => toggle(`${prefix}-color-${c}`, capitalise(c), `swatch-tool ink-${c}`, () => onPick(c),
        h("span", { className: "swatch-dot", "aria-hidden": "true" })));
      const widths = WIDTHS.map((w) => toggle(`${prefix}-width-${w}`, WIDTH_NAMES[w], "width-tool", () => pickWidth(w, false),
        h("span", { className: `width-sample width-${w}`, "aria-hidden": "true" })));
      /** Each thickness as a double line: two ropes laid at once (ropes only). @param {Width} w */
      const doubleSample = (w) => h("span", { className: "width-double", "aria-hidden": "true" },
        h("span", { className: `width-sample width-${w}` }), h("span", { className: `width-sample width-${w}` }));
      const pairs = doubles ? WIDTHS.map((w) => toggle(`${prefix}-width-${w}-double`, `Two ${WIDTH_NAMES[w].toLowerCase()} ropes at once`, "width-tool",
        () => pickWidth(w, true), doubleSample(w))) : [];
      const colorPop = popover({ id: `${prefix}-colors`, label: `${what} color`, items: colors });
      const widthPop = popover({
        id: `${prefix}-widths`, label: `${what} thickness`,
        items: doubles ? [h("div", { className: "pose-pop-row" }, widths), h("div", { className: "pose-pop-row" }, pairs)] : widths,
      });
      if (doubles) widthPop.element.classList.add("pose-pop-rows");
      const colorButton = h("button", {
        type: "button", className: "tool pose-color-button", id: `${prefix}-color`, "aria-haspopup": "true", "aria-expanded": "false",
        "aria-label": `${what} color`, title: `${what} color`, onclick: () => (isErasing() ? onEraser() : colorPop.open(colorButton)),
      }, h("span", { className: "swatch-dot", "aria-hidden": "true" }));
      const widthSample = h("span", { className: "width-sample width-2", "aria-hidden": "true" });
      // The button's sample: one line, or two for ropes laid in pairs.
      const widthTwin = h("span", { className: "width-sample width-2", "aria-hidden": "true", hidden: true });
      const widthShown = h("span", { className: "width-double single", "aria-hidden": "true" }, widthSample, widthTwin);
      const widthButton = h("button", {
        type: "button", className: "tool width-tool", id: `${prefix}-width`, "aria-haspopup": "true", "aria-expanded": "false",
        "aria-label": `${what} thickness`, title: `${what} thickness`, onclick: () => (isErasing() ? onEraser() : widthPop.open(widthButton)),
      }, widthShown);
      const eraser = toggle(`${prefix}-eraser`, eraserLabel, "width-tool icon-tool", onEraser, TOOL_ICONS.eraser());
      const element = h("div", { className: "pose-menus pose-rope-menus" },
        h("div", { className: "pose-menu-group", role: "group", "aria-labelledby": `${prefix}-tools-label` },
          h("span", { className: "pose-row-label", id: `${prefix}-tools-label` }, label),
          h("div", { className: "pose-menu-buttons" }, colorButton, widthButton, eraser)),
        h("span", { className: "pose-menu-divider", "aria-hidden": "true" }),
        right);
      /**
       * Shows the color and thickness chosen on their buttons.
       * @param {Color} c @param {number} w @param {boolean} erasing @param {boolean} [two] ropes laid in pairs
       */
      const show = (c, w, erasing, two = false) => {
        colorButton.className = `tool pose-color-button ink-${c}`;
        widthButton.className = `tool width-tool ink-${c}`;
        widthSample.className = widthTwin.className = `width-sample width-${w}`;
        widthTwin.hidden = !two;
        widthShown.classList.toggle("single", !two);
        for (const [i, button] of colors.entries()) button.setAttribute("aria-pressed", String(!erasing && COLORS[i] === c));
        for (const [i, button] of [...widths, ...pairs].entries()) {
          const isPair = i >= widths.length;
          button.setAttribute("aria-pressed", String(!erasing && WIDTHS[i % WIDTHS.length] === w && isPair === two));
          // Each thickness drawn in the color chosen.
          button.className = `tool width-tool ink-${c}`;
        }
        eraser.setAttribute("aria-pressed", String(erasing));
      };
      // The popovers open over the foot of the view, just above the buttons
      // (the panels scroll, so they'd be cut off in them).
      return { element, eraser, show, pops: [colorPop.element, widthPop.element] };
    };
    // The hardpoint's chip: which there is (its icon and name), or + Hardpoint,
    // and tapping it opens Scene to change it.
    const hardpointLink = h("button", { type: "button", className: "tool pose-hardpoint-chip", id: "pose-hardpoint-link", onclick: () => setMode("scene") });
    // Dangle: a body in the air comes to rest under its uplines, as one
    // piece (pose-hang.js). Changing an upline's Length does it too; this is
    // for after posing, which never moves the body by itself. In the
    // thickness row, between the eraser and the hardpoint's chip.
    const hangButton = h("button", { type: "button", className: "tool pose-hang", id: "pose-hang", hidden: true, title: "The body comes to rest under its uplines", onclick: () => {
      const hung = hang(history.pose);
      if (samePose(hung, history.pose)) {
        sayRope("It's hanging as low as its lines allow.");
        return;
      }
      commit(hung, true);
      sayRope("");
    } }, "Dangle");
    // Harnesses, on the right: Upper (round the arms and chest) and Lower
    // (the hips and legs), as the Pose tab's Arms and Body.
    const upperButton = pickerButton("pose-upper-harness", "Upper", "armsPosition", () => openHarnesses("upper"));
    const lowerButton = pickerButton("pose-lower-harness", "Lower", "bodyPosition", () => openHarnesses("lower"));
    upperButton.setAttribute("aria-label", "Upper body harnesses");
    lowerButton.setAttribute("aria-label", "Lower body harnesses");
    const ropeStyle = styleRows("pose", "Rope", "Rope", "Eraser: tap a rope to take it out", () => setErasing(!erasing), (c) => pickColor(c),
      h("div", { className: "pose-menu-group pose-positions", role: "group", "aria-labelledby": "pose-harnesses-label" },
        h("span", { className: "pose-row-label", id: "pose-harnesses-label" }, "Harnesses"),
        h("div", { className: "pose-menu-buttons" }, upperButton, lowerButton)), () => erasing, true);
    // While a rope is laid: its count, Cancel and Finish, in a bar over the
    // foot of the view (hidden otherwise).
    const finishButton = h("button", {
      type: "button", className: "tool pose-finish", id: "pose-finish-rope", onclick: () => { endRope(true); drawAll(); },
    }, "Finish");
    // Drops the rope, cinch or added rope being laid.
    const cancelButton = h("button", { type: "button", className: "tool pose-cancel-rope", id: "pose-cancel-rope", onclick: () => {
      cancelRope();
      sayRope("");
      drawAll();
    } }, "Cancel");
    const layingCount = h("span", { className: "pose-bar-text", id: "pose-laying-count" });
    const layingBar = h("div", { className: "pose-view-bar", id: "pose-laying-bar", hidden: true }, layingCount, cancelButton, finishButton);
    const ropeTools = ropeStyle.element;
    const ropeHintLine = h("p", { className: "hint", id: "pose-rope-hint" });
    // The hint, with Dangle and the hardpoint's chip at its right end.
    const ropeHintRow = h("div", { className: "pose-hint-row" }, ropeHintLine, hangButton, hardpointLink);
    const ropeNote = h("p", { className: "message pose-rope-note", id: "pose-rope-note", "aria-live": "polite" });
    /** A message about the ropes, under the help. @param {string} text @param {boolean} [isError] */
    const sayRope = (text, isError = false) => showMessage(ropeNote, text, isError);
    /** A message with Undo at its end (a harness put on). @param {string} text */
    const sayRopeUndo = (text) => {
      sayRope(text);
      ropeNote.append(" ", h("button", { type: "button", className: "link", id: "pose-rope-undo", onclick: () => {
        doUndo();
        sayRope("");
      } }, "Undo"));
    };
    // The chosen rope's colors, under its color button (pose-rope-panel.js).
    const chosenColors = popover({ id: "pose-chosen-colors", label: "This rope's color", items: COLORS.map((c) => h("button", {
      type: "button", className: `tool swatch-tool ink-${c}`, id: `pose-chosen-color-${c}`, "aria-label": capitalise(c), title: capitalise(c),
      onclick: () => recolorChosen(c),
    }, h("span", { className: "swatch-dot", "aria-hidden": "true" }))) });
    // A cinch's Move the body and a see-saw's Runs free: the view's bottom right, as Pose's Allow collisions.
    const ropeChecks = h("div", { className: "pose-rope-checks", id: "pose-rope-checks" });
    // The rope chosen (pose-rope-panel.js), in place of the tools.
    const ropeOptions = h("div", { className: "pose-rope-options", id: "pose-rope-options" });
    // Wrap: with it on, a tap on the body lays a turn round that part, and
    // + and − (stacked, as a slider's ▲▼ are) set how many turns, shown as
    // a number. It floats over the view, top middle, between undo and redo
    // and the views (the Rope tab's rows keep their places, which the
    // pencil's share), clear of the bar a rope being laid has along the foot.
    const wrapToggle = h("button", { type: "button", className: "pose-float-button pose-wrap", id: "pose-wrap", "aria-pressed": "false", title: "Wrap: a tap lays a turn of rope round the part", onclick: () => {
      wrapping = !wrapping;
      drawAll();
    } }, "Wrap");
    const wrapNumber = h("span", { "aria-hidden": "true" }, "1");
    const wrapWords = h("span", { className: "visually-hidden" }, "1 turn");
    const wrapCount = h("span", { className: "pose-wrap-count", id: "pose-wrap-count", "aria-live": "polite" }, wrapNumber, wrapWords);
    const wrapStep = (/** @type {number} */ by) => () => {
      wrapTurns = Math.min(MAX_WRAPS, Math.max(1, wrapTurns + by));
      drawAll();
    };
    const wrapFewer = h("button", { type: "button", className: "pose-wrap-step", id: "pose-wrap-fewer", "aria-label": "Fewer turns", title: "Fewer turns", onclick: wrapStep(-1) }, "−");
    const wrapMore = h("button", { type: "button", className: "pose-wrap-step", id: "pose-wrap-more", "aria-label": "More turns", title: "More turns", onclick: wrapStep(1) }, "+");
    const wrapRow = h("div", { className: "pose-view-tools pose-wrap-row", role: "group", "aria-label": "Wrap", hidden: true },
      wrapToggle, h("div", { className: "pose-wrap-steps" }, wrapMore, wrapFewer), wrapCount);
    const ropePanel = h("div", { className: "pose-panel", id: "pose-panel-rope", hidden: true },
      ropeTools, ropeOptions, ropeHintRow, ropeNote);

    // --- the Pencil panel ------------------------------------------------------------

    // While the pencil's on, in place of the tab's panel: the Rope tab's
    // rows (its own eraser and color, for marks), in the same place, with
    // Done (the pencil's icon on it) where ropes have the hardpoint's chip.
    const drawDone = h("button", {
      type: "button", className: "tool pose-finish pose-draw-done", id: "pose-draw-done", "aria-label": "Done drawing", onclick: () => setDrawing(false),
    }, TOOL_ICONS.pencil(), "Done");
    const markStyle = styleRows("pose-mark", "Pencil", "Line", "Eraser: tap or drag over a mark to take it out", () => setErasingMarks(!erasingMarks),
      (c) => pickMarkColor(c), h("div", { className: "pose-menu-group pose-positions pose-draw-end" },
        h("span", { className: "pose-row-label", "aria-hidden": "true" }, "\u00a0"), h("div", { className: "pose-menu-buttons" }, drawDone)), () => erasingMarks);
    const drawPanel = h("div", { className: "pose-panel", id: "pose-panel-draw", hidden: true },
      markStyle.element,
      h("div", { className: "pose-hint-row" }, h("p", { className: "hint", id: "pose-draw-hint" }, "Pencil: marks go in pictures and hide when the view turns.")));

    // The view, with its tools and bars over it.
    const frame = h("div", { className: "pose-frame" }, view.canvas, beside.svg, marks.svg,
      // Across the top: undo, redo and the pencil; Wrap (Rope) in the middle; the views.
      h("div", { className: "pose-view-top" },
        h("div", { className: "pose-view-tools", role: "group", "aria-label": "View tools" },
          undoButton, redoButton, h("span", { className: "pose-view-divider", "aria-hidden": "true" }), drawTab),
        wrapRow, viewMenu),
      viewList,
      h("div", { className: "pose-view-foot" }, viewHintLine, allowLabel, ropeChecks),
      ...ropeStyle.pops, ...markStyle.pops, chosenColors.element,
      layingBar);

    // The panels scroll when they're taller than their space: their bottom
    // edge fades while there's more below, so it's clear there is.
    const panels = h("div", { className: "pose-panels", id: "pose-panels" }, posePanel, ropePanel, scene.element, drawPanel);
    const fadePanels = () => panels.classList.toggle("more-below", panels.scrollTop + panels.clientHeight < panels.scrollHeight - 2);
    panels.addEventListener("scroll", fadePanels, { passive: true });

    const dialog = h("dialog", { className: "pose-editor", "aria-labelledby": "pose-heading" },
      // The heading takes focus when it opens, as other dialogs' do, so no
      // button starts out ringed as if it had been tabbed to.
      h("h2", { id: "pose-heading", className: "visually-hidden", tabIndex: -1, autofocus: true }, start ? "Edit pose" : "New pose"),
      h("div", { className: "pose-tools pose-tabs", role: "group", "aria-label": "Mode" }, poseTab, ropeTab, sceneTab),
      frame,
      panels,
      message,
      h("div", { className: "drawing-actions pose-actions" },
        h("button", { type: "button", id: "pose-cancel", onclick: cancel }, "Close"),
        downloadButton,
        addVisualButton,
        h("button", {
          type: "button", className: "primary", id: "pose-save", onclick: save, disabled: standalone && !place,
        }, "Save pose")));
    // Tapping anywhere but the cube closes its list.
    dialog.addEventListener("pointerdown", (event) => {
      if (!viewList.hidden && !viewList.contains(/** @type {Node} */ (event.target)) && !viewMenu.contains(/** @type {Node} */ (event.target))) {
        showViews(false);
      }
    });

    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      cancel();
    });
    // Kept if the journal locks itself while it's open, to open again at
    // the next unlock (pencil marks and a rope being laid aren't).
    const forgetDraft = registerDraft("poser", () => ({ standalone, target: keepAs?.target ?? null, pose: forSaving(history.pose) }));
    dialog.addEventListener("close", () => {
      forgetDraft();
      letSleep();
      resized.disconnect();
      view.dispose();
      dialog.remove();
      resolve(result);
    });
    dialog.addEventListener("keydown", (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      event.preventDefault();
      if (event.shiftKey) doRedo();
      else doUndo();
    });

    // --- drawing ---------------------------------------------------------------

    /** The depths of the pose a move starts from (pose-contact.js), worked out once per pose. @type {{ pose: Pose, depths: Float64Array } | null} */
    let before = null;
    const depthsBefore = () => {
      if (before?.pose !== history.pose) before = { pose: history.pose, depths: depths(measuring, history.pose) };
      return before.depths;
    };

    let queued = false;
    /** Draws the view at the next frame (once, however many changes before it). */
    function drawSoon() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const pose = current();
        // A move being made shows the parts it pushes into each other.
        const clash = draft && mode === "pose" ? clashingParts(measuring, history.pose, draft, depthsBefore()) : null;
        view.show(pose, {
          laying, pair: layingPair, selected: mode === "pose" ? selected : null, rope: mode === "rope" ? chosen?.index ?? -1 : -1, clash, warn: allowCollisions,
          spot: mode === "rope" ? chosenSpot() : null, point: mode === "rope" ? chosenPoint() : -1,
        });
        view.draw();
        drawBeside(pose);
        marks.draw([...(marksShow(pose.marks, pose.camera) ? /** @type {import("./pose-marks.js").Marks} */ (pose.marks).strokes : []),
          ...(markLine ? [markLine] : [])]);
      });
    }

    /** The chosen rope's point chosen, if it's still one on the body (an undo can take it away), or -1. */
    function chosenPoint() {
      const rope = chosen && !laying ? current().ropes[chosen.index] : null;
      return rope && chosen?.point !== undefined && onBody(rope, chosen.point) ? chosen.point : -1;
    }

    /**
     * The marks over the view: the ‹ and › beside the point chosen, where a
     * point would be added, the chosen rope's dots' layers above 0, and the
     * × at the spot a cinch or an added rope starts from (the ‹ › and × no
     * taller than a medium rope looks there).
     * @param {Pose} pose
     */
    function drawBeside(pose) {
      const k = mode === "rope" && !drawing ? chosenPoint() : -1;
      const rope = chosen && mode === "rope" && !laying ? pose.ropes[chosen.index] : null;
      /** @type {import("./pose-beside-ui.js").BesideMark[]} */
      const marks = [];
      if (rope && k >= 0) {
        posed(measuring, pose);
        for (const side of /** @type {const} */ ([-1, 1])) {
          const spot = besidePoint(measuring, pose, /** @type {number} */ (chosen?.index), k, side);
          const at = spot && view.screenAt(spot.at);
          if (spot && at) marks.push({ side, x: at[0], y: at[1], size: view.pxAcross(spot.at, 2 * ROPE_RADIUS[2]) });
        }
      }
      const layers = rope ? view.handleSpots().flatMap(({ k: n, x, y }) => (layerOf(rope.p[n]) ? [{ x, y, layer: layerOf(rope.p[n]) }] : [])) : [];
      beside.draw(marks, layers, mode === "rope" ? view.spotScreen() : null);
    }

    /**
     * Adds a point beside the one chosen (‹ before, › after), and chooses it.
     * @param {-1 | 1} side
     */
    function addPointBeside(side) {
      const k = chosenPoint();
      if (!chosen || k < 0) return;
      posed(measuring, history.pose);
      const added = addBeside(measuring, history.pose, chosen.index, k, side);
      if (added.pose === history.pose) return;
      chosen = { ...chosen, point: added.k };
      commit(added.pose);
    }

    /** The view and every control, after any change. */
    function drawAll() {
      // An undo can take the rope chosen away.
      if (chosen && chosen.index >= current().ropes.length) chosen = null;
      drawSoon();
      undoButton.disabled = history.past.length === 0 && !laying?.p.length;
      redoButton.disabled = history.future.length === 0;
      drawPosePanel();
      drawRopePanel();
      drawScenePanel();
      viewHintLine.textContent = viewHint({ tab: mode, drawing, laying: !!laying, chosen: !!chosen });
      // Allow collisions is the Pose tab's; the bars cover the foot of the view.
      allowLabel.hidden = mode !== "pose" || drawing;
      viewHintLine.hidden = !drawing && mode === "rope" && !!laying;
      fadePanels();
    }

    const resized = new ResizeObserver(() => {
      const { width: w, height: hgt } = frame.getBoundingClientRect();
      if (w > 0 && hgt > 0) {
        view.setSize(w, hgt);
        drawSoon();
      }
      fadePanels();
    });

    // --- changes ---------------------------------------------------------------

    /** @param {Pose} pose a change, to undo back from */
    /**
     * @param {Pose} pose
     * @param {boolean} [fine] its contact all counts as fine (a preset, a reset): see accepted
     */
    function commit(pose, fine = false) {
      draft = null;
      // Gravity on the feet the change moved (pose-gravity.js); a preset or
      // a reset is as it comes.
      if (!fine) pose = grounded(measuring, history.pose, pose);
      // A new body shape is fine as it comes too: a bigger body touches more.
      accepted = contactAccepted(measuring, pose, fine || !sameShape(pose.shape, history.pose.shape) ? undefined : accepted);
      history = change(history, pose);
      say("");
      drawAll();
    }

    /**
     * A move let go of: as it is with collisions allowed, or else with any
     * clash it made settled (pose-contact.js), and a limb left clashing
     * brought out too, now it's moved again.
     * @param {Pose} before @param {Pose} after @param {readonly string[]} moved
     */
    const settle = (before, after, moved) => (allowCollisions ? after : settleClashes(measuring, before, after, moved, accepted));

    /**
     * Ticking or unticking "Allow collisions". Unticked with clashes left,
     * or a joint further than a body can go: fixing them (as one change,
     * undone with Undo) or leaving them, until each is moved again.
     * @param {boolean} on
     */
    async function setAllowed(on) {
      allowCollisions = on;
      drawSoon();
      if (on) return;
      const pose = history.pose;
      const tooFar = Object.entries(pose.joints).some(([name, angles]) => !canReach(name, angles, pose.joints));
      if (!tooFar && clashesLeft(measuring, pose, accepted).size === 0) return;
      const choice = await choose({
        title: "Fix the collisions?",
        message: "Some body parts are pushed into each other, or bent further than a body can go. "
          + "Fix them now, or leave them as they are until you move them again.",
        choices: [{ label: "Fix them now", value: "fix" }],
        cancelLabel: "Leave them",
      });
      if (choice !== "fix" || allowCollisions) return;
      /** @type {Record<string, number[]>} */
      const joints = { ...pose.joints };
      for (const [name, angles] of Object.entries(pose.joints)) joints[name] = clampJoint(name, angles, undefined, joints, true);
      commit(fixClashes(measuring, { ...pose, joints }, accepted));
      say("Fixed: the body parts are back within reach and apart.");
    }

    /** @param {number[]} camera */
    function lookAt(camera) {
      history = look(history, setCamera(history.pose, camera));
      if (draft) draft = { ...draft, camera: history.pose.camera };
      drawSoon();
    }

    function doUndo() {
      // Laying a rope: the last point goes first (a cinch's or added rope's first, and it's stopped).
      if (layingPair) {
        // Two at once: the last tap's pair.
        pairTaps.pop();
        rebuildPair();
        if (!pairTaps.length) cancelRope();
        drawAll();
        return;
      }
      if (laying?.p.length) {
        // A tap's worth: one point, or the whole wrap it laid.
        const before = layingTaps.pop() ?? laying.p.length - 1;
        laying = { ...laying, p: laying.p.slice(0, Math.min(before, laying.p.length - 1)) };
        if (!laying.p.length && layingKind !== "rope") cancelRope();
        drawAll();
        return;
      }
      history = undo(history);
      chosen = null;
      drawAll();
    }

    function doRedo() {
      history = redo(history);
      chosen = null;
      drawAll();
    }

    /**
     * A row with a slider: dragging it shows the pose at once, and letting
     * go makes it one change. The number beside it is a box to type a value
     * into (Enter or leaving the box makes it one change), kept within the
     * slider's range; anything but a number puts the old value back. ▲
     * and ▼ beside the box step it by one, each tap a change.
     * settle, if given, has the last say on a change once it's made (let
     * go, typed or stepped): a limb's clashes settled.
     * @param {{ id: string, label: string, min: number, max: number, value: number,
     *   apply: (pose: Pose, value: number) => Pose, settle?: (before: Pose, after: Pose) => Pose }} row
     */
    function slider({ id, label, min, max, value, apply, settle = (_before, after) => after }) {
      /** @param {number} v */
      const change = (v) => commit(settle(history.pose, apply(history.pose, v)));
      // type="number" (not an inputmode) so an iPhone's keyboard has a minus sign.
      const typed = privateField(h("input", {
        type: "number", id: `${id}-typed`, className: "pose-value", min: String(min), max: String(max), step: "1",
        value: String(value), "aria-label": `${label}, typed`,
      }));
      const input = privateField(h("input", { type: "range", id, min: String(min), max: String(max), step: "1", value: String(value) }));
      input.addEventListener("input", () => {
        draft = grounded(measuring, history.pose, apply(history.pose, Number(input.value)));
        typed.value = input.value;
        drawSoon();
      });
      input.addEventListener("change", () => change(Number(input.value)));
      typed.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          typed.blur();
        }
      });
      typed.addEventListener("change", () => {
        const number = typedNumber(typed.value, [min, max]);
        if (number === null || number === Number(input.value)) {
          typed.value = input.value;
          return;
        }
        change(number);
      });
      /** @param {1 | -1} by */
      const step = (by) => {
        const number = clamp(Number(input.value) + by, [min, max]);
        if (number !== Number(input.value)) change(number);
      };
      const steps = h("div", { className: "pose-steps" },
        h("button", { type: "button", id: `${id}-up`, className: "pose-step", "aria-label": `${label}: up one`, title: "Up one", onclick: () => step(1) }, "▲"),
        h("button", { type: "button", id: `${id}-down`, className: "pose-step", "aria-label": `${label}: down one`, title: "Down one", onclick: () => step(-1) }, "▼"));
      return h("div", { className: "pose-slider" }, h("label", { htmlFor: id }, label), input, steps, typed);
    }

    /** The Scene tab: the hardpoint pressed and its sliders, and the body's shape. */
    function drawScenePanel() {
      const pose = current();
      const kind = hardpointOf(pose);
      scene.draw({ hardpoint: kind, isDefault: sameShape(pose.shape, DEFAULT_SHAPE), isMine: sameShape(pose.shape, defaultShape ?? DEFAULT_SHAPE) });
      // A slider being dragged keeps its place (redrawing it would drop the drag).
      if (draft) return;
      scene.shapeSliders.replaceChildren(...SHAPE_SLIDERS.map(({ label }, i) => slider({
        id: `pose-shape-${i}`, label, min: SHAPE_RANGES[i][0], max: SHAPE_RANGES[i][1], value: pose.shape[i],
        apply: (p, v) => withShape(measuring, p, /** @type {import("./figure-body.js").Shape} */ (p.shape.map((n, k) => (k === i ? v : n)))),
      })));
      if (!kind) {
        scene.hardpointSliders.replaceChildren();
        return;
      }
      const ranges = HARDPOINT_RANGES[kind];
      // A bamboo's hangers stay on their own side of its middle.
      const top = (/** @type {number} */ i) => (kind === "bamboo" && i === 5 ? maxInset(/** @type {number[]} */ (pose.bamboo)[4]) : ranges[i][1]);
      scene.hardpointSliders.replaceChildren(...HARDPOINT_SLIDERS[kind].map((label, i) => slider({
        id: `pose-${kind}-${i}`, label, min: ranges[i][0], max: top(i),
        value: /** @type {number[]} */ (pose[kind])[i],
        apply: (p, v) => {
          const place = [.../** @type {number[]} */ (p[kind])];
          place[i] = v;
          return moveHardpoint(p, place);
        },
      })));
    }

    function drawPosePanel() {
      const pose = current();
      // A slider being dragged keeps its place (redrawing it would drop the drag).
      if (draft) return;
      if (!selected) {
        partName.textContent = "Tap a body part to pose it";
        sliders.replaceChildren();
        resetPart.hidden = true;
        return;
      }
      partName.textContent = /** @type {Record<string, string>} */ (PART_LABELS)[selected];
      resetPart.hidden = false;
      const joint = /** @type {import("./figure-rig.js").Joint} */ (jointNamed(selected));
      const own = joint.moves.map((m, i) => slider({
        id: `pose-${joint.name}-${i}`, label: m.label, min: m.min, max: m.max, value: pose.joints[joint.name][i],
        // A see-saw rope's other end moves to keep it the same length, and
        // a rope with its lengths locked holds what it ties together; let
        // go, any clash is settled (pose-contact.js).
        // The Hips turn the pelvis keeping both legs and the trunk where they were (pose-skeleton.js).
        apply: joint.name === "hips"
          ? (p, v) => keepRopes(p, withHipsOn(measuring, p, p.joints.hips.map((a, k) => (k === i ? v : a))), HIPS_MOVE)
          : (p, v) => keepRopes(p, setJoint(p, joint.name, i, v), [joint.name]),
        settle: (before, after) => settle(before, after, joint.name === "hips" ? HIPS_MOVE : [joint.name]),
      }));
      if (joint.name !== "head") {
        sliders.replaceChildren(...own);
        return;
      }
      // Under the head's own sliders, the whole body's: tipping, turning
      // and rolling it, its height, and moving it front to back and across,
      // with a Reset of their own.
      sliders.replaceChildren(...own,
        h("div", { className: "pose-part-row pose-whole-row" },
          h("h4", { className: "pose-part", id: "pose-whole" }, "Whole body"),
          h("button", { type: "button", className: "tool", id: "pose-reset-whole", onclick: resetWholeBody }, "Reset")),
        ...BODY_MOVES.map((m, i) => slider({
          id: `pose-body-${i}`, label: m.label, min: m.min, max: m.max, value: pose.body[i],
          apply: (p, v) => keepLocked(p, setBody(p, i, v), ["body"]),
        })),
        slider({
          id: "pose-lift", label: "Height (cm)", min: LIFT_RANGE[0], max: LIFT_RANGE[1], value: pose.lift,
          apply: (p, v) => keepLocked(p, setLift(p, v), ["lift"]),
        }),
        ...[1, 0].map((i) => slider({
          id: `pose-shift-${i}`, label: SHIFT_SLIDERS[i], min: SHIFT_RANGE[i][0], max: SHIFT_RANGE[i][1], value: pose.shift[i],
          apply: (p, v) => keepLocked(p, setShift(p, i, v), ["shift"]),
        })));
    }

    function resetSelected() {
      if (!selected) return;
      const joint = /** @type {import("./figure-rig.js").Joint} */ (jointNamed(selected));
      if (joint.name === "hips") commit(withHipsOn(measuring, history.pose, startJoints().hips), true);
      else commit({ ...history.pose, joints: { ...history.pose.joints, [joint.name]: startJoints()[joint.name] } }, true);
    }

    /** Stands the whole body up, facing ahead, its feet on the floor for its body's height. */
    function resetWholeBody() {
      commit({ ...history.pose, body: [0, 0, 0], lift: Math.round(standingLift(history.pose.shape)), shift: [0, 0] });
    }

    function drawRopePanel() {
      const pose = current();
      const kind = hardpointOf(pose);
      const points = laying?.p.length ?? 0;
      const rope = chosen && !laying ? pose.ropes[chosen.index] : null;
      // Sliding along the bamboo ends when the rope's let go (or gone).
      if (sliding && (chosen?.index !== sliding.index || pose.ropes[sliding.index]?.p[sliding.point]?.[0] !== "bamboo" || !pose.bamboo)) {
        sliding = null;
      }
      // What's being laid: its count, Cancel and Finish over the view.
      layingBar.hidden = !laying || drawing || mode !== "rope";
      finishButton.disabled = !points;
      const count = `${points} ${points === 1 ? "point" : "points"}`;
      layingCount.textContent = layingKind === "cinch" ? `Cinch · ${count}` : layingKind === "added" ? `Added rope · ${count}`
        : layingPair ? `Laying 2 ropes · ${count} each` : `Laying rope · ${count}`;
      ropeHintLine.textContent = ropeHint({
        erasing, layingKind: laying ? layingKind : "rope", points, chosen: !rope ? "none" : !isCinch(rope) ? "rope" : pullsUplines(pose.ropes, rope) ? "cinch" : "body cinch",
        sliding: !!sliding, hardpoint: kind, wrapping,
      });
      drawHardpointChip(kind);
      // A rope chosen: its own panel in place of the tools.
      ropeTools.hidden = !!rope;
      // Wrap is for laying a rope or an added one: not with a rope chosen, the eraser, or a cinch.
      // Nor two ropes at once (the doubled row).
      wrapRow.hidden = mode !== "rope" || drawing || !!rope || erasing || (!!laying && layingKind === "cinch") || (doubled && layingKind === "rope");
      wrapToggle.setAttribute("aria-pressed", String(wrapping));
      wrapNumber.textContent = String(wrapTurns);
      wrapWords.textContent = `${wrapTurns} ${wrapTurns === 1 ? "turn" : "turns"}`;
      wrapFewer.disabled = !wrapping || wrapTurns <= 1;
      wrapMore.disabled = !wrapping || wrapTurns >= MAX_WRAPS;
      if (draft) return;
      hangButton.hidden = !!laying || !canHang(pose);
      drawRopeOptions(pose);
    }

    /**
     * The hardpoint's chip: its icon, its name and ›, or + Hardpoint (dashed)
     * when there's none.
     * @param {import("./pose-format.js").Hardpoint | null} kind
     */
    function drawHardpointChip(kind) {
      if (hardpointLink.dataset.kind === (kind ?? "")) return;
      hardpointLink.dataset.kind = kind ?? "";
      hardpointLink.classList.toggle("empty", !kind);
      hardpointLink.setAttribute("aria-label", kind ? `Hardpoint: ${kind}. Change in Scene` : "Add a hardpoint in Scene");
      hardpointLink.title = kind ? "Change the hardpoint in Scene" : "Add a ring, bamboo or hashira in Scene";
      hardpointLink.replaceChildren(...(kind
        ? [TOOL_ICONS[kind](), h("span", { className: "pose-hardpoint-name" }, capitalise(kind)), TOOL_ICONS.chevron()]
        : ["+ Hardpoint"]));
    }

    /**
     * The Length slider's range, kept while the same rope stays chosen (so
     * it doesn't move under the finger as the rope changes).
     * @type {{ chosen: object, max: number } | null}
     */
    let lengthRange = null;

    /**
     * The chosen rope's panel (pose-rope-panel.js): its see-saw box, Cinch,
     * Slide (tied to the bamboo) and Add rope, and the setting in play:
     * sliding it along the bamboo, its slack, a two-point rope's length,
     * or a cinch's length (and
     * whether it moves the body).
     * @param {Pose} pose
     */
    function drawRopeOptions(pose) {
      const rope = chosen && !laying ? pose.ropes[chosen.index] : null;
      if (!chosen || !rope) {
        chosenColors.close();
        ropeOptions.replaceChildren(...(laying?.p.length && !drawing ? [laidPointRow(laying)] : []));
        ropeChecks.replaceChildren();
        return;
      }
      const index = chosen.index;
      // Its name and color, in the panel's first row.
      const named = { name: ropeLabel(pose, index, harnessName), onColor: (/** @type {HTMLElement} */ b) => chosenColors.open(b) };
      const letGo = () => {
        chosen = null;
        sliding = null;
        drawAll();
      };
      // The eye: the whole rope drawn see-through, or solid again.
      const seeThrough = { on: !!rope.t, onChange: (/** @type {boolean} */ on) => commit(setSeeThrough(history.pose, index, on)) };
      // Lock lengths: the body moving keeps the rope's lengths (keepLocked).
      const lock = { on: !!rope.f, onChange: (/** @type {boolean} */ on) => commit(setLocked(history.pose, index, on)) };
      // Delete rope: the whole rope, as one change (Undo brings it back).
      const onDelete = () => {
        chosen = null;
        sliding = null;
        commit(removeRope(history.pose, index));
        sayRope("Rope deleted.");
      };
      // The point row, always there: the point chosen (its dot tapped), its
      // layer, points beside it, Remove point; with none, greyed out.
      const k = chosenPoint();
      posed(measuring, pose);
      const none = () => {};
      // ‹ and › choose the point before or after along the rope (its points on the body).
      const along = rope.p.flatMap((_, n) => (onBody(rope, n) ? [n] : []));
      const at = along.indexOf(k);
      const pick = (/** @type {number} */ n) => {
        if (chosen) chosen = { ...chosen, point: n };
        drawAll();
      };
      const point = k < 0 ? { chosen: false, layer: 0, onLayer: none, onBefore: null, onAfter: null, onRemove: none } : {
        chosen: true,
        layer: layerOf(rope.p[k]),
        onPrev: at > 0 ? () => pick(along[at - 1]) : null,
        onNext: at >= 0 && at < along.length - 1 ? () => pick(along[at + 1]) : null,
        place: `Point ${at + 1} of ${along.length}`,
        onLayer: (/** @type {number} */ layer) => commit(setLayer(history.pose, index, k, layer)),
        onBefore: besidePoint(measuring, pose, index, k, -1) ? () => addPointBeside(-1) : null,
        onAfter: besidePoint(measuring, pose, index, k, 1) ? () => addPointBeside(1) : null,
        onRemove: () => takeOutPoint(index, k),
      };
      if (isCinch(rope)) {
        posed(measuring, pose);
        const span = Math.max(1, Math.round(cinchPoints(measuring, pose, index).span));
        // Moving the body: on uplines, keeping their lengths; round the
        // body, drawing the parts it's tied to together.
        const still = !!rope.still;
        const cinch = { still, onStill: (/** @type {boolean} */ on) => commit({
          ...history.pose, ropes: history.pose.ropes.map((r, i) => {
            if (i !== index) return r;
            const { still: _, ...moving } = r;
            return on ? { ...moving, still: /** @type {true} */ (true) } : moving;
          }),
        }) };
        const checks = chosenRopeChecks({ cinch, seesaw: null });
        ropeChecks.replaceChildren(...(checks ? [checks] : []));
        ropeOptions.replaceChildren(...chosenRopeView({
          ...named, color: rope.c, slide: "none", onLetGo: letGo, seeThrough, onDelete, lock, point,
          // Cinch is pressed: tapping it again is done with it.
          onCinch: letGo, onSlide: () => {}, onAddRope: () => {}, cinch,
          settings: slider({
            id: "pose-cinch-length", label: "Length (cm)", min: 0, max: span, value: Math.min(/** @type {number} */ (rope.l), span),
            apply: (p, v) => keepLocked(p, still ? setCinchLength(p, index, v) : cinchBody(p, index, v), undefined, { except: index }),
          }),
        }));
        return;
      }
      const top = rope.p.find((p) => p[0] === "ring" || p[0] === "bamboo")?.[0] ?? "hardpoint";
      const onBamboo = bambooEnd(rope, chosen.segment);
      /** @type {HTMLElement | null} */
      let settings = null;
      if (sliding && pose.bamboo) {
        const { point } = sliding;
        const half = Math.floor(pose.bamboo[4] / 2);
        settings = slider({
          id: "pose-along-bamboo", label: "Position (cm)", min: -half, max: half,
          value: Math.round(rope.p[point][1] / 10), apply: (p, v) => moveAlongBamboo(p, index, point, v),
        });
      } else if (uplineStretch(pose, index, chosen.segment) >= 0) {
        // An upline's hanging stretch has a Length, raising and lowering
        // what it's tied to: shorter lifts it (the other uplines keeping
        // theirs), longer lowers it to the floor, the rest slack.
        const stretch = uplineStretch(pose, index, chosen.segment);
        posed(measuring, pose);
        const now = Math.round(uplineLength(measuring, pose, index, stretch));
        if (lengthRange?.chosen !== chosen) lengthRange = { chosen, max: Math.max(2, 2 * now) };
        settings = slider({
          id: "pose-length", label: "Length (cm)", min: 0, max: lengthRange.max, value: Math.min(now, lengthRange.max),
          apply: (p, v) => keepLocked(p, setUplineLength(p, index, stretch, v), undefined, { except: index }),
          // Let go, a body in the air comes to rest under its lines (pose-hang.js).
          settle: (_before, after) => hang(after),
        });
      } else if (hasLength(rope)) {
        // A rope of two points has a Length: from none to twice as long as
        // it was when chosen, starting in the middle. Shorter moves the
        // body to bring its ends together; longer gives it slack.
        posed(measuring, pose);
        const now = Math.round(ropeLength(measuring, pose, index));
        if (lengthRange?.chosen !== chosen) lengthRange = { chosen, max: Math.max(2, 2 * now) };
        settings = slider({
          id: "pose-length", label: "Length (cm)", min: 0, max: lengthRange.max, value: Math.min(now, lengthRange.max),
          apply: (p, v) => keepLocked(p, setRopeLength(p, index, v), undefined, { except: index }),
        });
      } else if (seesawSides(pose, index)) {
        // A see-saw keeps its whole length: the slider is how much of it is
        // on the start side (the rope's first point up to the hardpoint).
        // Toward Start shortens that side, raising its end, and lowers the
        // other end; let go, it shows where the body got to. (Its whole
        // length changes with the see-saw switched off.)
        posed(measuring, pose);
        const lengths = /** @type {{ start: number, total: number }} */ (seesawLengths(measuring, pose, index));
        if (lengthRange?.chosen !== chosen) lengthRange = { chosen, max: Math.max(2 * SEESAW_END + 2, Math.round(lengths.total)) };
        const [min, max] = [SEESAW_END, lengthRange.max - SEESAW_END];
        settings = slider({
          id: "pose-seesaw-start", label: "Start ◀ ▶ End", min, max, value: clamp(Math.round(lengths.start), [min, max]),
          apply: (p, v) => keepLocked(p, setSeesawStart(p, index, v), undefined, { except: index }),
        });
      } else if (isUpline(rope)) {
        // An upline with nothing on the body to lift (hanging from a spot on
        // a rope that's only between hardpoints), or a see-saw a side of
        // which doesn't reach the body: a Length that only grows, as slack.
        const tapped = hangs(rope, chosen.segment) ? chosen.segment : rope.p.findIndex((_, s) => hangs(rope, s));
        posed(measuring, pose);
        const taut = Math.round(segmentLength(measuring, pose, index, tapped));
        settings = slider({
          id: "pose-length", label: "Length (cm)", min: taut, max: taut + SLACK_RANGE[1], value: taut + (rope.k ?? 0),
          apply: (p, v) => setSlack(p, index, v - taut),
        });
      }
      const seesaw = canSeesaw(rope) ? { over: top, on: !!rope.s, onChange: (/** @type {boolean} */ on) => commit(setSeesaw(history.pose, index, on)) } : null;
      const checks = chosenRopeChecks({ cinch: null, seesaw });
      ropeChecks.replaceChildren(...(checks ? [checks] : []));
      ropeOptions.replaceChildren(...chosenRopeView({
        ...named, color: rope.c, cinch: null, onLetGo: letGo, onCinch: startCinch, onAddRope: startAdded, settings, seeThrough, onDelete, lock, point,
        slide: onBamboo < 0 ? "none" : sliding?.index === index ? "on" : "off",
        onSlide: () => {
          sliding = sliding?.index === index ? null : { index, point: onBamboo };
          drawAll();
        },
      }));
    }

    /**
     * The point row while laying a rope: the point just laid, its layer
     * changed there (a friction tied as it's laid, over or under the rope
     * it crosses), Remove point taking it off as Undo does. Choosing and
     * adding points beside it come once the rope's finished and chosen.
     * @param {Rope} rope the one being laid
     */
    function laidPointRow(rope) {
      const last = rope.p.length - 1;
      const layered = layingKind !== "cinch" && onBody(rope, last);
      return pointRow({
        chosen: true, layer: layerOf(rope.p[last]), onBefore: null, onAfter: null, onRemove: doUndo,
        place: `Point ${last + 1}, the last laid`,
        onLayer: layered ? (layer) => {
          if (!laying) return;
          const tap = pairTaps.at(-1);
          if (layingPair && tap && "layer" in tap) {
            // Two at once: both of the last pair.
            tap.layer = layer;
            rebuildPair();
          } else {
            laying = { ...laying, p: laying.p.map((p, n) => (n === last ? withLayer(p, layer) : p)) };
          }
          drawAll();
        } : null,
      });
    }

    /**
     * The chosen rope's new color: a harness's asks whether its other
     * ropes change too (Whole harness first).
     * @param {Color} c
     */
    async function recolorChosen(c) {
      if (!chosen) return;
      const index = chosen.index;
      const rope = history.pose.ropes[index];
      if (!rope || rope.c === c) return;
      if (rope.g && history.pose.ropes.filter((r) => r.g === rope.g).length > 1) {
        const choice = await choose({
          title: `Make it ${c}?`, message: `This rope is part of your ${harnessName(sourceOf(rope.g))} harness.`,
          choices: [{ label: "Whole harness", value: "all" }, { label: "Just this rope", value: "one" }],
        });
        // Changed meanwhile (an undo, say): left as it is.
        if (!choice || history.pose.ropes[index] !== rope) return;
        commit(choice === "all" ? setGroupColor(history.pose, /** @type {string} */ (rope.g), c) : setRopeColor(history.pose, index, c));
        return;
      }
      commit(setRopeColor(history.pose, index, c));
    }

    /**
     * Opens the Upper or Lower harnesses.
     * @param {"upper" | "lower"} group
     */
    function openHarnesses(group) {
      pickHarness({
        group,
        picture: (harness) => {
          const base = pictureBase(withShape(measuring, newPose(), history.pose.shape));
          return twoPictures(harnessOn(base, harness, "picture"), harness.group === "upper");
        },
        apply: putHarness,
        saveNew: saveHarness,
      });
    }

    /**
     * A harness put on a pose: one that puts the whole body in a position
     * (a built-in's body preset, a saved one's position) at that position's
     * height, moved up or down from the shape it's for to the pose's, as the
     * Body… picker does; one that sets only some parts, with the body's
     * lowest point kept where it was.
     * @param {Pose} before @param {import("./harness.js").Harness} harness @param {string} source
     * @returns {Pose}
     */
    function harnessOn(before, harness, source) {
      posed(measuring, before);
      const after = applyHarness(before, harness, source);
      const shape = bodySetOn(harness);
      return shape ? withShape(measuring, { ...after, shape }, before.shape) : keptLowest(measuring, before, after);
    }

    /**
     * Puts a harness on, as one change (Undo takes it all off): the parts
     * its ropes are on set to its position (harnessOn).
     * @param {import("./harness.js").Harness} harness @param {string} source @param {string} name
     */
    async function putHarness(harness, source, name) {
      // Another harness of its kind on already (an upper body one for an
      // upper body one): take it off first, or add this one on top. Its
      // ropes keep their layers either way.
      let start = history.pose;
      // (A futomomo goes on beside the one on the other leg.)
      const on = harnessesOn(start, harness.group, (s) => groupNamed(s, myPresets)).filter((h) => h.source !== harness.pair);
      if (on.length) {
        const names = [...new Set(on.map((h) => harnessName(h.source)))];
        const words = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
        const choice = await choose({
          title: `Remove ${words}?`,
          message: `${words} ${names.length === 1 ? "is" : "are"} on the figure already. Remove ${names.length === 1 ? "it" : "them"} and put ${name} on, or add ${name} on top.`,
          choices: [{ label: `Remove ${words}`, value: "remove" }, { label: "Add on top", value: "add" }],
        });
        if (!choice || history.pose !== start) return;
        if (choice === "remove") start = removeHarnesses(start, on.map((h) => h.g));
      }
      if (!roomFor(start, harness)) {
        sayRope(`There isn't room for its ropes: a pose can have up to ${MAX_ROPES}.`, true);
        return;
      }
      endRope();
      chosen = null;
      sliding = null;
      commit(harnessOn(start, harness, source), true);
      sayRopeUndo(`${name} added.${setWords(positionLine(harness, myPresets))}`);
    }

    /**
     * Save new preset in a harness picker: some of the pose's ropes kept as
     * a harness (format 2's records only).
     * @param {"upper" | "lower"} group
     * @returns {Promise<boolean>} whether one was saved
     */
    async function saveHarness(group) {
      if (!canSaveHarnesses()) {
        await choose({
          title: "Your journal needs updating first",
          message: "Saving your own harnesses needs your journal on the newer format. Reload the page to update it. The built-in harnesses work now.",
          choices: [], cancelLabel: "OK",
        });
        return false;
      }
      return askHarness({
        pose: history.pose, group, harnessName, positions: myPresets,
        // From the side the view was on (so the ropes in question are likely in it), framed on
        // the figure so they're big enough to tell apart, the joints kept in yellow.
        picture: (pose, highlight) => poseImage(framed(pictureBase(pose, true), pose.camera[0], false, pose.camera[1]), { ...PREVIEW, highlight }),
        save: async (name, harness) => {
          await savePreset("harness", name, harness);
          myPresets = await savedPresets();
        },
      });
    }

    /**
     * Which of a rope's points is the bamboo end of the stretch tapped (or
     * its first on the bamboo, if that stretch isn't one).
     * @param {Rope} rope
     * @param {number} segment
     * @returns {number} the point's index, or -1 if it isn't on the bamboo
     */
    function bambooEnd(rope, segment) {
      const ends = [segment, segment + 1].filter((i) => rope.p[i]?.[0] === "bamboo");
      return ends.length ? ends[0] : rope.p.findIndex((p) => p[0] === "bamboo");
    }

    /**
     * The spot chosen on a rope (the ×), or a cinch's or added rope's first
     * point while it's laid. None while a point is chosen: Cinch and Add
     * rope start from it instead.
     * @returns {RopePoint | null}
     */
    function chosenSpot() {
      if (laying && layingKind !== "rope") return laying.p[0] ?? null;
      if (!chosen || chosenPoint() >= 0) return null;
      return isCinch(current().ropes[chosen.index]) ? null : ropeSpot(chosen.index, chosen.segment, chosen.along);
    }

    /**
     * Where Cinch and Add rope start: the point chosen (white), exactly, or
     * else the × where the rope was tapped.
     * @returns {RopePoint | null}
     */
    function startSpot() {
      if (!chosen) return null;
      const k = chosenPoint();
      return k >= 0 ? pointSpot(history.pose.ropes[chosen.index], chosen.index, k) : ropeSpot(chosen.index, chosen.segment, chosen.along);
    }

    /** "Add cinch": a cinch laid from the chosen point or the ×, point by point, tied when finished. */
    function startCinch() {
      const start = startSpot();
      if (!chosen || !start) return;
      laying = { c: color, w: width, p: [start] };
      layingKind = "cinch";
      chosen = null;
      sliding = null;
      sayRope("");
      drawAll();
    }

    /** "Add rope": a new rope tied on at the chosen point or the ×, laid as any rope is. */
    function startAdded() {
      const start = startSpot();
      if (!chosen || !start) return;
      const problem = cantAddTo(history.pose, chosen.index);
      if (problem) {
        sayRope(problem, true);
        return;
      }
      laying = { c: color, w: width, p: [start] };
      layingKind = "added";
      chosen = null;
      sliding = null;
      sayRope("");
      drawAll();
    }

    /** Drops what's being laid. */
    function cancelRope() {
      laying = null;
      layingPair = null;
      pairTaps = [];
      layingKind = "rope";
      layingTaps = [];
    }

    // --- modes and tools -------------------------------------------------------

    /** @param {"pose" | "rope" | "scene"} next */
    function setMode(next) {
      // A tab tapped while drawing puts the pencil away first.
      if (drawing) setDrawing(false);
      if (next !== "rope") {
        endRope();
        chosen = null;
        sliding = null;
      }
      mode = next;
      poseTab.setAttribute("aria-pressed", String(mode === "pose"));
      ropeTab.setAttribute("aria-pressed", String(mode === "rope"));
      sceneTab.setAttribute("aria-pressed", String(mode === "scene"));
      showPanel();
      if (mode === "rope") setErasing(false);
      drawAll();
    }

    /** The tab's panel, or the pencil's in its place while it's on. */
    function showPanel() {
      posePanel.hidden = drawing || mode !== "pose";
      ropePanel.hidden = drawing || mode !== "rope";
      scene.element.hidden = drawing || mode !== "scene";
      drawPanel.hidden = !drawing;
      ropeChecks.hidden = drawing || mode !== "rope";
    }

    /**
     * The pencil on or off, over whichever tab is shown: while it's on, the
     * marks take the view's taps, so fingers only draw, and its panel
     * takes the tab's place.
     * @param {boolean} on
     */
    function setDrawing(on) {
      drawing = on;
      drawTab.setAttribute("aria-pressed", String(on));
      showPanel();
      marks.svg.classList.toggle("drawing", on);
      if (on) {
        // A rope being laid is finished (or dropped) first, as leaving Rope does.
        endRope();
        setErasingMarks(false);
      }
      drawAll();
    }

    /** @param {boolean} on */
    function setErasingMarks(on) {
      erasingMarks = on;
      marks.svg.classList.toggle("erasing", on);
      markStyle.show(markColor, width, on);
    }

    /** A rope color. @param {Color} c */
    function pickColor(c) {
      color = lastRopeColor = c;
      if (laying) laying = { ...laying, c };
      if (layingPair) layingPair = { ...layingPair, c };
      setErasing(false);
      drawSoon();
    }

    /** The pencil's color. @param {Color} c */
    function pickMarkColor(c) {
      markColor = lastMarkColor = c;
      setErasingMarks(false);
      drawSoon();
    }

    /**
     * A thickness, for one rope or, from the doubled row, two laid at once.
     * Changing between one and two ends what's being laid first.
     * @param {Width} w @param {boolean} [two]
     */
    function pickWidth(w, two = doubled) {
      if (two !== doubled && laying && layingKind === "rope") endRope();
      width = lastWidth = w;
      doubled = lastDoubled = two;
      if (two) wrapping = false;
      if (laying) laying = { ...laying, w };
      if (layingPair) {
        layingPair = { ...layingPair, w };
        rebuildPair();
      }
      setErasing(false);
      setErasingMarks(false);
      drawSoon();
    }

    /** @param {boolean} on */
    function setErasing(on) {
      if (on) {
        endRope();
        chosen = null;
      }
      erasing = on;
      ropeStyle.show(color, width, on, doubled);
      drawAll();
    }

    /**
     * Ends the rope being laid: it's a change if it has two points or more.
     * A cinch is tied, taut (as long as its line), and chosen, to be
     * shortened; one that can't be is kept to go on with when Finish rope
     * was tapped, or dropped (leaving Rope mode, say).
     * @param {boolean} [asked] Finish rope was tapped
     */
    function endRope(asked = false) {
      if (!laying) return;
      const rope = laying;
      const kind = layingKind;
      if (kind === "cinch") {
        const problem = cantCinch(history.pose, rope.p);
        if (problem) {
          if (asked) {
            sayRope(problem, true);
            return;
          }
          cancelRope();
          sayRope("That cinch wasn't finished, so it was left out.");
          return;
        }
        cancelRope();
        const taut = addCinch(history.pose, { c: rope.c, w: rope.w }, rope.p, 0);
        const index = taut.ropes.length - 1;
        posed(measuring, taut);
        commit(setCinchLength(taut, index, Math.round(cinchPoints(measuring, taut, index).span)));
        chosen = { index, segment: 0, along: 0.5 };
        sayRope(pullsUplines(taut.ropes, taut.ropes[index]) ? "Cinch tied. Shorten it to pull the upline aside." : "Cinch tied. Shorten it to draw them together.");
        return;
      }
      const pair = layingPair;
      cancelRope();
      if (pair) {
        // Two laid at once: both go in as one change.
        if (rope.p.length >= 2) commit(finishRope(finishRope(history.pose, rope), pair));
        else if (rope.p.length === 1) sayRope("Ropes need two points or more, so those were left out.");
        return;
      }
      if (rope.p.length >= 2) commit(finishRope(history.pose, rope));
      else if (rope.p.length === 1) sayRope("A rope needs two points or more, so that one was left out.");
    }

    /**
     * Two ropes laid at once: both worked out again from their taps
     * (pose-double.js), each tap's pair across the way they go, touching.
     */
    function rebuildPair() {
      if (!pairTaps.length) {
        laying = layingPair = null;
        return;
      }
      posed(measuring, history.pose);
      const { a, b } = pairPoints(pairTaps, pairGap(ROPE_RADIUS[width]));
      /** @param {import("./pose-double.js").PairPoint} p @returns {RopePoint} */
      const asPoint = (p) => ("point" in p ? p.point : withLayer(bonePoint(p.bone, toBone(measuring, p.bone, new Vector3(...p.at))), p.layer));
      laying = { c: color, w: width, p: a.map(asPoint) };
      layingPair = { c: color, w: width, p: b.map(asPoint) };
    }

    /**
     * A tap while laying two ropes at once: on the body (where, and the way
     * the skin faces), or a hardpoint (both ropes there).
     * @param {import("./pose-scene.js").Hit} hit @param {RopePoint} point what a single rope would get
     */
    function layPair(hit, point) {
      const problem = cantAddToPair({ ropes: history.pose.ropes.length, points: pointCount(history.pose) }, pairTaps.length,
        { ropes: MAX_ROPES, ropePoints: MAX_ROPE_POINTS, points: MAX_POINTS });
      if (problem) {
        sayRope(problem, true);
        return;
      }
      posed(measuring, history.pose);
      /** @param {import("./vendor/three.js").Vector3} v @returns {[number, number, number]} */
      const vec = (v) => [v.x, v.y, v.z];
      pairTaps.push(hit.kind === "body"
        ? { at: vec(hit.point), bone: hit.bone, normal: vec(hit.normal), layer: 0 }
        : { at: vec(ropePoint(measuring, point, history.pose)), point });
      rebuildPair();
      sayRope("");
      drawAll();
    }

    /**
     * Adds this hardpoint in place of any other, or takes it away if it's
     * there (and puts it back where it starts when tapped once more).
     * @param {import("./pose-format.js").Hardpoint} kind
     */
    function toggleHardpoint(kind) {
      endRope();
      chosen = null;
      sliding = null;
      const now = hardpointOf(history.pose);
      const next = now === kind ? null : kind;
      // No question first: rope points that can't move go, and Undo brings them back.
      const lost = hardpointPointsLost(history.pose, next);
      // A new hashira goes just behind the body, wherever it's standing.
      const place = next === "hashira" ? behindBody(measuring, history.pose) ?? undefined : undefined;
      commit(setHardpoint(history.pose, next, place));
      if (now && lost > 0) say(hardpointLostNote(now, lost));
    }

    /** A picture of the pose as it is now, with the pencil marks showing on it. */
    async function picture() {
      const pose = history.pose;
      const blob = await poseImage(pose, PICTURE);
      return marksShow(pose.marks, pose.camera) ? withMarks(blob, /** @type {import("./pose-marks.js").Marks} */ (pose.marks).strokes, PICTURE) : blob;
    }

    let adding = false;
    /**
     * Opened on its own: the pose as it was when last put somewhere (Save
     * pose, or Add to visuals for its picture), so Close only asks when
     * it's changed since.
     * @type {Pose | null}
     */
    let placedPose = null;

    /** "Add to visuals": a picture of the pose as it is now. */
    async function addPicture() {
      if (adding) return;
      if (standalone && place) {
        await placeIt(async () => ({ picture: await picture() }), "Adding a picture to the visuals…");
        return;
      }
      if (!addToVisuals) return;
      adding = true;
      /** @type {HTMLButtonElement} */ (addVisualButton).disabled = true;
      try {
        say("Adding a picture to the visuals…");
        await addToVisuals(await picture());
        say("Added to visuals, as a photo.");
      } catch (err) {
        say(err instanceof Error ? err.message : String(err), true);
      } finally {
        adding = false;
        /** @type {HTMLButtonElement} */ (addVisualButton).disabled = false;
      }
    }

    /**
     * Opened on its own: asks where to put the pose or its picture, and
     * says how it went, the poser staying open.
     * @param {() => Promise<{ pose: Pose } | { picture: Blob }>} make
     * @param {string} working what to say while it's saved
     */
    async function placeIt(make, working) {
      if (!place || adding) return;
      adding = true;
      const buttons = [addVisualButton, /** @type {HTMLButtonElement | null} */ (dialog.querySelector("#pose-save"))];
      for (const b of buttons) if (b) b.disabled = true;
      try {
        const pose = history.pose;
        const placing = await make();
        const placed = await place(placing, () => say(working));
        if (!dialog.open) return; // closed meanwhile (the journal locked)
        say(placed?.text ?? "", placed ? !placed.saved : false);
        if (placed?.saved) placedPose = pose;
      } catch (err) {
        if (dialog.open) say("Couldn't save it: " + (err instanceof Error ? err.message : String(err)), true);
      } finally {
        adding = false;
        for (const b of buttons) if (b) b.disabled = false;
      }
    }

    /** Saves a picture of the pose as it is now to the device, as a PNG. */
    async function download() {
      try {
        saveFile(`notonawa-pose-${today()}.png`, await picture(), "image/png");
      } catch (err) {
        say(err instanceof Error ? err.message : String(err), true);
      }
    }

    // --- taps and drags on the view ---------------------------------------------

    /** @param {number} x @param {number} y CSS px from the canvas's corner */
    function tap(x, y) {
      if (mode === "pose") {
        const hit = view.pick(x, y);
        if (hit?.kind === "body") {
          selected = hit.part;
          drawAll();
        } else if (!hit && selected) {
          // Off the body: the part's let go, and the panel's as it opens.
          selected = null;
          drawAll();
        }
        return;
      }
      if (mode !== "rope") return;
      if (erasing) {
        const hit = view.pick(x, y, { ropes: true });
        if (hit?.kind === "rope") commit(removeRope(history.pose, hit.index));
        return;
      }
      // Laying a cinch: a rope tapped is a spot on it, the body a point on it.
      if (laying && layingKind === "cinch") {
        addCinchPoint(view.pick(x, y, { ropes: true }));
        return;
      }
      // A ‹ or › beside the point chosen adds a point there.
      const side = !laying?.p.length && chosenPoint() >= 0 ? beside.markAt(x, y) : 0;
      if (side) {
        addPointBeside(side);
        return;
      }
      // Not laying a rope: tapping one chooses it (and tapping it again,
      // or anywhere else, lets it go).
      if (!laying?.p.length) {
        const onRope = view.pick(x, y, { ropes: true });
        if (onRope?.kind === "rope") {
          posed(measuring, history.pose);
          chosen = chosen?.index === onRope.index ? null : { index: onRope.index, ...spotOn(measuring, history.pose, onRope.index, onRope.point) };
          sayRope("");
          drawAll();
          return;
        }
        if (chosen) {
          chosen = null;
          drawAll();
          return;
        }
      }
      const hit = view.pick(x, y);
      if (!hit || hit.kind === "rope") return;
      const problem = cantAdd(history.pose, laying);
      if (problem) {
        sayRope(problem, true);
        return;
      }
      const point = hit.kind === "ring" ? RING_POINT
        : hit.kind === "bamboo" ? bambooPoint(hit.along, /** @type {number[]} */ (history.pose.bamboo)[4])
          : hit.kind === "hashira" ? hashiraPoint(hit.mm) : bonePoint(hit.bone, hit.mm);
      // Two ropes at once (the doubled row): new ropes only, not added ones.
      if (doubled && (!laying || layingPair)) {
        layPair(hit, point);
        return;
      }
      let started = laying ?? { c: color, w: width, p: [] };
      // Wrap: a turn (or several) round the part tapped, from the tap.
      const turn = wrapping && hit.kind === "body" ? wrapPoints(hit.bone, hit.point) : [];
      if (started.p.length + Math.max(turn.length, 1) > MAX_ROPE_POINTS && layingKind !== "cinch") {
        // Full: it's finished, and the laying carries on in a new rope tied on at its end.
        const full = started.p.length;
        const { pose: done, next } = carryOn(history.pose, started);
        commit(done);
        started = next;
        layingKind = "added";
        layingTaps = [];
        sayRope(`That rope has ${full} points, as many as one can: it carries on in a new rope tied on at its end.`);
      } else {
        sayRope("");
      }
      layingTaps.push(started.p.length);
      laying = (turn.length ? turn : [point]).reduce(addPoint, started);
      drawAll();
    }

    /**
     * A wrap's points round the part tapped, each kept on that part; none
     * when it can't be wrapped (the tap lays one point).
     * @param {string} bone the part tapped
     * @param {import("./vendor/three.js").Vector3} at where, on its skin
     * @returns {RopePoint[]}
     */
    function wrapPoints(bone, at) {
      posed(measuring, history.pose);
      // Each turn a rope's width along from the last.
      // On the real skin, as the view has it, where the capsules are only near it.
      return wrapRound(skinOf(measuring), bone, at, wrapTurns, ROPE_RADIUS[width] * 2.2, view.skinMeasure(bone))
        .map((v) => bonePoint(bone, toBone(measuring, bone, v)));
    }

    /**
     * The next point of the cinch being laid: a spot on the rope tapped
     * (where it's drawn, nearest the tap), or a point on the body.
     * @param {import("./pose-scene.js").Hit | null} hit
     */
    function addCinchPoint(hit) {
      if (!laying) return;
      /** @type {RopePoint | null} */
      let point = null;
      if (hit?.kind === "rope") {
        posed(measuring, history.pose);
        const { segment, along } = spotOn(measuring, history.pose, hit.index, hit.point);
        point = ropeSpot(hit.index, segment, along);
      } else if (hit?.kind === "body") {
        point = bonePoint(hit.bone, hit.mm);
      } else if (hit) {
        point = hit.kind === "ring" ? RING_POINT : hit.kind === "bamboo" ? ["bamboo", 0, 0, 0] : ["hashira", 0, 0, 0];
      }
      if (!point) return;
      const problem = cantCinchAt(history.pose, point) ?? cantAdd(history.pose, laying);
      if (problem) {
        sayRope(problem, true);
        return;
      }
      layingTaps.push(laying.p.length);
      laying = addPoint(laying, point);
      sayRope("");
      drawAll();
    }

    /** The pointers down on the view, where each started and is now. @type {Map<number, { x0: number, y0: number, x: number, y: number }>} */
    const pointers = new Map();
    let dragged = false;
    /**
     * A limb being dragged (Pose mode, one finger that started on an arm or
     * a leg): the part held, the point held on it, and the flat surface
     * facing the camera it moves on. The head held moves the whole body up
     * and down (its Height), on an upright surface facing the camera.
     * @type {{ bone: string, cm: [number, number, number], through: import("./vendor/three.js").Vector3,
     *   normal: import("./vendor/three.js").Vector3, lifting?: boolean } | null}
     */
    let limb = null;
    /** The dragged limb's pose, before any see-saw follows it. @type {Pose | null} */
    let limbPose = null;
    /** The drag's last step a locked rope held, while dragging. @type {Pose | null} */
    let limbHeld = null;
    /**
     * A point of the chosen rope held by its dot (Rope mode): dragged, it
     * moves over the skin; tapped, it's chosen.
     * @type {{ index: number, k: number } | null}
     */
    let held = null;
    /** The two-finger gesture's last spread and middle. @type {{ spread: number, x: number, y: number } | null} */
    let pinch = null;

    /**
     * The limb under a finger put down, to drag (and it's selected, so its
     * sliders show), or null for anything else, which turns the view.
     * @param {number} x @param {number} y CSS px from the canvas's corner
     */
    function grab(x, y) {
      const hit = view.pick(x, y);
      if (hit?.kind !== "body") return null;
      const cm = /** @type {[number, number, number]} */ (hit.mm.map((n) => n / 10));
      if (hit.bone === "head") {
        // Upright, so only up and down counts; a view from straight above
        // has none, and turns instead.
        const { direction } = view.ray(x, y);
        const normal = direction.clone().set(direction.x, 0, direction.z);
        if (normal.length() < 0.1) return null;
        return { bone: "head", cm, through: hit.point, normal: normal.multiplyScalar(1 / normal.length()), lifting: true };
      }
      if (!canDrag(hit.bone)) return null;
      return { bone: hit.bone, cm, through: hit.point, normal: view.ray(x, y).direction };
    }

    /** @param {PointerEvent} event */
    const local = (event) => {
      const box = view.canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const twoFingers = () => {
      const [a, b] = [...pointers.values()];
      return { spread: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };

    view.canvas.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      view.canvas.setPointerCapture(event.pointerId);
      const { x, y } = local(event);
      pointers.set(event.pointerId, { x0: x, y0: y, x, y });
      if (pointers.size === 1) {
        dragged = false;
        limb = mode === "pose" ? grab(x, y) : null;
        const k = mode === "rope" && chosen && !laying && !sliding && !erasing && !drawing ? view.handleAt(x, y) : -1;
        held = k >= 0 && chosen ? { index: chosen.index, k } : null;
      }
      if (pointers.size === 2) {
        // A second finger turns a limb's drag into a pinch, putting it back.
        if (limb || held) {
          limb = null;
          limbPose = limbHeld = null;
          held = null;
          draft = null;
          drawAll();
        }
        dragged = true;
        pinch = twoFingers();
      }
    });
    view.canvas.addEventListener("pointermove", (event) => {
      const p = pointers.get(event.pointerId);
      if (!p) return;
      const { x, y } = local(event);
      const dx = x - p.x, dy = y - p.y;
      p.x = x;
      p.y = y;
      const [yaw, pitch, distance, height, tx, tz] = current().camera;
      if (pointers.size >= 2 && pinch) {
        // Pinching zooms; the fingers' middle moving drags the view along
        // with it, as far in the room as on the screen.
        const now = twoFingers();
        const zoom = pinch.spread / Math.max(now.spread, 1);
        const cm = distance * PAN_PER_PX / Math.max(view.canvas.getBoundingClientRect().height, 1);
        const panned = panCamera(setCamera(current(), [yaw, pitch, distance * zoom, height, tx, tz]),
          -(now.x - pinch.x) * cm, (now.y - pinch.y) * cm);
        lookAt(panned.camera);
        pinch = now;
        return;
      }
      if (!dragged && Math.hypot(x - p.x0, y - p.y0) < DRAG_START) return;
      dragged = true;
      if (limb) {
        // The part dragged is selected, so its sliders show the angles after.
        selected = limb.bone;
        const target = onPlane(view.ray(x, y), limb.through, limb.normal);
        if (target && limb.lifting) {
          // Only the height: the head and chest stay as they are.
          draft = grounded(measuring, history.pose, keepLocked(history.pose, setLift(history.pose, Math.round(history.pose.lift + target.y - limb.through.y)), ["lift"]));
          drawSoon();
        } else if (target) {
          limbPose = dragTo(limbPose ?? history.pose, limb.bone, limb.cm, target, { from: history.pose });
          // See-saws keep their length; a locked rope holds what it ties:
          // only the limb's own joints give (the other leg follows), and the
          // drag carries on from where it held, a small step at a time, so
          // it can't wander off where the rope can't go.
          const kept = keepLocked(history.pose, keepSeesaws(history.pose, limbPose, dragJoints(limb.bone)), limbJoints(limb.bone),
            { from: limbHeld ?? history.pose });
          if (lockedStretches(history.pose).length) limbPose = limbHeld = kept;
          draft = grounded(measuring, history.pose, kept);
          drawSoon();
        }
        return;
      }
      if (held) {
        const point = history.pose.ropes[held.index]?.p[held.k];
        if (point?.[0] === ROPE) {
          // Where a cinch or added rope is tied on: it slides along the
          // rope under the finger, its own or another it can be tied to.
          const hit = view.pick(x, y, { ropes: true, skip: held.index });
          if (hit?.kind === "rope") {
            posed(measuring, history.pose);
            const { segment, along } = spotOn(measuring, history.pose, hit.index, hit.point);
            const next = moveSpot(history.pose, held.index, held.k, ropeSpot(hit.index, segment, along));
            if (next !== history.pose) {
              draft = next;
              drawSoon();
            }
          }
          return;
        }
        // The point follows the finger over the skin; off the body, it stays where it last was.
        const hit = view.pick(x, y);
        if (hit?.kind === "body") {
          draft = movePoint(history.pose, held.index, held.k, bonePoint(hit.bone, hit.mm));
          drawSoon();
        }
        return;
      }
      lookAt([yaw - dx * 0.45, pitch + dy * 0.35, distance, height, tx, tz]);
    });
    /** @param {PointerEvent} event */
    const lift = (event) => {
      const p = pointers.get(event.pointerId);
      if (!p) return;
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinch = null;
      if (limb) {
        const held = limb.bone, lifting = limb.lifting;
        limb = null;
        limbPose = limbHeld = null;
        // A limb dragged is one change, any clash settled (pose-contact.js);
        // the body lifted by its head, one change too; let go of with a
        // cancel, it's put back.
        if (draft && event.type === "pointerup") {
          commit(lifting ? draft : settle(history.pose, draft, dragJoints(held)));
        } else if (draft) {
          draft = null;
          drawAll();
        }
      }
      if (held) {
        const { k } = held;
        held = null;
        if (event.type === "pointerup" && dragged && draft) {
          // Moved: one change. Its place along the rope is the same, so cinches on it stay.
          if (chosen) chosen = { ...chosen, point: k };
          commit(draft);
        } else if (event.type === "pointerup" && !dragged) {
          // Tapped: the point's chosen (again, it's let go).
          if (chosen) chosen = { ...chosen, point: chosen.point === k ? undefined : k };
          drawAll();
        } else if (draft) {
          draft = null;
          drawAll();
        }
        return;
      }
      if (event.type === "pointerup" && !dragged && pointers.size === 0) tap(p.x, p.y);
    };

    /**
     * Takes a point out of the chosen rope (Remove point). What's tied on
     * that rope stays where it is on it (the two stretches by the point
     * joined, by their lengths as drawn), unless the whole rope goes; Undo
     * brings it all back.
     * @param {number} index the rope's @param {number} k the point's
     */
    function takeOutPoint(index, k) {
      const before = history.pose.ropes;
      const whole = before[index].p.length <= 2;
      let fraction = 0.5;
      if (!whole && k > 0 && k < before[index].p.length - 1) {
        posed(measuring, history.pose);
        const a = segmentLength(measuring, history.pose, index, k - 1), b = segmentLength(measuring, history.pose, index, k);
        if (a + b > 0) fraction = a / (a + b);
      }
      const next = removePoint(history.pose, index, k, fraction);
      // Still there: the rope stays chosen, on a stretch it still has, no point chosen.
      chosen = whole || !chosen ? null : { index: chosen.index, along: chosen.along, segment: Math.min(chosen.segment, next.ropes[index].p.length - 2) };
      commit(next);
      sayRope(pointGoneNote(before.length - next.ropes.length - (whole ? 1 : 0), whole));
    }
    view.canvas.addEventListener("pointerup", lift);
    view.canvas.addEventListener("pointercancel", lift);
    view.canvas.addEventListener("wheel", (event) => {
      event.preventDefault();
      const [yaw, pitch, distance, height, tx, tz] = current().camera;
      lookAt([yaw, pitch, distance * (1 + Math.sign(event.deltaY) * 0.1), height, tx, tz]);
    }, { passive: false });
    // No scrolling, zooming the page or the iPhone's hold menu on the view.
    view.canvas.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
    view.canvas.addEventListener("contextmenu", (event) => event.preventDefault());

    // --- the pencil ---------------------------------------------------------------

    /** The mark being drawn. @type {Stroke | null} */
    let markLine = null;
    /** The marks while the eraser is dragged, one change when it lifts. @type {Stroke[] | null} */
    let erasedMarks = null;
    let markPointer = -1;
    /** @param {PointerEvent} event @returns {[number, number]} */
    const markPoint = (event) => {
      const box = marks.svg.getBoundingClientRect();
      return toViewUnits(event.clientX - box.left, event.clientY - box.top, box);
    };
    /** The marks showing now. */
    const shownMarks = () => (marksShow(history.pose.marks, history.pose.camera)
      ? /** @type {import("./pose-marks.js").Marks} */ (history.pose.marks).strokes : []);
    /** @param {[number, number]} point */
    const eraseMark = (point) => {
      if (!erasedMarks) return;
      const i = markAt(erasedMarks, point);
      if (i < 0) return;
      erasedMarks = erasedMarks.filter((_, j) => j !== i);
      marks.draw(erasedMarks);
    };
    marks.svg.addEventListener("pointerdown", (event) => {
      if (!drawing || markPointer !== -1 || (event.pointerType === "mouse" && event.button !== 0)) return;
      event.preventDefault();
      markPointer = event.pointerId;
      marks.svg.setPointerCapture(event.pointerId);
      if (erasingMarks) {
        erasedMarks = shownMarks();
        eraseMark(markPoint(event));
        return;
      }
      markLine = { c: markColor, w: width, p: markPoint(event) };
      drawSoon();
    });
    marks.svg.addEventListener("pointermove", (event) => {
      if (event.pointerId !== markPointer) return;
      const events = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
      for (const e of events.length ? events : [event]) {
        const [x, y] = markPoint(e);
        if (erasedMarks) eraseMark([x, y]);
        else if (markLine) {
          const p = markLine.p;
          if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) >= MARK_STEP) p.push(x, y);
        }
      }
      if (markLine) drawSoon();
    });
    /** @param {PointerEvent} event */
    const endMark = (event) => {
      if (event.pointerId !== markPointer) return;
      markPointer = -1;
      if (erasedMarks) {
        const left = erasedMarks;
        erasedMarks = null;
        if (left.length !== shownMarks().length) {
          commit({ ...history.pose, marks: { camera: [...history.pose.camera], strokes: left } });
        } else drawSoon();
        return;
      }
      const line = markLine;
      markLine = null;
      if (line) commit({ ...history.pose, marks: addMark(history.pose.marks, history.pose.camera, line) });
    };
    marks.svg.addEventListener("pointerup", endMark);
    marks.svg.addEventListener("pointercancel", endMark);
    marks.svg.addEventListener("touchstart", (event) => event.preventDefault(), { passive: false });
    marks.svg.addEventListener("contextmenu", (event) => event.preventDefault());

    // --- leaving -----------------------------------------------------------------

    async function cancel() {
      const unchanged = standalone ? history.pose === placedPose || (!placedPose && history.past.length === 0 && !restored)
        : history.past.length === 0 && !restored;
      if (!unchanged || laying?.p.length) {
        const choice = await choose(standalone ? {
          title: "Close the poser?",
          message: placedPose
            ? "What you've changed since you last saved or added it isn't saved: Save pose or Add to visuals keeps it."
            : "This pose isn't saved yet: Save pose or Add to visuals keeps it, and Download keeps a picture of it.",
          choices: [{ label: "Close", value: "discard", style: "solid-danger" }],
        } : {
          title: "Discard your changes?",
          message: "What you've changed since opening this won't be saved.",
          choices: [{ label: "Discard changes", value: "discard", style: "solid-danger" }],
        });
        if (choice !== "discard") return;
      }
      dialog.close();
    }

    function save() {
      if (standalone) {
        endRope();
        placeIt(async () => ({ pose: forSaving(history.pose) }), "Saving the pose…");
        return;
      }
      endRope();
      result = forSaving(history.pose);
      dialog.close();
    }

    document.body.append(dialog);
    dialog.showModal();
    // The screen stays on while the poser is open.
    const letSleep = keepAwake();
    resized.observe(frame);
    setMode("pose");
    setErasing(false);
  });
}
