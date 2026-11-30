// Builds the built-in harnesses (public/js/harness-data.js) on the real
// body (scripts/harness/lib.mjs), in each one's arms position, from how
// each is tied (the steps are in the comments).
//   node scripts/harness/build.mjs            writes public/js/harness-data.js
//   node scripts/harness/build.mjs --json DIR also each one's drawing data (render.py draws it)
import { writeFileSync, mkdirSync } from "node:fs";
import { newPose, withPosture, MAX_ROPE_POINTS, ropeSpot } from "../../public/js/pose-format.js";
import { ARMS_PRESETS, withArmsPreset, ARM_JOINTS } from "../../public/js/figure-rig.js";
import { DEFAULT_SHAPE } from "../../public/js/figure-body.js";
import { Vector3 } from "../../public/js/vendor/three.js";
import { figure, sliceLoop, skinLine, point, planeLoop, joint, onParts, V } from "./lib.mjs";
import { ropePoint } from "../../public/js/pose-skeleton.js";
import { dump } from "./render.mjs";

const TRUNK_ARMS = ["chest", "spine", "l_shoulder", "r_shoulder"];
const TRUNK = ["chest", "spine"];
const FOREARMS = ["l_elbow", "r_elbow", "l_wrist", "r_wrist"];

// Harness ropes are locked, as a rope laid in the poser is: what they tie
// stays together as the body moves.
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



/**
 * The built-ins from step by step pictures are one rope each, laid in
 * the order it's tied, as in real life (the Boxtie, from a video, stays
 * as its bands and lines). A rope has at most MAX_ROPE_POINTS points: a
 * longer one carries on in a new rope tied on at its end, as the poser
 * does when one is laid that long.
 */
/**
 * One rope from its stretches in order. With HARNESS_PARTS
 * set, each stretch is a rope of its own in turn's colors instead, to see
 * which is which in a picture (the stretch numbers are printed).
 * @param {string} key @param {any[][]} parts
 */
function oneRope(key, parts) {
  const p = parts.flat();
  if (process.env.HARNESS_PARTS) {
    const colors = ["red", "blue", "green", "orange", "purple", "pink", "black", "jute"];
    parts.forEach((_, i) => console.log(key, i, colors[i % 8]));
    // Each stretch from the last point of the one before, so the joins show too.
    return parts.map((list, i) => rope([...(i ? [parts[i - 1].at(-1)] : []), ...list], { c: colors[i % 8] })).filter((r) => r.p.length > 1);
  }
  /** @type {any[]} */
  const ropes = [];
  let rest = p;
  while (rest.length > MAX_ROPE_POINTS) {
    ropes.push(rope(rest.slice(0, MAX_ROPE_POINTS)));
    // The next tied on at the end of this one (its last stretch, nearly at its end).
    rest = [ropeSpot(ropes.length - 1, MAX_ROPE_POINTS - 2, 1), ...rest.slice(MAX_ROPE_POINTS)];
  }
  ropes.push(rope(rest));
  console.log(key, ropes.map((r) => r.p.length).join(" + "), "points");
  return ropes;
}

function butterfly() {
  const pose = posedIn("At sides");
  const fig = figure(pose);
  const WAIST = ["spine", "pelvis"];
  const BACK = [...TRUNK, "pelvis"];
  const line = (/** @type {any[]} */ way, layer = 1, names = TRUNK, step = 5) => pts(fig, skinLine(fig, names, way, { step, out: 1.1 }), layer, names);
  // From the knot between the shoulder blades: over one shoulder and down
  // across the front under the other breast, round that side to the knot;
  // then the other strap the other way, crossing at the front; both traced
  // again (doubled).
  const strap = (/** @type {number} */ s, /** @type {number} */ dx) => line([[0, 138, "back"], [(6 + dx) * s, 150, "back"], [(9 + dx) * s, 157, "top", -3],
    [(9.5 + dx) * s, 150, "front"], [-11 * s, 128.5, "front"]]);
  const roundTo = (/** @type {number} */ s) => line([[0, 128.5, s > 0 ? "right" : "left", 0], [-4 * s, 134, "back"], [0, 138, "back"]], 1, TRUNK, 5);
  // The chest band under the pecs, twice round, hitched at the knot.
  const chest = pts(fig, [127.5, 126].flatMap((y) => sliceLoop(fig, TRUNK, 1, y, { n: 15, start: [0, -1] })), 0, TRUNK);
  // The stem down from the knot to a hojo cuff round the waist, twice round.
  const stem = line([[0, 136, "back"], [0, 115, "back"]], 1, BACK, 5);
  const waist = pts(fig, [114, 112.5].flatMap((y) => sliceLoop(fig, WAIST, 1, y, { n: 13, start: [0, -1] })), 0, WAIST);
  // Round the side to the front: the diamond, up to the chest band, down
  // to a cow hitch on the waist rope and back up.
  const diamond = line([[0, 113.5, "left", 0], [8, 126.5, "front"], [0, 113.5, "front"], [-8, 126.5, "front"]], 1, BACK, 4);
  // Round the right side to the back, and the upper wraps: from the stem
  // round each side, catching the shoulder strap and pulling it out from the neck.
  const back = line([[-8, 126.5, "right", 0], [-1, 133, "back"]], 1, TRUNK, 5);
  const wrap = (/** @type {number} */ s) => pts(fig, skinLine(fig, TRUNK, [[1 * s, 133, "back"], [11 * s, 135, "back"],
    [0, 137.5, s > 0 ? "left" : "right", 0], [11.5 * s, 141, "front"], [6.5 * s, 145.5, "front"]], { step: 4 }), 2, TRUNK);
  const ropes = oneRope("butterfly", [strap(1, 0), roundTo(1), strap(-1, 0), roundTo(-1), strap(1, 0.9), roundTo(1), strap(-1, 0.9),
    roundTo(-1), chest, stem, waist, diamond, back,
    // Out round one side and back the same way, then round the other.
    wrap(1), [...wrap(1)].reverse().slice(1), wrap(-1)]);
  return { key: "butterfly", name: "Butterfly", group: "upper", arms: null, pose, ropes };
}

function tenshi() {
  const pose = posedIn("Tenshi");
  const fig = figure(pose);
  /** Each arm's parts of the tie: the wrist's single column, the two sets of wraps, the munter between them on the outside, and where it leaves for the back. */
  const arms = {};
  for (const s of [1, -1]) {
    const side = s > 0 ? "l" : "r";
    const sh = joint(fig, `${side}_shoulder`), el = joint(fig, `${side}_elbow`), wr = joint(fig, `${side}_wrist`);
    const arm = [`${side}_shoulder`, `${side}_elbow`];
    // A loose single column tie on the wrist.
    const sct = [0, 1].flatMap((k) => planeLoop(fig, [`${side}_elbow`], el.clone().lerp(wr, 0.8 + 0.05 * k), wr.clone().sub(el), { n: 10 }));
    // The arm closed and wrapped loosely, near the wrist and nearer the
    // elbow, each set locked with an X friction on the outside.
    const upperArm = el.clone().sub(sh);
    const sets = [0.45, 0.78].map((f) => [0, 1].flatMap((k) => planeLoop(fig, arm, sh.clone().lerp(el, f + 0.03 * k), upperArm, { n: 13, out: 0.9 })));
    const outside = new Vector3(s, 0, -0.4);
    const top = sets[0].reduce((a, b) => (b.p.dot(outside) > a.p.dot(outside) ? b : a));
    const bottom = sets[1].reduce((a, b) => (b.p.dot(outside) > a.p.dot(outside) ? b : a));
    const leave = sets[1].reduce((a, b) => (b.p.x * s < a.p.x * s && b.p.z < a.p.z + 2 ? b : a));
    arms[s] = {
      sct: pts(fig, sct), sets: sets.map((set) => pts(fig, set)), munter: pts(fig, [top, bottom], 1, arm), leave: point(fig, leave, 1), leaveAt: leave,
    };
  }
  // The leftover rope through the other arm's Yuki knot and back, twisted
  // together: a bridge of two strands across the back between the elbows.
  const y = (arms[1].leaveAt.p.y + arms[-1].leaveAt.p.y) / 2;
  const across = (/** @type {number} */ dy, /** @type {number} */ s) => {
    const way = pts(fig, skinLine(fig, TRUNK, [[8, y + dy, "back"], [0, y - dy, "back"], [-8, y + dy, "back"]], { step: 3 }), 1, TRUNK);
    return s > 0 ? way : way.reverse();
  };
  const L = arms[1], R = arms[-1];
  const ropes = oneRope("tenshi", [
    // The left arm: its wrist, the wraps from the wrist up, the munter.
    L.sct, L.sets[0], L.sets[1], L.munter, [L.leave],
    // Across the back to the right arm: its wraps from the elbow down, its wrist, the munter up the outside.
    across(-0.7, 1), [R.leave], R.sets[1], R.sets[0], R.sct, [...R.munter].reverse(), [R.leave],
    // And back across, twisted with the first strand, to the left arm's knot.
    across(0.7, -1), [L.leave],
  ]);
  return { key: "tenshi", name: "Tenshi", group: "upper", arms: "Tenshi", pose, ropes };
}

function tengu() {
  const pose = posedIn("Tengu");
  const fig = figure(pose);
  // Loops round a limb alone are laid on the straight body, arms down, and
  // the skin carries them into the position (the upper arms here are turned
  // right round, and points worked back from there come out wrong).
  const straight = figure(newPose());
  const at = (/** @type {any} */ p) => ropePoint(fig.skeleton, p, pose);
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
  const line = (/** @type {any[]} */ way, layer = 1, step = 2.5) => pts(fig, skinLine(fig, TRUNK, way, { step, out: 1.1 }), layer, TRUNK);
  // The horizontal stem across the back between the biceps, doubled.
  const stem = (/** @type {number} */ dy, /** @type {number} */ s) => {
    const way = line([[9, yStem + dy, "back"], [-9, yStem + dy, "back"]], 1);
    return s > 0 ? way : way.reverse();
  };
  // The top wrap, twice round the shoulders over both upper arms and
  // across the chest above the bust, from the stem's middle and back to it.
  const shoulders = (/** @type {Vector3} */ p) => Math.abs(p.x) < 21;
  const topWrap = pts(fig, [149, 147.4].flatMap((y) => sliceLoop(fig, TRUNK_ARMS, 1, y, { n: 30, start: [0, -1], keep: shoulders })), 0, TRUNK);
  // Locked to the stem, then round the chest under the bust (inside the arms), doubled.
  const lock = line([[0, 147, "back"], [0, yStem - 1, "back"]], 2);
  const lowerWrap = pts(fig, [127, 125.5].flatMap((y) => sliceLoop(fig, TRUNK, 1, y, { n: 26, start: [0, -1] })), 0, TRUNK);
  // Round the side to the front: a small stem up between the wraps, then
  // over each shoulder to the back and back over: a V behind.
  const toFront = line([[0, 126, "left", 0], [0.5, 126, "front"]], 1, 5);
  const front = line([[0, 126, "front"], [0, 146, "front"]], 1, 5);
  const shoulderV = line([[0.6, 146, "front"], [7, 151, "front"], [8, 157, "top", -3], [6, 151, "back"], [0, yStem + 1, "back"],
    [-6, 151, "back"], [-8, 157, "top", -3], [-7, 151, "front"], [-0.6, 146, "front"]], 2);
  // Back over the right shoulder to the top wrap's friction, then hojo
  // cuffs on the wrists, the palms caught, and their lines down to it.
  const toBack = line([[-0.6, 146, "front"], [-7, 151, "front"], [-8, 157, "top", -3], [-9, 148.5, "back"], [-1, 146, "back"]], 2);
  const cuff = (/** @type {number} */ s) => [...wrist[s], most(wrist[s], (p) => -p.z)];
  const back = (/** @type {number} */ s) => line([[9 * s, 148.5, "back"], [1 * s, 146, "back"]], 2);
  const ropes = oneRope("tengu", [
    bicep[1], [inner(1)], stem(0.6, 1), [inner(-1)], bicep[-1], [inner(-1)], stem(-0.6, -1),
    // From the stem's middle (its half hitch) up the spine to the top wrap.
    line([[0, yStem - 0.6, "back"], [0, 148, "back"]], 2), topWrap, lock, lowerWrap, toFront, front, shoulderV, toBack,
    [...back(-1)].reverse(), cuff(-1), back(-1), [...back(1)].reverse(), cuff(1), back(1),
  ]);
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
  const STEM = [...FOREARMS, "l_shoulder", "r_shoulder", ...TRUNK];
  // A double column tie round both wrists, three turns, just above the hands.
  const along = elbows.clone().sub(wrists);
  const cuff = [0.08, 0.12, 0.16].flatMap((f) => planeLoop(fig, FOREARMS, wrists.clone().lerp(elbows, f), along, { n: 10, reach: 12 }));
  const top = cuff.reduce((a, b) => (b.p.z < a.p.z ? b : a));
  // The stem: from the wrists up between the arms to the back, under the shoulder blades.
  const backAt = (/** @type {number} */ y) => skinLine(fig, TRUNK, [[0, y, "back"], [0, y - 0.1, "back"]])[0];
  const join = backAt(141);
  const stemUp = (/** @type {number} */ dx) => [0.25, 0.5, 0.75].map((f) => {
    const p = wrists.clone().lerp(elbows, f).setX(dx);
    p.z -= 1.2;
    return point(fig, inAir(fig, STEM, p));
  });
  const upper = (/** @type {number} */ dx) => {
    const p = elbows.clone().lerp(join.p, 0.5).setX(dx);
    p.z -= 0.8;
    return point(fig, inAir(fig, STEM, p));
  };
  // The top wrap: twice round the shoulders and chest above the bust, over
  // both upper arms, in reverse tension (doubled), back to the stem.
  const topWrap = pts(fig, [join, ...[143, 141.5].flatMap((y) => sliceLoop(fig, TRUNK_ARMS, 1, y, { n: 24, start: [0, -1] })), join], 1, TRUNK);
  // Locked at the top (a full turn and an L friction), the bight brought
  // back down the stem to the wrists and up again: the doubled stem.
  const bight = [...pts(fig, [join], 2, TRUNK), upper(0.6), ...stemUp(0.6).reverse(), point(fig, top, 1),
    ...stemUp(1.2), upper(1.2), ...pts(fig, [backAt(138.5)], 2, TRUNK)];
  // A hojo cuff on each upper arm above the elbow, the rope passing
  // behind the stem between them, locked to the stem with a half moon
  // friction. Loops round a limb alone are laid on the straight body, arms
  // down, and the skin carries them into the position (as Tengu's are).
  const straight = figure(newPose());
  const limbLoop = (/** @type {string} */ bone, /** @type {string} */ to, /** @type {number[]} */ at, /** @type {number} */ n) => {
    const a = joint(straight, bone), b = joint(straight, to);
    return pts(straight, at.flatMap((f) => planeLoop(straight, [bone], a.clone().lerp(b, f), b.clone().sub(a), { n, out: 0.9 })), 1, [bone]);
  };
  const midAir = inAir(fig, STEM, elbows.clone().lerp(join.p, 0.62).setX(0));
  const mid = point(fig, midAir, 2);
  const halfMoon = [point(fig, inAir(fig, STEM, midAir.p.clone().setX(3)), 3), point(fig, inAir(fig, STEM, midAir.p.clone().setX(-3)), 3),
    point(fig, inAir(fig, STEM, midAir.p.clone().setY(midAir.p.y - 1.5).setX(0)), 3)];
  // Lower cuffs round each forearm and the stem, doubled, locked with a
  // full turn round the stem; then the rest wrapped down the stem to the
  // wrists and locked off.
  const low = point(fig, inAir(fig, STEM, wrists.clone().lerp(elbows, 0.75).setX(0)), 3);
  const spiral = [0.68, 0.56, 0.44, 0.32, 0.2].map((f, i) => {
    const p = wrists.clone().lerp(elbows, f).setX(i % 2 ? 1.6 : -1.6);
    p.z -= 2;
    return point(fig, inAir(fig, STEM, p), 3);
  });
  const ropes = oneRope("strappado", [
    pts(fig, cuff), [point(fig, top)], stemUp(-0.5), [upper(-0.5)], topWrap, bight,
    [mid], limbLoop("l_shoulder", "l_elbow", [0.66, 0.71], 10), [mid], limbLoop("r_shoulder", "r_elbow", [0.66, 0.71], 10), [mid], halfMoon,
    [low], limbLoop("l_elbow", "l_wrist", [0.32, 0.38], 9), [low], limbLoop("r_elbow", "r_wrist", [0.32, 0.38], 9), [low],
    spiral, [point(fig, top, 2)],
  ]);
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
