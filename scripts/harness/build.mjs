// Builds the built-in harnesses (public/js/harness-data.js) on the real
// body (scripts/harness/lib.mjs), in each one's arms position, from how
// each is tied (the steps are in the comments).
//   node scripts/harness/build.mjs            writes public/js/harness-data.js
//   node scripts/harness/build.mjs --json DIR also each one's drawing data (render.py draws it)
import { writeFileSync, mkdirSync } from "node:fs";
import { newPose, withPosture } from "../../public/js/pose-format.js";
import { ARMS_PRESETS, withArmsPreset, ARM_JOINTS } from "../../public/js/figure-rig.js";
import { DEFAULT_SHAPE } from "../../public/js/figure-body.js";
import { Vector3 } from "../../public/js/vendor/three.js";
import { figure, sliceLoop, skinLine, point, planeLoop, joint, onParts, V } from "./lib.mjs";
import { ropePoint } from "../../public/js/pose-skeleton.js";
import { dump } from "./render.mjs";

const TRUNK_ARMS = ["chest", "spine", "l_shoulder", "r_shoulder"];
const TRUNK = ["chest", "spine"];
const FOREARMS = ["l_elbow", "r_elbow", "l_wrist", "r_wrist"];

const rope = (points, more = {}) => ({ c: "jute", w: 2, f: true, p: points, ...more });
const pts = (fig, list, layer = 0, only = null) => list.map((x) => point(fig, x, layer, only));

/** A pose in an arms preset, on the default body. */
function posedIn(armsName) {
  const base = newPose();
  const arms = ARMS_PRESETS.find((a) => a.name === armsName);
  return arms ? withPosture(base, withArmsPreset(base, arms)) : base;
}

function boxtie() {
  const pose = posedIn("Boxtie");
  const fig = figure(pose);
  // The wrists: three turns round both forearms, stacked behind the back, then the stem up the spine.
  const cuff = [-1.6, 0, 1.6].flatMap((x) => sliceLoop(fig, FOREARMS, 0, x + 1, { n: 12, start: [1, 0], out: 0.7 }));
  const stem = skinLine(fig, TRUNK, [[0, 128, "back"], [0, 143, "back"]]);
  // Upper band: twice round the chest above the bust and over both upper arms, back to the stem.
  const upper = [143, 141.4].flatMap((y) => sliceLoop(fig, TRUNK_ARMS, 1, y, { n: 30, start: [0, -1] }));
  const r1 = rope([...pts(fig, cuff), ...pts(fig, stem), ...pts(fig, upper), ...pts(fig, stem.slice(-1))]);
  // Lower band: twice round under the bust and over the arms, from the stem.
  const lower = [131, 129.4].flatMap((y) => sliceLoop(fig, TRUNK_ARMS, 1, y, { n: 30, start: [0, -1] }));
  const r2 = rope([...pts(fig, lower), ...pts(fig, lower.slice(0, 1))]);
  // Shoulder lines: from the top of the stem over the left shoulder, a bar
  // across under the collarbones, back over the right shoulder: a V behind.
  const yoke = skinLine(fig, TRUNK_ARMS, [[0, 145, "back"], [6, 151, "back"], [10, 157, "top", -3], [10.5, 151, "front"],
    [10, 148, "front"], [-10, 148, "front"], [-10.5, 151, "front"], [-10, 157, "top", -3], [-6, 151, "back"], [0, 145, "back"]], { out: 1.1 });
  const r3 = rope(pts(fig, yoke, 1, TRUNK));
  // The X: from each end of the bar down across the sternum to the lower band's other side.
  const x1 = rope(pts(fig, skinLine(fig, TRUNK, [[9.5, 147.5, "front"], [-12, 131, "front"]]), 1, TRUNK));
  const x2 = rope(pts(fig, skinLine(fig, TRUNK, [[-9.5, 147.5, "front"], [12, 131, "front"]]), 2, TRUNK));
  return { key: "boxtie", name: "Boxtie", group: "upper", arms: "Boxtie", pose, ropes: [r1, r2, r3, x1, x2] };
}

function butterfly() {
  const pose = posedIn("At sides");
  const fig = figure(pose);
  const WAIST = ["spine", "pelvis"];
  // A bight over one shoulder and down across the front under the other
  // breast, the second the same the other way, crossing at the front; both
  // traced again (doubled), meeting in one knot between the shoulder blades.
  const strap = (s) => skinLine(fig, TRUNK, [[0, 138, "back"], [6 * s, 150, "back"], [9 * s, 157, "top", -3], [9.5 * s, 150, "front"], [-11 * s, 128.5, "front"]], { out: 1.1 });
  const straps = [1, -1].flatMap((s) => [0, 1].map((twice) => rope(pts(fig, strap(s).map((x) => (twice ? { ...x, p: x.p.clone().setX(x.p.x + 0.9 * s) } : x)), 1, TRUNK))));
  // The chest band under the pecs, doubled, hitched at the back knot.
  const chest = rope(pts(fig, [127.5, 126].flatMap((y) => sliceLoop(fig, TRUNK, 1, y, { n: 26, start: [0, -1] })), 0, TRUNK));
  // A hojo cuff round the waist, the stem down from the back knot locked to it.
  const waist = rope(pts(fig, [114, 112.5].flatMap((y) => sliceLoop(fig, WAIST, 1, y, { n: 24, start: [0, -1] })), 0, WAIST));
  const stem = rope(pts(fig, skinLine(fig, [...TRUNK, "pelvis"], [[0, 138, "back"], [0, 113, "back"]]), 1, [...TRUNK, "pelvis"]));
  // The front diamond: from the chest band down to a cow hitch on the waist rope and back up.
  const diamond = rope(pts(fig, skinLine(fig, [...TRUNK, "pelvis"], [[8, 126.5, "front"], [0, 113.5, "front"], [-8, 126.5, "front"]]), 1, [...TRUNK, "pelvis"]));
  // Upper wraps: from the stem round each side, catching the shoulder strap and pulling it out from the neck.
  const wrap = (s) => rope(pts(fig, skinLine(fig, TRUNK, [[1 * s, 133, "back"], [11 * s, 135, "back"], [0, 137.5, s > 0 ? "left" : "right", 0], [11.5 * s, 141, "front"], [6.5 * s, 145.5, "front"]]), 2, TRUNK));
  return { key: "butterfly", name: "Butterfly", group: "upper", arms: null, pose, ropes: [...straps, chest, waist, stem, diamond, wrap(1), wrap(-1)] };
}

/** The Tenshi's (Tifereth's) arms: each closed, the forearm folded right up against the upper arm, the elbows down and a little back. */
const CLOSED_ARMS = { l_shoulder: [-18, 8, 0], l_elbow: [155], r_shoulder: [-18, 8, 0], r_elbow: [155] };

function tenshi() {
  const base = newPose();
  const pose = { ...base, joints: { ...base.joints, ...CLOSED_ARMS } };
  const fig = figure(pose);
  const ropes = [];
  /** @type {Record<number, { p: Vector3 }>} */
  const backOf = {};
  for (const s of [1, -1]) {
    const side = s > 0 ? "l" : "r";
    const sh = joint(fig, `${side}_shoulder`), el = joint(fig, `${side}_elbow`), wr = joint(fig, `${side}_wrist`);
    const arm = [`${side}_shoulder`, `${side}_elbow`];
    // A loose single column tie on the wrist.
    const fore = wr.clone().sub(el);
    const sct = [0, 1].flatMap((k) => planeLoop(fig, [`${side}_elbow`], el.clone().lerp(wr, 0.8 + 0.05 * k), fore, { n: 12 }));
    // The arm closed and wrapped loosely, near the wrist and nearer the
    // elbow, each set locked with an X friction on the outside.
    const upperArm = el.clone().sub(sh);
    const sets = [0.45, 0.78].map((f) => [0, 1].flatMap((k) => planeLoop(fig, arm, sh.clone().lerp(el, f + 0.03 * k), upperArm, { n: 16, out: 0.9 })));
    ropes.push(rope([...pts(fig, sct), ...pts(fig, sets[0]), ...pts(fig, sets[1])]));
    // The munter and the Yuki knot on the outside of the arm, joining the two sets.
    const outside = new Vector3(s, 0, -0.4);
    const top = sets[0].reduce((a, b) => (b.p.dot(outside) > a.p.dot(outside) ? b : a));
    const bottom = sets[1].reduce((a, b) => (b.p.dot(outside) > a.p.dot(outside) ? b : a));
    ropes.push(rope(pts(fig, [top, bottom], 1, arm)));
    // Where the leftover rope leaves the elbow wrap for the back.
    backOf[s] = sets[1].reduce((a, b) => (b.p.x * s < a.p.x * s && b.p.z < a.p.z + 2 ? b : a));
  }
  // The two arms' leftover rope through each other's Yuki knot and twisted
  // together: a bridge across the back between the elbows.
  const y = (backOf[1].p.y + backOf[-1].p.y) / 2;
  for (const dy of [-0.7, 0.7]) {
    const across = skinLine(fig, TRUNK, [[8, y + dy, "back"], [0, y - dy, "back"], [-8, y + dy, "back"]]);
    ropes.push(rope([point(fig, backOf[1], 1), ...pts(fig, across, 1, TRUNK), point(fig, backOf[-1], 1)]));
  }
  return { key: "tenshi", name: "Tenshi", group: "upper", arms: "Arms closed", pose, ropes };
}

function tengu() {
  const pose = posedIn("Tengu");
  const fig = figure(pose);
  // Loops round a limb alone are laid on the straight body, arms down, and
  // the skin carries them into the position (the upper arms here are turned
  // right round, and points worked back from there come out wrong).
  const straight = figure(newPose());
  const at = (/** @type {any} */ p) => ropePoint(fig.skeleton, p, pose);
  const ropes = [];
  /** @type {Record<number, any[]>} */
  const bicep = {};
  /** @type {Record<number, any[]>} */
  const wrist = {};
  for (const s of [1, -1]) {
    const side = s > 0 ? "l" : "r";
    const sh = joint(straight, `${side}_shoulder`), el = joint(straight, `${side}_elbow`), wr = joint(straight, `${side}_wrist`);
    // A single column tie on one bicep, a hojo cuff on the other.
    bicep[s] = pts(straight, [0, 1, 2].flatMap((k) => planeLoop(straight, [`${side}_shoulder`], sh.clone().lerp(el, 0.55 + 0.04 * k), el.clone().sub(sh), { n: 14 })));
    wrist[s] = pts(straight, [0, 1].flatMap((k) => planeLoop(straight, [`${side}_elbow`], el.clone().lerp(wr, 0.85 + 0.05 * k), wr.clone().sub(el), { n: 12 })));
  }
  /** The point of a loop, posed, furthest a way. @param {any[]} loop @param {(p: Vector3) => number} by */
  const most = (loop, by) => loop.reduce((a, b) => (by(at(b)) > by(at(a)) ? b : a));
  const inner = (/** @type {number} */ s) => most(bicep[s].slice(0, 14), (p) => -p.x * s - Math.max(0, p.z) * 2);
  const yStem = (at(inner(1)).y + at(inner(-1)).y) / 2;
  // The horizontal stem across the back between them, doubled, a half hitch in the middle.
  const stem = (/** @type {number} */ dy) => [inner(1), ...pts(fig, skinLine(fig, TRUNK, [[9, yStem + dy, "back"], [-9, yStem + dy, "back"]]), 1, TRUNK), inner(-1)];
  ropes.push(rope([...bicep[1], ...stem(0.6), ...bicep[-1]]), rope(stem(-0.6)));
  // The top wrap: twice round the shoulders, over both upper arms and across the chest above the bust.
  const shoulders = (/** @type {Vector3} */ p) => Math.abs(p.x) < 21;
  ropes.push(rope(pts(fig, [149, 147.4].flatMap((y) => sliceLoop(fig, TRUNK_ARMS, 1, y, { n: 30, start: [0, -1], keep: shoulders })), 0, TRUNK)));
  // Locked to the stem at the back.
  ropes.push(rope(pts(fig, skinLine(fig, TRUNK, [[0, 147, "back"], [0, yStem, "back"]]), 2, TRUNK)));
  // The lower wrap round the chest under the bust (inside the arms), doubled.
  ropes.push(rope(pts(fig, [127, 125.5].flatMap((y) => sliceLoop(fig, TRUNK, 1, y, { n: 26, start: [0, -1] })), 0, TRUNK)));
  // A small stem on the front between the top and bottom wraps.
  ropes.push(rope(pts(fig, skinLine(fig, TRUNK, [[0, 148, "front"], [0, 126, "front"]]), 1, TRUNK)));
  // Over each shoulder from the back to the top of the front stem: a V behind.
  for (const s of [1, -1]) {
    ropes.push(rope(pts(fig, skinLine(fig, TRUNK, [[0, yStem + 1, "back"], [6 * s, 151, "back"], [8 * s, 157, "top", -3], [7 * s, 151, "front"], [0.6 * s, 146, "front"]], { out: 1.1 }), 2, TRUNK)));
  }
  // Hojo cuffs on the wrists, the palms caught, their lines down to the top wrap's friction at the back.
  for (const s of [1, -1]) {
    const leave = most(wrist[s], (p) => -p.z);
    const down = skinLine(fig, TRUNK, [[9 * s, 148.5, "back"], [1 * s, 146, "back"]]);
    ropes.push(rope([...wrist[s], leave, ...pts(fig, down, 2, TRUNK)]));
  }
  return { key: "tengu", name: "Tengu", group: "upper", arms: "Tengu", pose, ropes };
}

/**
 * A place off the skin (a stem running between the arms), kept on the
 * nearest of these parts' vertices' bone, so it moves with them.
 * @param {any} fig @param {string[]} names @param {Vector3} p
 */
function inAir(fig, names, p) {
  let best = -1, d = Infinity;
  for (const v of onParts(names)) {
    const q = V(fig.skin, v).distanceTo(p);
    if (q < d) [best, d] = [v, q];
  }
  return { p, v: best };
}

function strappado() {
  const pose = posedIn("Strappado");
  const fig = figure(pose);
  const wl = joint(fig, "l_wrist"), wr = joint(fig, "r_wrist"), el = joint(fig, "l_elbow"), er = joint(fig, "r_elbow");
  const wrists = wl.clone().add(wr).multiplyScalar(0.5);
  const elbows = el.clone().add(er).multiplyScalar(0.5);
  // A double column tie round both wrists, three turns, just above the hands.
  const along = elbows.clone().sub(wrists);
  const cuff = [0.08, 0.12, 0.16].flatMap((f) => planeLoop(fig, FOREARMS, wrists.clone().lerp(elbows, f), along, { n: 14, reach: 12 }));
  const top = cuff.reduce((a, b) => (b.p.z < a.p.z ? b : a));
  // The stem: from the wrists up between the arms to the back, under the shoulder blades.
  const backAt = (/** @type {number} */ y) => skinLine(fig, TRUNK, [[0, y, "back"], [0, y - 0.1, "back"]])[0];
  const join = backAt(141);
  const STEM = [...FOREARMS, "l_shoulder", "r_shoulder", ...TRUNK];
  const stemUp = (/** @type {number} */ dx) => [0.25, 0.5, 0.75].map((f) => {
    const p = wrists.clone().lerp(elbows, f).setX(dx);
    p.z -= 1.2;
    return inAir(fig, STEM, p);
  });
  const upper = (/** @type {number} */ dx) => {
    const p = elbows.clone().lerp(join.p, 0.5).setX(dx);
    p.z -= 0.8;
    return inAir(fig, STEM, p);
  };
  // The top wrap: twice round the shoulders and chest above the bust,
  // over both upper arms, in reverse tension (doubled), back to the stem.
  const topWrap = [143.5, 142, 140.5].flatMap((y) => sliceLoop(fig, TRUNK_ARMS, 1, y, { n: 30, start: [0, -1] }));
  const r1 = rope([...pts(fig, cuff), point(fig, top), ...pts(fig, stemUp(-0.5)), point(fig, upper(-0.5)),
    ...pts(fig, [join, ...topWrap, join], 1, TRUNK)]);
  // Locked at the top (a full turn and an L friction), the bight brought
  // back down the stem to the wrists and up again: the doubled stem.
  const r2 = rope([...pts(fig, [join], 2, TRUNK), point(fig, upper(0.6)), ...pts(fig, [...stemUp(0.6)].reverse()), point(fig, top, 1),
    ...pts(fig, stemUp(1.2)), point(fig, upper(1.2)), ...pts(fig, [backAt(138.5)], 2, TRUNK)]);
  const ropes = [r1, r2];
  // A hojo cuff on each upper arm above the elbow, the rope passing
  // behind the stem between them, locked to the stem with a half moon
  // friction. Loops round a limb alone are laid on the straight body, arms
  // down, and the skin carries them into the position (as Tengu's are).
  const straight = figure(newPose());
  const limbLoop = (/** @type {string} */ bone, /** @type {string} */ to, /** @type {number[]} */ at, /** @type {number} */ n) => {
    const a = joint(straight, bone), b = joint(straight, to);
    return pts(straight, at.flatMap((f) => planeLoop(straight, [bone], a.clone().lerp(b, f), b.clone().sub(a), { n, out: 0.9 })), 1, [bone]);
  };
  const cuffs = { 1: limbLoop("l_shoulder", "l_elbow", [0.66, 0.71], 14), [-1]: limbLoop("r_shoulder", "r_elbow", [0.66, 0.71], 14) };
  const mid = inAir(fig, STEM, elbows.clone().lerp(join.p, 0.62).setX(0));
  ropes.push(rope([...cuffs[1], point(fig, mid, 2), ...cuffs[-1], point(fig, mid, 3)]));
  // The half moon: round the stem and both cuffs' lines.
  ropes.push(rope([point(fig, inAir(fig, STEM, mid.p.clone().setX(3)), 3), point(fig, inAir(fig, STEM, mid.p.clone().setX(-3)), 3),
    point(fig, inAir(fig, STEM, mid.p.clone().setY(mid.p.y - 1.5).setX(0)), 3)]));
  // Lower cuffs round each forearm and the stem, doubled, locked with a
  // full turn round the stem; then the rest wrapped down the stem to the
  // wrists and locked off.
  const fores = { 1: limbLoop("l_elbow", "l_wrist", [0.32, 0.38], 12), [-1]: limbLoop("r_elbow", "r_wrist", [0.32, 0.38], 12) };
  const low = stemUp(0)[2];
  const spiral = [0.68, 0.56, 0.44, 0.32, 0.2].map((f, i) => {
    const p = wrists.clone().lerp(elbows, f).setX(i % 2 ? 1.6 : -1.6);
    p.z -= 2;
    return inAir(fig, STEM, p);
  });
  ropes.push(rope([point(fig, low, 3), ...fores[1], point(fig, low, 3), ...fores[-1], point(fig, low, 3),
    ...pts(fig, spiral, 3), point(fig, top, 2)]));
  return { key: "strappado", name: "Strappado", group: "upper", arms: "Strappado", pose, ropes };
}

const HARNESSES = [boxtie, tengu, tenshi, strappado, butterfly];

const args = process.argv.slice(2);
const json = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const built = HARNESSES.map((make) => make()).filter((h) => !only || h.key === only);
if (json) {
  mkdirSync(json, { recursive: true });
  for (const h of built) {
    dump({ ...h.pose, ropes: h.ropes }, `${json}/${h.key}.json`);
    writeFileSync(`${json}/${h.key}.pose.json`, JSON.stringify({ ...h.pose, ropes: h.ropes }));
  }
}
if (!only) {
  const out = built.map(({ key, name, group, arms, pose, ropes }) => ({
    key, name, group, arms, shape: [...DEFAULT_SHAPE],
    joints: Object.fromEntries(ARM_JOINTS.map((j) => [j, pose.joints[j]])), ropes,
  }));
  writeFileSync("public/js/harness-data.js", `// Generated by scripts/harness/build.mjs: never edit. The built-in harnesses
// (harness.js): each one's ropes as the poser keeps them, tied on the default
// body in its arms position.

/** @type {readonly import("./harness.js").Harness[]} */
export const BUILT_IN_HARNESSES = Object.freeze(${JSON.stringify(out)});
`);
}
