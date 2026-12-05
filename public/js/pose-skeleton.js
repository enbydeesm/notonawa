// The figure's bones as three.js objects, posed: where every joint, and
// every rope point, is in the room for a pose. No drawing here (that's
// pose-scene.js), so the unit tests can check poses with three.js's math
// alone: that a preset's hands really are behind its back, say.
//
// The bones are the body's own (figure-body.js: Anny's skeleton, its
// joints where the pose's body shape puts them), each lined up with the
// world at rest. A pose's joints turn them (figure-rig.js, DRIVES); a part
// of the body ("chest", "l_elbow"…) is the bone its rope points are kept on.

import { Bone, Object3D, Quaternion, Vector3 } from "./vendor/three.js";
import { JOINTS, DRIVES, TAPPED_AS, POSED_AS, WAIST_SHARE_OF_HIPS, anchorBone, carrierBone, jointRotation, bodyRotation, withBodyPreset, clampJoint, jointNamed } from "./figure-rig.js";
import { BONES, PARENTS, DEFAULT_SHAPE, bodyHeads, sameShape } from "./figure-body.js";
import { RING, BAMBOO, HASHIRA, ROPE, layerDepth, setShape, clamp, withPosture } from "./pose-format.js";
import { LIFT_RANGE } from "./figure-rig.js";
import { shoulderTurn, girdleShare } from "./shoulder.js";
import { makeBinding, restOf, weightsAt, surfaceAt, deform, undeform, groupOf } from "./pose-skin-bind.js";

/** @typedef {import("./pose-format.js").Pose} Pose */
/** @typedef {import("./pose-format.js").RopePoint} RopePoint */

/** The ring's size, and where ropes meet it (the bottom of the ring), cm. */
export const RING_RADIUS = 7.5;
/** The bamboo's thickness: ropes meet its underside, cm. */
export const BAMBOO_RADIUS = 2.5;

/**
 * A point in a hardpoint's own directions (cm), turned `turn` degrees
 * about the upright and moved to `at`, as a point in the room.
 * @param {[number, number, number]} at
 * @param {number} turn
 * @param {[number, number, number]} local
 */
function turned([ax, ay, az], turn, [x, y, z]) {
  const t = turn * Math.PI / 180;
  return new Vector3(ax + x * Math.cos(t) + z * Math.sin(t), ay + y, az - x * Math.sin(t) + z * Math.cos(t));
}

/**
 * A point in the room (cm) in a hardpoint's own directions: the bamboo's
 * from its middle, along it in x; the hashira's from its foot.
 * @param {Pose} pose
 * @param {"bamboo" | "hashira"} kind
 * @param {Vector3} world
 * @returns {[number, number, number]} cm
 */
export function toHardpoint(pose, kind, world) {
  const [ax, ay, az, turn] = kind === BAMBOO ? /** @type {number[]} */ (pose.bamboo)
    : [/** @type {number[]} */ (pose.hashira)[0], 0, /** @type {number[]} */ (pose.hashira)[1], /** @type {number[]} */ (pose.hashira)[2]];
  const t = turn * Math.PI / 180;
  const dx = world.x - ax, dz = world.z - az;
  return [dx * Math.cos(t) - dz * Math.sin(t), world.y - ay, dx * Math.sin(t) + dz * Math.cos(t)];
}

/**
 * A new skeleton at rest: the pelvis (the body's root), every body bone by
 * name (`all`), and every part by name (`bones`: the bone its rope points
 * are kept on).
 * @param {Object3D} [pelvis] the root to build on (a Group, in the scene)
 * @param {import("./figure-body.js").Shape} [shape] the body's shape
 */
export function makeSkeleton(pelvis = new Object3D(), shape = DEFAULT_SHAPE) {
  /** @type {Map<string, Object3D>} */
  const all = new Map();
  BONES.forEach((name, i) => {
    if (PARENTS[i] < 0) {
      all.set(name, pelvis);
      return;
    }
    const bone = new Bone();
    bone.name = name;
    /** @type {Object3D} */ (all.get(BONES[PARENTS[i]])).add(bone);
    all.set(name, bone);
  });
  // Each part's rope points are on its anchor: at its joint, carried by the
  // last bone it turns (which has the whole turn, twist included). Most
  // parts' anchor is that bone itself.
  /** @type {Map<string, Object3D>} */
  const bones = new Map(["pelvis", ...JOINTS.map((j) => j.name)].map((part) => {
    const carrier = /** @type {Object3D} */ (all.get(carrierBone(part)));
    if (carrierBone(part) === anchorBone(part)) return [part, carrier];
    const anchor = new Object3D();
    carrier.add(anchor);
    return [part, anchor];
  }));
  const skeleton = { pelvis, bones, all, shape: /** @type {import("./figure-body.js").Shape} */ ([...shape]), heads: /** @type {Float64Array} */ (new Float64Array(0)) };
  reshape(skeleton, shape);
  return skeleton;
}

/** @typedef {ReturnType<typeof makeSkeleton>} Skeleton */

/**
 * Moves the joints to where a body shape has them (the bones' turns stay).
 * @param {Skeleton} skeleton
 * @param {import("./figure-body.js").Shape} shape
 */
export function reshape(skeleton, shape) {
  const heads = bodyHeads(shape);
  BONES.forEach((name, i) => {
    const parent = PARENTS[i];
    if (parent < 0) return;
    /** @type {Object3D} */ (skeleton.all.get(name)).position.set(
      heads[i * 3] - heads[parent * 3], heads[i * 3 + 1] - heads[parent * 3 + 1], heads[i * 3 + 2] - heads[parent * 3 + 2],
    );
  });
  // An anchor apart from its carrier sits at the part's joint.
  for (const [part, anchor] of skeleton.bones) {
    if (anchor === skeleton.all.get(carrierBone(part))) continue;
    const a = BONES.indexOf(anchorBone(part)) * 3, c = BONES.indexOf(carrierBone(part)) * 3;
    anchor.position.set(heads[a] - heads[c], heads[a + 1] - heads[c + 1], heads[a + 2] - heads[c + 2]);
  }
  skeleton.shape = [...shape];
  skeleton.heads = heads;
}

/** The parts of the body: the pelvis, then each joint's. */
const PART_NAMES = Object.freeze(["pelvis", ...JOINTS.map((j) => j.name)]);

/**
 * Which part each body bone is tapped as: the part whose joint turns it
 * (or TAPPED_AS says: for a rope point; POSED_AS, posing), or, for one no
 * joint turns (a finger, a collarbone), its nearest parent's.
 * @param {{ posing?: boolean }} [options]
 * @returns {number[]} an index into PART_NAMES for each of BONES
 */
export function boneParts({ posing = false } = {}) {
  /** @type {Map<string, number>} */
  const driven = new Map();
  PART_NAMES.forEach((part, i) => { for (const [name] of DRIVES[part]) driven.set(name, i); });
  for (const [name, part] of Object.entries(posing ? POSED_AS : TAPPED_AS)) driven.set(name, PART_NAMES.indexOf(part));
  /** @type {number[]} */
  const out = [];
  BONES.forEach((name, i) => {
    out.push(driven.get(name) ?? (PARENTS[i] < 0 ? 0 : out[PARENTS[i]]));
  });
  return out;
}

/**
 * Which part each of the mesh's vertices is on: the one whose bones move
 * it most (for a rope point, or with `posing`, for posing: then the top of
 * the hips' area, by height, is the waist's, given the mesh's places).
 * @param {{ joints: Uint8Array, weights: Uint8Array, vertices: number, base?: Float32Array }} body
 * @param {{ posing?: boolean }} [options]
 * @returns {{ names: readonly string[], of: Uint8Array }} the parts, and an index into them per vertex
 */
export function vertexParts({ joints, weights, vertices, base }, options) {
  const parts = partsByWeight({ joints, weights, vertices }, options);
  if (options?.posing && base) {
    const hips = PART_NAMES.indexOf("hips"), waist = PART_NAMES.indexOf("spine");
    let low = Infinity, high = -Infinity;
    for (let v = 0; v < vertices; v++) {
      if (parts.of[v] !== hips) continue;
      low = Math.min(low, base[v * 3 + 1]);
      high = Math.max(high, base[v * 3 + 1]);
    }
    const from = high - (high - low) * WAIST_SHARE_OF_HIPS;
    for (let v = 0; v < vertices; v++) if (parts.of[v] === hips && base[v * 3 + 1] >= from) parts.of[v] = waist;
  }
  return parts;
}

/**
 * @param {{ joints: Uint8Array, weights: Uint8Array, vertices: number }} body
 * @param {{ posing?: boolean }} [options]
 * @returns {{ names: readonly string[], of: Uint8Array }}
 */
function partsByWeight({ joints, weights, vertices }, options) {
  const ofBone = boneParts(options);
  const of = new Uint8Array(vertices);
  const sums = new Float64Array(PART_NAMES.length);
  for (let v = 0; v < vertices; v++) {
    sums.fill(0);
    for (let k = 0; k < 4; k++) sums[ofBone[joints[v * 4 + k]]] += weights[v * 4 + k];
    let best = 0;
    for (let p = 1; p < sums.length; p++) if (sums[p] > sums[best]) best = p;
    of[v] = best;
  }
  return { names: PART_NAMES, of };
}

/** For working out a joint's swing and twist as quaternions. */
const turning = new Object3D();
const swing = new Quaternion();
const twist = new Quaternion();
const share = new Quaternion();
const tilt = new Quaternion();
const axis = new Vector3();
const UP = new Vector3(0, 1, 0);
const between = new Vector3();
const pivoted = new Vector3();

/** The Hips joint's turn of the pelvis, as a quaternion. @param {readonly number[] | undefined} angles @param {Quaternion} out */
function hipsTurn(angles, out) {
  const r = jointRotation("hips", [...(angles ?? [0, 0, 0])]);
  turning.rotation.set(r.x, r.y, r.z, r.order);
  return out.copy(turning.quaternion);
}

/**
 * The point between the hip joints, from the pelvis (its root), for the
 * skeleton's shape: what the Hips joint turns the pelvis about.
 * @param {Skeleton} skeleton
 * @param {Vector3} out
 */
function hipsMiddle({ heads }, out) {
  const l = BONES.indexOf("upperleg01.L") * 3, r = BONES.indexOf("upperleg01.R") * 3;
  return out.set((heads[l] + heads[r]) / 2 - heads[0], (heads[l + 1] + heads[r + 1]) / 2 - heads[1], (heads[l + 2] + heads[r + 2]) / 2 - heads[2]);
}

/**
 * Puts the skeleton in a pose (and works out where everything is).
 * @param {Skeleton} skeleton
 * @param {Pose} pose
 */
export function posed(skeleton, pose) {
  const { pelvis, all } = skeleton;
  if (pose.shape && !sameShape(pose.shape, skeleton.shape)) reshape(skeleton, pose.shape);
  // Poses saved before the figure could be moved have no shift.
  const [x, z] = pose.shift ?? [0, 0];
  pelvis.position.set(x, pose.lift, z);
  const turn = bodyRotation(pose.body);
  pelvis.rotation.set(turn.x, turn.y, turn.z, turn.order);
  // The Hips joint turns the pelvis (and all on it) about the point between
  // the hip joints, so tipping it forward leaves the hip joints in place.
  const hips = pose.joints.hips;
  if (hips && hips.some((a) => a !== 0)) {
    hipsTurn(hips, tilt);
    hipsMiddle(skeleton, between);
    pivoted.copy(between).applyQuaternion(tilt);
    pelvis.position.add(between.sub(pivoted).applyQuaternion(pelvis.quaternion));
    pelvis.quaternion.multiply(tilt);
  }
  for (const joint of JOINTS) {
    /** @type {import("./figure-rig.js").Drive} */
    let drive = DRIVES[joint.name];
    if (joint.name.endsWith("_shoulder")) {
      // A shoulder's swing and twist are shoulder.js's; the collarbone and
      // shoulder blade take more of the swing the higher the arm is raised.
      const angles = pose.joints[joint.name] ?? [];
      const turn = shoulderTurn(angles, /** @type {"l" | "r"} */ (joint.name[0]));
      swing.setFromAxisAngle(axis.set(...turn.axis), turn.swing);
      twist.setFromAxisAngle(UP, turn.twist);
      const { collarbone, blade } = girdleShare(angles[0] ?? 0);
      const [[c, , ct], [b, , bt], [u, , ut], [lower, ls, lt]] = drive;
      drive = [[c, collarbone, ct], [b, blade, bt], [u, 1 - collarbone - blade, ut], [lower, ls, lt]];
    } else {
      const r = jointRotation(joint.name, pose.joints[joint.name]);
      // The turn as a swing, then a twist about the bone's length: a joint
      // that shares them differently turns about y last (its twist), so the
      // two are its angles without and with only that turn.
      turnOf(r, drive);
    }
    // Each bone takes its share of each (they add up to the whole, as each
    // turns about the same axes, already turned by the ones above).
    for (const [name, swingShare, twistShare = swingShare] of drive) {
      const bone = /** @type {Object3D} */ (all.get(name));
      bone.quaternion.identity().slerp(swing, swingShare).multiply(share.identity().slerp(twist, twistShare));
    }
  }
  let root = pelvis;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld(true);
}

/**
 * A joint's turn (not a shoulder's) as `swing` and `twist`.
 * @param {{ x: number, y: number, z: number, order: import("./figure-rig.js").Joint["order"] }} r
 * @param {import("./figure-rig.js").Drive} drive
 */
function turnOf(r, drive) {
  if (drive.some(([, s, t = s]) => s !== t)) {
    turning.rotation.set(r.x, 0, r.z, r.order);
    swing.copy(turning.quaternion);
    turning.rotation.set(0, r.y, 0, r.order);
    twist.copy(turning.quaternion);
  } else {
    turning.rotation.set(r.x, r.y, r.z, r.order);
    swing.copy(turning.quaternion);
    twist.identity();
  }
}

/**
 * What the Hips sliders keep pointing where it was: the legs, and the
 * trunk from the waist up (the waist is the pelvis's own child, as the
 * thighs are, so the same turn makes up for the pelvis's).
 */
export const HIPS_KEEP = Object.freeze(["l_hip", "r_hip", "spine"]);

/** The hip's angles, from a turn (pelvis to thigh), as its sliders have them. */
const leg = new Quaternion();
const held = new Quaternion();

/**
 * A pose with the Hips joint changed, and the parts named kept pointing
 * where they were (their angles changed to make up for the pelvis's
 * turn), within their limits: the Hips sliders keep both legs and the
 * trunk above the waist, so only the pelvis pivots, the lower back
 * bending to meet it (past the waist's range, the trunk follows); a
 * dragged leg pulling the pelvis keeps the other leg.
 * @param {Pose} pose
 * @param {readonly number[]} angles the Hips joint's new angles
 * @param {readonly string[]} [kept] the joints on the pelvis to keep ("l_hip", "r_hip", "spine")
 * @param {{ exact?: boolean }} [options] exact: fractional angles, unclamped (while dragging)
 * @returns {Pose}
 */
export function withHips(pose, angles, kept = HIPS_KEEP, { exact = false } = {}) {
  const hips = exact ? [...angles] : clampJoint("hips", angles);
  const joints = { ...pose.joints, hips };
  hipsTurn(hips, tilt).invert().multiply(hipsTurn(pose.joints.hips, swing));
  for (const name of kept) {
    const joint = /** @type {import("./figure-rig.js").Joint} */ (jointNamed(name));
    const r = jointRotation(name, pose.joints[name]);
    turning.rotation.set(r.x, r.y, r.z, r.order);
    held.copy(tilt).multiply(leg.copy(turning.quaternion));
    turning.quaternion.copy(held);
    const turned = /** @type {Record<string, number>} */ (/** @type {unknown} */ (turning.rotation));
    const next = joint.moves.map((m) => m.sign * turned[m.axis] * 180 / Math.PI);
    joints[name] = exact ? next : clampJoint(name, next, pose.joints[name], joints);
  }
  return { ...pose, joints };
}

/**
 * How high the body's lowest joint is in a pose (cm).
 * @param {Skeleton} skeleton
 * @param {Pose} pose
 */
function lowestJoint(skeleton, pose) {
  posed(skeleton, pose);
  let low = Infinity;
  for (const bone of skeleton.all.values()) low = Math.min(low, bone.localToWorld(new Vector3()).y);
  return low;
}

/**
 * A pose with a new body shape, moved up or down so the body's lowest
 * point stays as high as it was: feet stay on the floor standing, knees
 * kneeling, and a body lying down stays down.
 * @param {Skeleton} skeleton any (it's posed)
 * @param {Pose} pose
 * @param {import("./figure-body.js").Shape} shape
 * @returns {Pose}
 */
export function withShape(skeleton, pose, shape) {
  return keptLowest(skeleton, pose, setShape(pose, shape));
}

/**
 * A changed pose moved up or down so its lowest point is as high as it
 * was before the change.
 * @param {Skeleton} skeleton any (it's posed)
 * @param {Pose} before
 * @param {Pose} after
 * @returns {Pose}
 */
export function keptLowest(skeleton, before, after) {
  const drop = lowestJoint(skeleton, before) - lowestJoint(skeleton, after);
  return Math.abs(drop) < 0.5 ? after : { ...after, lift: clamp(after.lift + drop, LIFT_RANGE) };
}

/**
 * The Hips sliders' change: the pelvis turned, both legs and the trunk
 * kept pointing where they were, and the body moved up or down to keep its lowest point
 * (one hip hiked lifts the other leg rather than pushing a foot into the floor).
 * @param {Skeleton} skeleton any (it's posed)
 * @param {Pose} pose
 * @param {readonly number[]} angles the Hips joint's new angles
 * @returns {Pose}
 */
export const withHipsOn = (skeleton, pose, angles) => keptLowest(skeleton, pose, withHips(pose, angles));

/**
 * A body preset's height (and a saved one's) is for the default body: a
 * shorter or taller body is put in it on the default body, then given its
 * own shape, which keeps its lowest point where it was (standing on the
 * floor, kneeling on it, lying at the same height).
 * @param {Skeleton} skeleton any (it's posed)
 * @param {Pose} pose
 * @param {import("./figure-rig.js").BodyPreset} preset
 * @returns {Pose}
 */
export function withBodyPresetOn(skeleton, pose, preset) {
  const onDefault = setShape(pose, [...DEFAULT_SHAPE]);
  return withShape(skeleton, withPosture(onDefault, withBodyPreset(onDefault, preset)), pose.shape);
}

/**
 * A pose as it would be on the default body, its height changed to keep its
 * lowest point where it is: what a body preset is saved as and compared with.
 * @param {Skeleton} skeleton
 * @param {Pose} pose
 * @returns {Pose}
 */
export const onDefaultBody = (skeleton, pose) => withShape(skeleton, pose, [...DEFAULT_SHAPE]);

/**
 * Where a point on a bone is in the room (cm), the skeleton posed.
 * @param {Skeleton} skeleton
 * @param {string} bone
 * @param {[number, number, number]} [cm] from the bone's joint, in its own directions
 */
export const onBone = ({ bones }, bone, cm = [0, 0, 0]) =>
  /** @type {Object3D} */ (bones.get(bone)).localToWorld(new Vector3(...cm));

/**
 * The skin rope points follow (pose-skin-bind.js), once the mesh is loaded
 * (useSkin): until then, and in tests that don't load it, a point turns
 * with its own bone alone. @type {import("./pose-skin-bind.js").Binding | null}
 */
let binding = null;

/**
 * Rope points on the body follow this mesh's skin from now on (the 3D
 * view calls it once the body has loaded); null, a point turns with its
 * own bone alone again (for tests).
 * @param {import("./figure-body.js").Body | null} body
 */
export function useSkin(body) {
  binding = body ? makeBinding(body, vertexParts(body)) : null;
}

/** Whether rope points follow the skin (useSkin). */
export const followsSkin = () => binding !== null;

/**
 * Where a part's joint is on the straight body (cm from the pelvis).
 * @param {Skeleton} skeleton @param {string} part
 */
function anchorRest({ heads }, part) {
  const i = BONES.indexOf(anchorBone(part)), root = PARENTS.indexOf(-1);
  return new Vector3(heads[i * 3] - heads[root * 3], heads[i * 3 + 1] - heads[root * 3 + 1], heads[i * 3 + 2] - heads[root * 3 + 2]);
}

/**
 * A point on the body, on the straight body (cm from the pelvis), with its
 * skin weights: out from the skin by its layer, the way the skin faces.
 * @param {Skeleton} skeleton
 * @param {string} part
 * @param {[number, number, number]} cm from the part's joint
 * @param {number} [layer]
 * @returns {{ p: Vector3, weights: import("./pose-skin-bind.js").Weights, rest: import("./pose-skin-bind.js").Rest }}
 */
export function restPoint(skeleton, part, cm, layer = 0) {
  const skin = /** @type {import("./pose-skin-bind.js").Binding} */ (binding);
  const rest = restOf(skin, skeleton.shape, skeleton.heads);
  const p = anchorRest(skeleton, part).add(new Vector3(...cm));
  const weights = weightsAt(skin, rest, [groupOf(part)], p);
  if (layer) p.addScaledVector(weights.normal, layerDepth(layer));
  return { p, weights, rest };
}

/**
 * The skin under a point on the straight body, of these parts: the point
 * on it, the way it faces, and how far out from it the point is (in, below 0).
 * @param {Skeleton} skeleton @param {readonly string[]} parts @param {Vector3} p
 */
export function skinUnder(skeleton, parts, p) {
  const skin = /** @type {import("./pose-skin-bind.js").Binding} */ (binding);
  return surfaceAt(skin, restOf(skin, skeleton.shape, skeleton.heads), [...new Set(parts.map(groupOf))], p);
}

/**
 * A point on the straight body (restPoint's, or between two of them) on
 * the body as posed, moved as the skin of these parts there is.
 * @param {Skeleton} skeleton posed
 * @param {readonly string[]} parts the stretches of skin it's on
 * @param {Vector3} p
 */
export function skinPoint(skeleton, parts, p) {
  const skin = /** @type {import("./pose-skin-bind.js").Binding} */ (binding);
  const rest = restOf(skin, skeleton.shape, skeleton.heads);
  return deform(skeleton.all, rest, weightsAt(skin, rest, [...new Set(parts.map(groupOf))], p), p);
}

/**
 * Where a rope point is in the room (cm), the skeleton posed. A cinch's
 * spot on another rope is on the straight line between that rope's two
 * points, before the cinch pulls it (pose-cinch.js).
 * @param {Skeleton} skeleton
 * @param {RopePoint} point
 * @param {Pose} pose
 * @returns {Vector3}
 */
/** Each body rope point's place on the straight body, by its array (ropePoint). @type {WeakMap<object, { key: string, p: Vector3, weights: import("./pose-skin-bind.js").Weights, rest: import("./pose-skin-bind.js").Rest }>} */
const restPoints = new WeakMap();

export function ropePoint(skeleton, point, pose) {
  const [bone, x, y, z, layer = 0] = point;
  if (bone === ROPE) {
    const { p } = pose.ropes[x];
    return ropePoint(skeleton, p[y], pose).lerp(ropePoint(skeleton, p[y + 1], pose), z / 1000);
  }
  if (bone === RING) {
    const [rx, ry, rz] = /** @type {number[]} */ (pose.ring);
    return new Vector3(rx, ry - RING_RADIUS, rz);
  }
  if (bone === BAMBOO) {
    const [bx, by, bz, turn] = /** @type {number[]} */ (pose.bamboo);
    return turned([bx, by, bz], turn, [x / 10, -BAMBOO_RADIUS, 0]);
  }
  if (bone === HASHIRA) {
    const [hx, hz, turn] = /** @type {number[]} */ (pose.hashira);
    return turned([hx, 0, hz], turn, [x / 10, y / 10, z / 10]);
  }
  /** @type {[number, number, number]} */
  const at = [x / 10, y / 10, z / 10];
  if (binding) {
    // Where the skin there is, as posed (pose-skin-bind.js). Where it is on
    // the straight body is kept for the point and the body shape: a solver
    // measuring a harness asks for the same points thousands of times.
    const key = `${skeleton.shape.join()}|${x},${y},${z},${layer}`;
    let kept = restPoints.get(point);
    if (!kept || kept.key !== key) restPoints.set(point, kept = { key, ...restPoint(skeleton, bone, at, layer) });
    return deform(skeleton.all, kept.rest, kept.weights, kept.p);
  }
  if (layer) {
    // Out from the skin by its layer: away from the part's middle line, the
    // bone's own long direction (a foot's and toes' is forward, the rest
    // up and down), so it lies over the ropes beneath it.
    const long = /_(ankle|toes)$/.test(bone) ? 2 : 1;
    const out = at.map((v, i) => (i === long ? 0 : v));
    const across = Math.hypot(...out);
    if (across > 0.5) for (const i of [0, 1, 2]) at[i] += out[i] / across * layerDepth(layer);
  }
  return onBone(skeleton, bone, at);
}

/**
 * A point in the room (cm) as the millimetres from a bone a rope point is
 * kept in, the skeleton posed.
 * @param {Skeleton} skeleton
 * @param {string} bone
 * @param {Vector3} world
 * @returns {[number, number, number]}
 */
export function toBone(skeleton, bone, world) {
  const anchor = /** @type {Object3D} */ (skeleton.bones.get(bone));
  if (!binding) {
    const local = anchor.worldToLocal(world.clone());
    return [Math.round(local.x * 10), Math.round(local.y * 10), Math.round(local.z * 10)];
  }
  // The point on the straight body that the skin puts there.
  const skin = binding, from = anchorRest(skeleton, bone);
  const rest = restOf(skin, skeleton.shape, skeleton.heads);
  const p = undeform(skeleton.all, anchor, from, (q) => weightsAt(skin, rest, [groupOf(bone)], q), rest, world).sub(from);
  return [Math.round(p.x * 10), Math.round(p.y * 10), Math.round(p.z * 10)];
}
