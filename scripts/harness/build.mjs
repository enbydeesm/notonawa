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
import { figure, sliceLoop, skinLine, point, planeLoop, joint, onParts, V, layRope, fewer, continuous } from "./lib.mjs";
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
 * One continuous rope from its taps (layRope: on the skin, a layer up
 * only where it crosses rope laid before), as ropes of at most
 * MAX_ROPE_POINTS each (continuous).
 * @param {string} key @param {any} fig @param {any[]} taps
 */
function laidOut(key, fig, taps) {
  const ropes = continuous(fig, layRope(fig, taps), rope);
  console.log(key, ropes.map((r) => r.p.length).join(" + "), "points");
  return ropes;
}

/** A tap on the skin of these parts, at x, y on a side (front, back, or the top, from inside). */
function tapper(/** @type {any} */ fig) {
  return (/** @type {number} */ x, /** @type {number} */ y, /** @type {"front" | "back" | "top" | "left" | "right"} */ face, names = TRUNK_ARMS, z = 0) =>
    skinLine(fig, names, [[x, y, face, z], [x, y + 0.01, face, z]], { out: 0.8 })[0];
}

/**
 * A loop round a part, all the way round (back to where it started, so
 * the next turn carries on beside it), with only the taps it needs.
 * @template T @param {T[]} loop
 */
const ring = (loop) => fewer([...loop, loop[0]]);

/**
 * Turns round a part one after another, as a rope wrapped round it: each
 * starting beside where the one before started and going the same way
 * round (sliceLoop and planeLoop can start a loop elsewhere, or go the
 * other way), all the way round each.
 * The first starts where the rope comes from (`from`, if given), going
 * on the way it was going, so it doesn't double back into the turn.
 * @param {{ p: Vector3, v: number }[][]} loops @param {{ p: Vector3 } | null} [from]
 */
function turns(loops, from = null) {
  const out = [];
  let prev = null;
  for (const raw of loops) {
    let loop = raw;
    if (!prev && from) {
      const near = loop.reduce((best, x, i) => (x.p.distanceTo(from.p) < loop[best].p.distanceTo(from.p) ? i : best), 0);
      loop = [...loop.slice(near), ...loop.slice(0, near)];
      const way = loop[0].p.clone().sub(from.p);
      if (loop[1].p.clone().sub(loop[0].p).dot(way) < 0) loop = [loop[0], ...loop.slice(1).reverse()];
    }
    if (prev) {
      const near = loop.reduce((best, x, i) => (x.p.distanceTo(prev[0].p) < loop[best].p.distanceTo(prev[0].p) ? i : best), 0);
      loop = [...loop.slice(near), ...loop.slice(0, near)];
      const way = prev[1].p.clone().sub(prev[0].p);
      if (loop[1].p.clone().sub(loop[0].p).dot(way) < 0) loop = [loop[0], ...loop.slice(1).reverse()];
    }
    out.push(...ring(loop));
    prev = loop;
  }
  return out;
}

/** A line over the skin through waypoints (skinLine's), with only the taps it needs (fewer). */
function lineOf(/** @type {any} */ fig, /** @type {string[]} */ names, /** @type {any[]} */ way) {
  return fewer(skinLine(fig, names, way, { step: 1.5, out: 0.8 }), 0.5);
}

function tengu() {
  const pose = posedIn("Tengu");
  const fig = figure(pose);
  // Laid as a rigger taps it: a few points where the rope is, the poser
  // drawing it smooth between them over the skin, on the skin (layer 0)
  // except where it crosses over itself (layRope).
  const tap = (/** @type {number} */ x, /** @type {number} */ y, /** @type {"front" | "back" | "top"} */ face, names = TRUNK_ARMS) =>
    skinLine(fig, names, [[x, y, face], [x, y + 0.01, face]], { out: 0.8 })[0];
  /** @type {Record<number, any[]>} */
  const bicep = {};
  /** @type {Record<number, any[]>} */
  const wrist = {};
  for (const s of [1, -1]) {
    const side = s > 0 ? "l" : "r";
    const sh = joint(fig, `${side}_shoulder`), el = joint(fig, `${side}_elbow`), wr = joint(fig, `${side}_wrist`);
    // A single column tie on one bicep, a hojo cuff on the other: two turns each, from the inside of the arm.
    bicep[s] = turns([0, 1].map((k) => (planeLoop(fig, [`${side}_shoulder`], sh.clone().lerp(el, 0.56 + 0.06 * k), el.clone().sub(sh),
      { n: 24, start: new Vector3(-s, 0, -1) }))));
    wrist[s] = turns([0, 1].map((k) => (planeLoop(fig, [`${side}_elbow`], el.clone().lerp(wr, 0.83 + 0.075 * k), wr.clone().sub(el),
      { n: 24, start: new Vector3(0, 0, -1) }))));
  }
  const inner = (/** @type {number} */ s) => bicep[s][0];
  const yStem = (inner(1).p.y + inner(-1).p.y) / 2;
  // The top wrap, twice round the shoulders over both upper arms and across
  // the chest above the bust; the lower wrap round the chest under the bust.
  const shoulders = (/** @type {Vector3} */ p) => Math.abs(p.x) < 21;
  const spineUp = tap(0, 142, "back", TRUNK);
  const topWrap = turns([149, 147.2].map((y) => (sliceLoop(fig, TRUNK_ARMS, 1, y, { n: 60, start: [0, -1], keep: shoulders }))), spineUp);
  const locked = tap(0, yStem - 1.6, "back", TRUNK);
  const lowerWrap = turns([127, 125.2].map((y) => (sliceLoop(fig, TRUNK, 1, y, { n: 50, start: [0, -1] }))), locked);
  const taps = [
    // The bicep tie, the stem across the back to the other bicep's cuff, and back across (doubled).
    ...bicep[1], tap(6, yStem + 0.8, "back"), tap(-6, yStem + 0.8, "back"), ...bicep[-1], tap(-6, yStem - 0.8, "back"), tap(0, yStem - 0.8, "back"),
    // Up the spine to the top wrap, round twice, and locked to the stem.
    spineUp, ...topWrap, tap(0, 141, "back", TRUNK), locked,
    // Round the chest under the bust, twice; round the side to the front.
    // (round the side the wrap was going).
    ...lowerWrap, tap(14 * Math.sign(lowerWrap.at(-1).p.x - lowerWrap.at(-2).p.x || 1), 126, "front", TRUNK),
    // A small stem up the front between the wraps; over each shoulder to
    // the back and back over: a V behind.
    tap(0, 126.5, "front", TRUNK), tap(0, 137, "front", TRUNK), tap(0, 146, "front", TRUNK),
    tap(5, 151, "front", TRUNK), tap(8, 152, "top", TRUNK), tap(6, 148, "back", TRUNK), tap(0, yStem + 2, "back", TRUNK),
    tap(-6, 148, "back", TRUNK), tap(-8, 152, "top", TRUNK), tap(-5, 151, "front", TRUNK), tap(0, 146.5, "front", TRUNK),
    // Back over the right shoulder to the top wrap's friction, then a hojo
    // cuff on each wrist, the palms caught, its line back to the friction.
    tap(-5, 151.5, "front", TRUNK), tap(-8.5, 152.5, "top", TRUNK), tap(-1.5, 145, "back", TRUNK),
    tap(-12, 149.5, "back"), ...wrist[-1], tap(-12, 148.5, "back"), tap(-1, 144.5, "back", TRUNK),
    tap(12, 148.5, "back"), ...wrist[1], tap(12, 149.5, "back"), tap(1, 145, "back", TRUNK),
  ];
  const ropes = laidOut("tengu", fig, taps);
  return { key: "tengu", name: "Tengu", group: "upper", arms: "Tengu", pose, ropes };
}


function butterfly() {
  const pose = posedIn("At sides");
  const fig = figure(pose);
  const WAIST = ["spine", "pelvis"];
  const BACK = [...TRUNK, "pelvis"];
  // From the knot between the shoulder blades: over one shoulder and down
  // across the front under the other breast, round that side to the knot;
  // then the other strap the other way, crossing the first at the front;
  // both traced again beside the first (doubled).
  const strap = (/** @type {number} */ s, /** @type {number} */ dx) => lineOf(fig, TRUNK, [[0, 138, "back"], [(6 + dx) * s, 150, "back"],
    [(9 + dx) * s, 157, "top", -3], [(9.5 + dx) * s, 150, "front"], [-(11 - dx) * s, 128.5, "front"]]);
  const roundTo = (/** @type {number} */ s) => lineOf(fig, TRUNK, [[-(11 + 3) * s, 128.5, "front"], [0, 129, s > 0 ? "right" : "left", 0],
    [-5 * s, 134, "back"], [0, 137.5, "back"]]);
  // The chest band under the pecs, twice round, hitched at the knot.
  const chest = turns([127.5, 125.7].map((y) => (sliceLoop(fig, TRUNK, 1, y, { n: 50, start: [0, -1] }))), roundTo(-1).at(-1));
  // The stem down from the knot to a hojo cuff round the waist, twice round.
  const stem = lineOf(fig, BACK, [[0, 124.5, "back"], [0, 116, "back"]]);
  const waist = turns([114, 112.2].map((y) => (sliceLoop(fig, WAIST, 1, y, { n: 50, start: [0, -1] }))), stem.at(-1));
  // Round the side to the front: the diamond, up to the chest band, down
  // to a cow hitch on the waist rope and back up the other side.
  // (Round the side the waist cuff was going.)
  const k = Math.sign(waist.at(-1).p.x - waist.at(-2).p.x || 1);
  const [near, far] = k > 0 ? ["left", "right"] : ["right", "left"];
  const diamond = lineOf(fig, BACK, [[0, 113.5, near, 0], [9 * k, 114, "front"], [8 * k, 126, "front"], [0, 114, "front"], [-8 * k, 126, "front"],
    [-9 * k, 114, "front"], [0, 113.5, far, 0], [-4 * k, 116, "back"], [0, 120, "back"]]);
  // From the stem up to the knot, and the upper wraps: round each side,
  // catching the shoulder strap and pulling it out from the neck, and back.
  const up = lineOf(fig, TRUNK, [[0, 121, "back"], [0, 133, "back"]]);
  const wrap = (/** @type {number} */ s) => lineOf(fig, TRUNK, [[1 * s, 133, "back"], [11 * s, 135, "back"],
    [0, 137.5, s > 0 ? "left" : "right", 0], [11.5 * s, 141, "front"], [7 * s, 145.5, "front"]]);
  const taps = [...strap(1, 0), ...roundTo(1), ...strap(-1, 0), ...roundTo(-1), ...strap(1, 1.6), ...roundTo(1), ...strap(-1, 1.6), ...roundTo(-1),
    ...chest, ...stem, ...waist, ...diamond, ...up, ...wrap(1), ...[...wrap(1)].reverse().slice(1), ...wrap(-1)];
  return { key: "butterfly", name: "Butterfly", group: "upper", arms: null, pose, ropes: laidOut("butterfly", fig, taps) };
}

function tenshi() {
  const pose = posedIn("Tenshi");
  const fig = figure(pose);
  const tap = tapper(fig);
  /** Each arm's parts of the tie. */
  const arms = {};
  for (const s of [1, -1]) {
    const side = s > 0 ? "l" : "r";
    const sh = joint(fig, `${side}_shoulder`), el = joint(fig, `${side}_elbow`), wr = joint(fig, `${side}_wrist`);
    const arm = [`${side}_shoulder`, `${side}_elbow`];
    // A loose single column tie on the wrist, two turns.
    const sct = turns([0, 1].map((k) => (planeLoop(fig, [`${side}_elbow`], el.clone().lerp(wr, 0.8 + 0.07 * k), wr.clone().sub(el), { n: 24 }))));
    // The arm closed and wrapped loosely twice, near the wrist and nearer
    // the elbow, each set locked with an X friction on the outside.
    const upperArm = el.clone().sub(sh);
    const sets = [0.45, 0.78].map((f) => turns([0, 1].map((k) => (planeLoop(fig, arm, sh.clone().lerp(el, f + 0.06 * k), upperArm, { n: 30, out: 0.9 })))));
    const outside = new Vector3(s, 0, -0.4);
    const most = (/** @type {any[]} */ set) => set.reduce((a, b) => (b.p.dot(outside) > a.p.dot(outside) ? b : a));
    // Where it leaves the arm for the back: the inside of the elbow set, behind.
    const leave = sets[1].reduce((a, b) => (b.p.x * s < a.p.x * s && b.p.z < a.p.z + 2 ? b : a));
    arms[s] = { sct, sets, munter: [most(sets[0]), most(sets[1])], leave };
  }
  // The leftover through the other arm's Yuki knot and back, twisted with
  // the first strand: a bridge of two strands across the back.
  const y = (arms[1].leave.p.y + arms[-1].leave.p.y) / 2;
  const across = (/** @type {number} */ s, /** @type {number} */ dy) => {
    const way = [tap(8 * s, y + dy, "back", TRUNK), tap(3 * s, y - dy, "back", TRUNK), tap(-3 * s, y + dy, "back", TRUNK), tap(-8 * s, y - dy, "back", TRUNK)];
    return way;
  };
  const L = arms[1], R = arms[-1];
  const taps = [
    // The left arm: its wrist, the wraps from the wrist up, the munter.
    ...L.sct, ...L.sets[0], ...L.sets[1], ...L.munter, L.leave,
    // Across the back to the right arm: its wraps from the elbow down, its wrist, the munter up the outside.
    ...across(1, 0.6), R.leave, ...R.sets[1], ...R.sets[0], ...R.sct, R.munter[0], R.munter[1], R.leave,
    // And back across, twisted with the first strand, to the left arm's knot.
    ...across(-1, -0.6), L.leave,
  ];
  return { key: "tenshi", name: "Tenshi", group: "upper", arms: "Tenshi", pose, ropes: laidOut("tenshi", fig, taps) };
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
  return { p, v: best, air: true };
}

// Strappado, from its step by step pictures: the arms behind, straight,
// the wrists together.
function strappado() {
  const pose = posedIn("Strappado");
  const fig = figure(pose);
  const tap = tapper(fig);
  const wl = joint(fig, "l_wrist"), wr = joint(fig, "r_wrist"), el = joint(fig, "l_elbow"), er = joint(fig, "r_elbow");
  const wrists = wl.clone().add(wr).multiplyScalar(0.5);
  const elbows = el.clone().add(er).multiplyScalar(0.5);
  const STEM = [...FOREARMS, "l_shoulder", "r_shoulder", ...TRUNK];
  const along = elbows.clone().sub(wrists);
  // A place on the stem between the arms, `f` of the way from the wrists
  // to the elbows (past 1: on up to the back), `dx` across, behind the arms.
  const join = tap(0, 141, "back", TRUNK);
  const stemAt = (/** @type {number} */ f, /** @type {number} */ dx = 0) => {
    const p = f <= 1 ? wrists.clone().lerp(elbows, f) : elbows.clone().lerp(join.p, f - 1);
    p.x += dx;
    p.z -= 1.2;
    return inAir(fig, STEM, p);
  };
  // 1. A double column tie at the wrists, three turns, its knot on top.
  const cuff = turns([0.08, 0.13, 0.18].map((f) => (planeLoop(fig, FOREARMS, wrists.clone().lerp(elbows, f), along, { n: 30, reach: 12 }))));
  const knot = stemAt(0.14);
  // 2. From the wrists up the right arm to the back, and the top wrap
  //    round the shoulders and the chest above the bust, round to the
  //    stem; reversed there (reverse tension) and back round the other way.
  const top = (/** @type {number} */ y, /** @type {number} */ dir) => {
    const loop = ring(sliceLoop(fig, TRUNK_ARMS, 1, y, { n: 60, start: [0, -1] }));
    return dir > 0 ? loop : [loop[0], ...loop.slice(1).reverse()];
  };
  // 3. Locked with a full turn on the top wrap on the far side of the stem, then an L friction on the near side.
  const lock = [tap(2.5, 143.5, "back", TRUNK), tap(2.5, 139, "back", TRUNK), tap(-2, 141.5, "back", TRUNK), tap(-2.5, 139.5, "back", TRUNK)];
  // 4. The bight down the stem to the wrists, captured, and back up to the
  //    top friction; a full turn round the stem.
  const bight = [stemAt(1.5, 0.8), stemAt(1, 0.8), stemAt(0.5, 0.8), { ...knot, air: true }, stemAt(0.5, -0.8), stemAt(1, -0.8), stemAt(1.5, -0.8),
    tap(0, 138.5, "back", TRUNK), stemAt(1.45, 1.5), stemAt(1.4, -1.5)];
  // 5. A hojo cuff on each upper arm above the elbow, passing behind the stem to the second.
  const above = (/** @type {number} */ s) => {
    const side = s > 0 ? "l" : "r";
    const sh = joint(fig, `${side}_shoulder`), elb = joint(fig, `${side}_elbow`);
    return turns([0.7, 0.76, 0.82].map((f) => (planeLoop(fig, [`${side}_shoulder`], sh.clone().lerp(elb, f), elb.clone().sub(sh),
      { n: 30, out: 0.9, start: new Vector3(-s, 0, -1) }))));
  };
  const behind = (/** @type {number} */ f) => ({ ...tap(0, elbows.clone().lerp(join.p, f).y, "back", TRUNK), under: true });
  // 6. The cuffs locked to the stem with a half moon friction.
  const mid = stemAt(1.25);
  const halfMoon = [stemAt(1.3, 2.5), stemAt(1.22, -2.5), stemAt(1.18, 2.2), stemAt(1.25, 0)];
  // 7-10. A lower cuff round each forearm and the stem, doubled, each
  //       locked with a full turn round the stem.
  const lower = (/** @type {number} */ s) => {
    const side = s > 0 ? "l" : "r";
    const e = joint(fig, `${side}_elbow`), w = joint(fig, `${side}_wrist`);
    return turns([0.3, 0.37].map((f) => (planeLoop(fig, [`${side}_elbow`], e.clone().lerp(w, f), w.clone().sub(e),
      { n: 24, out: 0.9, start: new Vector3(-s, 0, -1) }))));
  };
  const turn = (/** @type {number} */ f) => [stemAt(f, 1.8), stemAt(f - 0.03, -1.8), stemAt(f - 0.06, 1.8)];
  // 11-12. One more full turn, wrapped down the stem, and locked off at the wrists.
  const spiral = [0.62, 0.52, 0.42, 0.32, 0.22].map((f, i) => stemAt(f, i % 2 ? 1.8 : -1.8));
  const taps = [
    ...cuff, knot, stemAt(0.5, -0.4), stemAt(1, -0.4), stemAt(1.5, -0.4), join,
    ...top(143.5, 1), join, ...top(141.8, -1), join,
    ...lock, ...bight,
    mid, ...above(1), behind(0.3), ...above(-1), mid, ...halfMoon,
    ...lower(1), stemAt(0.68), ...lower(-1), stemAt(0.68), ...turn(0.7), ...lower(1).slice(0, 4), stemAt(0.66), ...lower(-1).slice(0, 4), ...turn(0.64),
    ...spiral, { ...knot, air: true }, stemAt(0.16, 1.5), stemAt(0.12, -1.5),
  ];
  return { key: "strappado", name: "Strappado", group: "upper", arms: "Strappado", pose, ropes: laidOut("strappado", fig, taps) };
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
