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
import { figure, sliceLoop, skinLine, planeLoop, joint } from "./lib.mjs";
import { TRUNK_ARMS, TRUNK, rope, pts, laidOut, tapper, ring, turns, lineOf, inAir } from "./taps.mjs";
import { LOWER } from "./lower.mjs";
import { dump } from "./render.mjs";

const FOREARMS = ["l_elbow", "r_elbow", "l_wrist", "r_wrist"];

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
  const tap = tapper(fig);
  const WAIST = ["spine", "pelvis"];
  const BACK = [...TRUNK, "pelvis"];
  const KNOT = 130.5;
  const BAND = 127;
  // 1-4. A loose larks head over one shoulder and down across the front
  //      under the other breast, round that side to the larks head; the
  //      second diagonal over the other shoulder, crossing the first at the
  //      front; each traced again beside the first (doubled), weaving at
  //      the front. The band under the breasts is the diagonals going round.
  const strap = (/** @type {number} */ s, /** @type {number} */ dx) => lineOf(fig, TRUNK, [[0, KNOT + 1, "back"], [(6 + dx) * s, 150, "back"],
    [(9 + dx) * s, 157, "top", -3], [(9.5 + dx) * s, 150, "front"], [-(11 - dx) * s, BAND + 1.2 - dx * 0.6, "front"]]);
  const roundTo = (/** @type {number} */ s, /** @type {number} */ dy) => lineOf(fig, TRUNK, [[-(11 + 3) * s, BAND + dy, "front"], [0, BAND + dy, s > 0 ? "right" : "left", 0],
    [-6 * s, BAND + dy, "back"], [-1.5 * s, KNOT - 1, "back"]]);
  // 5. A full turn round both shoulder straps at the larks head, and a half
  //    hitch on the far lower wrap: the first block. Then down the spine.
  const block = [tap(2.5, KNOT + 2, "back", TRUNK), tap(-2.5, KNOT + 2, "back", TRUNK), tap(-2.5, KNOT - 1.5, "back", TRUNK), tap(2.5, KNOT - 1.5, "back", TRUNK),
    tap(4, BAND - 1, "back", TRUNK), tap(1.5, BAND + 0.5, "back", TRUNK)];
  // 6-7. Down the stem to a hojo cuff round the waist, three times round,
  //      locked with a half hitch at the spine.
  const stem = lineOf(fig, BACK, [[0, BAND - 2.5, "back"], [0, 116, "back"]]);
  const waist = turns([114, 112.4, 110.8].map((y) => (sliceLoop(fig, WAIST, 1, y, { n: 50, start: [0, -1] }))), stem.at(-1));
  const hitch = [tap(-2, 115.5, "back", BACK), tap(2, 109.5, "back", BACK), tap(1.5, 115, "back", BACK)];
  // 8. Gently wrapped up the stem to reinforce it, a turn on each lower wrap.
  const twist = [116.5, 118.5, 120.5, 122.5].map((y, i) => tap(i % 2 ? 1.3 : -1.3, y, "back", BACK));
  const onWraps = [tap(-3, BAND + 1.5, "back", TRUNK), tap(-3.5, BAND - 1.8, "back", TRUNK), tap(3, BAND + 1.5, "back", TRUNK), tap(3.5, BAND - 1.8, "back", TRUNK)];
  // 9. A full stop round the stem; out along the lower wrap to the side.
  const stop = [tap(-1.8, BAND - 2.6, "back", TRUNK), tap(1.8, BAND - 3.4, "back", TRUNK), tap(-1.5, BAND - 3.8, "back", TRUNK)];
  // 10-11. Along the lower wrap round to the front: a half hitch on it under
  //        one breast, down to the waist rope at the middle (a cow hitch,
  //        two half hitches), up to the wrap under the other breast, a half
  //        hitch there, and on round the wrap to the back: the diamond.
  const k = 1;
  const [near, far] = k > 0 ? ["left", "right"] : ["right", "left"];
  const diamond = [
    ...lineOf(fig, TRUNK, [[8 * k, BAND - 2, "back"], [0, BAND - 1.5, near, 0], [12 * k, BAND - 1.5, "front"]]),
    tap(8.5 * k, BAND + 1.5, "front", TRUNK), tap(7.5 * k, BAND - 2.5, "front", TRUNK), tap(9 * k, BAND - 2.5, "front", TRUNK),
    tap(1, 115, "front", BACK), tap(-1.5, 112, "front", BACK), tap(1.5, 111, "front", BACK), tap(-1, 115.5, "front", BACK), tap(1.5, 115, "front", BACK),
    tap(-8.5 * k, BAND - 2.5, "front", TRUNK), tap(-7.5 * k, BAND + 1.5, "front", TRUNK), tap(-9 * k, BAND - 2, "front", TRUNK),
    ...lineOf(fig, TRUNK, [[-12 * k, BAND - 2, "front"], [0, BAND - 2, far, 0], [-6 * k, BAND - 2, "back"], [-1.5 * k, BAND - 1, "back"]]),
  ];
  // 12. Locked with an L friction on one side of the stem, a half hitch on the other.
  const lock = (/** @type {number} */ dy) => [tap(-3, BAND + dy + 2, "back", TRUNK), tap(-1, BAND + dy - 1, "back", TRUNK), tap(1.5, BAND + dy + 1.5, "back", TRUNK),
    tap(3, BAND + dy - 1.5, "back", TRUNK), tap(1, BAND + dy - 1, "back", TRUNK)];
  // 13-14. Behind the lower wraps to the front, round one shoulder strap
  //        above the breast and back (reverse tension, the strap pulled out
  //        from the neck), behind the wraps and the stem, a full turn; the
  //        same on the other side.
  const pull = (/** @type {number} */ s) => lineOf(fig, TRUNK, [[2 * s, BAND - 0.5, "back"], [11 * s, BAND + 3, "back"],
    [0, BAND + 7, s > 0 ? "left" : "right", 0], [11.5 * s, 140, "front"], [6.5 * s, 144.5, "front"]]);
  const turnAt = [tap(1.8, BAND + 3.5, "back", TRUNK), tap(-1.8, BAND + 2.5, "back", TRUNK), tap(1.5, BAND + 1.5, "back", TRUNK)];
  const taps = [
    ...strap(1, 0), ...roundTo(1, 0), ...strap(-1, 0), ...roundTo(-1, -0.8), ...strap(1, 1.6), ...roundTo(1, -1.6), ...strap(-1, 1.6), ...roundTo(-1, -2.4),
    ...block, ...stem, ...waist, ...hitch, ...twist, ...onWraps, ...stop, ...diamond, ...lock(0),
    ...pull(1), ...[...pull(1)].reverse().slice(1), ...turnAt, ...pull(-1), ...[...pull(-1)].reverse().slice(1), ...turnAt,
    // 15. Locked with an L friction on one side and a half hitch on the other.
    ...lock(1.5),
  ];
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
    const upperArm = el.clone().sub(sh);
    const axis = upperArm.clone().normalize();
    /** The way `dir` points turned `deg` round the upper arm. */
    const turned = (/** @type {Vector3} */ dir, /** @type {number} */ deg) => dir.clone().applyAxisAngle(axis, (deg * Math.PI) / 180);
    /** A turn's place furthest the way `dir` points. */
    const most = (/** @type {any[]} */ loop, /** @type {Vector3} */ dir) => loop.reduce((x, y) => (y.p.dot(dir) > x.p.dot(dir) ? y : x));
    // 1. A loose single column tie on the wrist, two turns; the arm closed.
    const sct = turns([0, 1].map((k) => (planeLoop(fig, [`${side}_elbow`], el.clone().lerp(wr, 0.8 + 0.07 * k), wr.clone().sub(el), { n: 24 }))));
    // 2-3. The closed arm wrapped loosely twice near the wrist, and twice
    //      nearer the elbow, each set locked with an X friction on the
    //      outside of the arm, behind.
    const loops = [0.45, 0.78].map((f) => [0, 1].map((k) => planeLoop(fig, arm, sh.clone().lerp(el, f + 0.06 * k), upperArm, { n: 30, out: 0.9 })));
    const behind = new Vector3(s, 0, -1).normalize();
    const front = new Vector3(s * 0.4, 0, 1).normalize();
    const friction = (/** @type {any[][]} */ set) => [most(set[0], turned(behind, 14)), most(set[1], turned(behind, -14)),
      most(set[1], turned(behind, 14)), most(set[0], turned(behind, -14))];
    const [nearWrist, nearElbow] = loops;
    const wraps = [...turns(nearWrist, sct.at(-1)), ...friction(nearWrist), ...turns(nearElbow), ...friction(nearElbow)];
    // 4. A turn round the stem, to the front, reversing on the wrap near the elbow.
    // 5. A munter hitch on it, then up the front, reversing on the wrap near the wrist.
    // 6. A full turn round the stem, a bight pulled through: a Yuki knot on the front of the arm.
    const stem = (/** @type {number} */ f, /** @type {number} */ deg) => most(planeLoop(fig, arm, sh.clone().lerp(el, f), upperArm, { n: 30, out: 0.9 }), turned(front, deg));
    const knots = [
      most(nearElbow[1], turned(behind, 40)), most(nearElbow[1], turned(front, -40)),
      stem(0.9, 8), stem(0.75, -8), stem(0.9, -14), stem(0.82, 10),
      stem(0.6, -6), stem(0.41, 6), stem(0.4, -10), stem(0.55, 10),
      stem(0.64, -18), stem(0.68, 18), stem(0.6, 4), stem(0.66, -10), stem(0.7, 4),
    ];
    // Where it leaves the arm for the back: the inside of the elbow set, behind.
    const leave = nearElbow[0].reduce((a, b) => (b.p.x * s < a.p.x * s && b.p.z < a.p.z + 2 ? b : a));
    arms[s] = { sct, wraps, knots, yuki: knots.at(-1), leave };
  }
  // 7. The leftover from each arm through the other's Yuki knot, the two
  //    strands pulled together across the back and twisted.
  const y = (arms[1].leave.p.y + arms[-1].leave.p.y) / 2;
  const across = (/** @type {number} */ s, /** @type {number} */ dy) => [tap(8 * s, y + dy, "back", TRUNK), tap(3 * s, y - dy, "back", TRUNK),
    tap(-3 * s, y + dy, "back", TRUNK), tap(-8 * s, y - dy, "back", TRUNK)];
  const L = arms[1], R = arms[-1];
  const taps = [
    // The left arm, start to Yuki knot; round the arm to the back and
    // across to the right arm, tied the same; its leftover back across to
    // the left arm's knot, twisted with the first strand.
    ...L.sct, ...L.wraps, ...L.knots, L.leave, ...across(1, 0.6),
    ...R.sct, ...R.wraps, ...R.knots, R.leave, ...across(-1, -0.6), L.leave, L.yuki,
  ];
  return { key: "tenshi", name: "Tenshi", group: "upper", arms: "Tenshi", pose, ropes: laidOut("tenshi", fig, taps) };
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

const HARNESSES = [boxtie, tengu, tenshi, strappado, butterfly, ...LOWER];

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
  // Each one's own angles: an upper body one's arms (its position); a
  // lower body one's the joints it says (`sets`), or a body preset by name.
  const out = built.map(({ key, name, group, arms = null, pose, ropes, sets = ARM_JOINTS, body, position, pair }) => ({
    key, name, group, arms, ...(body ? { body } : {}), ...(position ? { position } : {}), ...(pair ? { pair } : {}), shape: [...DEFAULT_SHAPE],
    joints: Object.fromEntries(sets.map((j) => [j, pose.joints[j]])), ropes,
  }));
  writeFileSync("public/js/harness-data.js", `// Generated by scripts/harness/build.mjs: never edit. The built-in harnesses
// (harness.js): each one's ropes as the poser keeps them, tied on the default
// body in its arms position.

/** @type {readonly import("./harness.js").Harness[]} */
export const BUILT_IN_HARNESSES = Object.freeze(/** @type {import("./harness.js").Harness[]} */ (/** @type {unknown} */ (${JSON.stringify(out)})));
`);
}
