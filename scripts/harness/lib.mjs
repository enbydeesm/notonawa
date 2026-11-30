// Building the built-in harnesses (scripts/harness/build.mjs): the real body
// from public/figure, posed in a harness's position, and helpers that lay
// rope on its skin as a rigger would (bands round the chest and arms,
// lines over the shoulders, cuffs round a limb), kept as the poser keeps
// rope points: millimetres from a bone, on the skin as it is there.
import { readFileSync } from "node:fs";
import { Matrix4, Vector3 } from "../../public/js/vendor/three.js";
import { BONES, BODY_FILE, readBody, bodyPositions } from "../../public/js/figure-body.js";
import { toDualQuat, blendDualQuats, dqTransform } from "../../public/js/pose-skinning.js";
import { bindInverses } from "../../public/js/pose-skin-bind.js";
import { makeSkeleton, posed, toBone, useSkin, vertexParts, onBone } from "../../public/js/pose-skeleton.js";
import { bonePoint } from "../../public/js/pose-format.js";

const file = readFileSync(`public${BODY_FILE}`);
export const body = readBody(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
export const parts = vertexParts(body);
useSkin(body);

/** Every vertex where the 3D view draws it. */
export function skinned(skeleton) {
  const bind = bodyPositions(body, skeleton.shape);
  const inverses = bindInverses(skeleton.shape);
  const motions = BONES.map((name, i) => toDualQuat(new Matrix4()
    .multiplyMatrices(skeleton.all.get(name).matrixWorld, inverses[i]).elements));
  const out = new Float32Array(bind.length);
  for (let v = 0; v < body.vertices; v++) {
    const ms = [], ws = [];
    for (let k = 0; k < 4; k++) {
      const w = body.weights[v * 4 + k] / 255;
      if (w) { ms.push(motions[body.joints[v * 4 + k]]); ws.push(w); }
    }
    out.set(dqTransform(blendDualQuats(ms, ws), [bind[v * 3], bind[v * 3 + 1], bind[v * 3 + 2]]), v * 3);
  }
  return out;
}

/** The body posed: its skeleton and skin. */
export function figure(pose) {
  const skeleton = makeSkeleton(undefined, pose.shape);
  posed(skeleton, pose);
  return { skeleton, pose, skin: skinned(skeleton) };
}

export const V = (p, v) => new Vector3(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
export const joint = (fig, name, cm) => onBone(fig.skeleton, name, cm);

/** Vertices on these parts. */
export function onParts(names) {
  const ids = new Set(names.map((n) => parts.names.indexOf(n)));
  const out = [];
  for (let v = 0; v < body.vertices; v++) if (ids.has(parts.of[v])) out.push(v);
  return out;
}

/** 2D convex hull (Andrew's monotone chain) of [a, b, v] triples. */
function hull(pts) {
  const s = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of s) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  for (const p of s.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * A loop of rope round a slice of the body: the vertices of these parts
 * within `thick` cm of a plane (its normal one of the axes, at `at`), their
 * outline taken tight as a rope would (a convex hull, bridging the gaps
 * between the chest and an arm), `out` cm off the skin, `n` points round
 * starting nearest `start` (a direction in the slice's two other axes) and
 * going round the `turn` way.
 * @returns {{ p: Vector3, v: number }[]} each point and the vertex nearest it
 */
export function sliceLoop(fig, names, axis, at, { thick = 1, out = 0.8, n = 24, start = [0, -1], turn = 1, keep } = {}) {
  const [a, b] = [0, 1, 2].filter((i) => i !== axis);
  const pts = [];
  for (const v of onParts(names)) {
    const c = fig.skin[v * 3 + axis];
    if (Math.abs(c - at) > thick) continue;
    if (keep && !keep(V(fig.skin, v))) continue;
    pts.push([fig.skin[v * 3 + a], fig.skin[v * 3 + b], v]);
  }
  if (pts.length < 3) throw new Error(`nothing to loop round at ${at}`);
  let h = hull(pts);
  // Centre, to push the outline outward.
  const cx = h.reduce((s, p) => s + p[0], 0) / h.length, cy = h.reduce((s, p) => s + p[1], 0) / h.length;
  // Perimeter, then n points evenly round it.
  const seg = h.map((p, i) => { const q = h[(i + 1) % h.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  const total = seg.reduce((x, y) => x + y, 0);
  // Start at the hull point furthest in the start direction.
  let s0 = 0;
  h.forEach((p, i) => { if ((p[0] - cx) * start[0] + (p[1] - cy) * start[1] > (h[s0][0] - cx) * start[0] + (h[s0][1] - cy) * start[1]) s0 = i; });
  h = [...h.slice(s0), ...h.slice(0, s0)];
  if (turn < 0) h = [h[0], ...h.slice(1).reverse()];
  const segs = h.map((p, i) => { const q = h[(i + 1) % h.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  const res = [];
  for (let k = 0; k < n; k++) {
    let d = total * k / n, i = 0;
    while (d > segs[i]) { d -= segs[i]; i = (i + 1) % h.length; }
    const p = h[i], q = h[(i + 1) % h.length], t = segs[i] ? d / segs[i] : 0;
    let x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
    const dx = x - cx, dy = y - cy, len = Math.hypot(dx, dy) || 1;
    x += dx / len * out; y += dy / len * out;
    const w = new Vector3(); w.setComponent(axis, at); w.setComponent(a, x); w.setComponent(b, y);
    res.push({ p: w, v: (t < 0.5 ? p : q)[2] });
  }
  return res;
}

/**
 * The skin's outside in one direction near a point: the vertex of these
 * parts within `near` cm of the line through `from` along `dir`, furthest
 * along it, and `out` cm past it.
 */
export function skinTowards(fig, names, from, dir, { near = 2.2, out = 0.8 } = {}) {
  const d = dir.clone().normalize();
  let best = -1, far = -Infinity;
  for (const v of onParts(names)) {
    const p = V(fig.skin, v).sub(from);
    const along = p.dot(d);
    if (p.clone().addScaledVector(d, -along).length() > near) continue;
    if (along > far) [best, far] = [v, along];
  }
  if (best < 0) throw new Error("no skin that way");
  return { p: from.clone().addScaledVector(d, far + out), v: best };
}

/** A rope point for a place on the body: kept on the part of the vertex nearest it. */
export function point(fig, { p, v }, layer = 0, only = null) {
  let bone = parts.names[parts.of[v]];
  if (only && !only.includes(bone)) {
    // The nearest vertex of the parts allowed.
    let best = -1, far = Infinity;
    for (const u of onParts(only)) { const d = V(fig.skin, u).distanceTo(p); if (d < far) [best, far] = [u, d]; }
    bone = parts.names[parts.of[best]];
  }
  const mm = toBone(fig.skeleton, bone, p);
  const pt = bonePoint(bone, mm);
  return layer ? [...pt, layer] : pt;
}

const AXIS = { back: new Vector3(0, 0, -1), front: new Vector3(0, 0, 1), up: new Vector3(0, 1, 0), left: new Vector3(1, 0, 0), right: new Vector3(-1, 0, 0) };

/**
 * A line on the skin through waypoints [x, y, face] (face: "front" or
 * "back" of the trunk, or "top" over a shoulder at that x, from inside the
 * body at z), a point every `step` cm along it.
 */
export function skinLine(fig, names, waypoints, { step = 2.5, out = 0.8, z = -1 } = {}) {
  const at = ([x, y, face, zz = z]) => (face === "top"
    ? skinTowards(fig, names, new Vector3(x, y - 12, zz), AXIS.up, { out })
    : face === "left" || face === "right" ? skinTowards(fig, names, new Vector3(0, y, zz), AXIS[face], { out })
      : skinTowards(fig, names, new Vector3(x, y, face === "front" ? 2 : -1), AXIS[face], { out }));
  const res = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [a, b] = [waypoints[i], waypoints[i + 1]];
    const pa = at(a).p, pb = at(b).p;
    const n = Math.max(1, Math.round(pa.distanceTo(pb) / step));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const t = k / n;
      if (a[2] === b[2]) {
        const w = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2], (a[3] ?? z) + ((b[3] ?? z) - (a[3] ?? z)) * t];
        res.push(at(w));
      } else {
        // Over a shoulder: between the front or back and the top, straight
        // between the two and pushed out of the skin along the way from the
        // shoulder's middle.
        const p = pa.clone().lerp(pb, t);
        const sideways = [a[2], b[2]].some((f) => f === "left" || f === "right");
        const mid = sideways ? new Vector3(0, p.y, 2) : new Vector3(p.x, p.y - 6, z);
        res.push(skinTowards(fig, names, mid, p.clone().sub(mid), { out }));
      }
    }
  }
  return res;
}

/**
 * A loop of rope round a limb (or a bundle of them) where a plane cuts it:
 * the plane through `origin` across `normal`, the vertices of these parts
 * within `thick` cm of it, their outline taken tight, `out` cm off, `n`
 * points round from the side `start` (a direction) faces.
 */
export function planeLoop(fig, names, origin, normal, { thick = 1, out = 0.8, n = 16, start = new Vector3(0, 0, -1), keep, reach = 9 } = {}) {
  const nn = normal.clone().normalize();
  const e1 = start.clone().addScaledVector(nn, -start.dot(nn)).normalize();
  const e2 = nn.clone().cross(e1);
  const pts = [];
  for (const v of onParts(names)) {
    const q = V(fig.skin, v).sub(origin);
    if (Math.abs(q.dot(nn)) > thick || q.length() > reach) continue;
    if (keep && !keep(V(fig.skin, v))) continue;
    pts.push([q.dot(e1), q.dot(e2), v]);
  }
  if (pts.length < 3) throw new Error("nothing to loop round there");
  const h = hull(pts);
  const cx = h.reduce((s, p) => s + p[0], 0) / h.length, cy = h.reduce((s, p) => s + p[1], 0) / h.length;
  let s0 = 0;
  h.forEach((p, i) => { if (p[0] - cx > h[s0][0] - cx) s0 = i; });
  const ring = [...h.slice(s0), ...h.slice(0, s0)];
  const segs = ring.map((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  const total = segs.reduce((x, y) => x + y, 0);
  const res = [];
  for (let k = 0; k < n; k++) {
    let d = total * k / n, i = 0;
    while (d > segs[i]) { d -= segs[i]; i = (i + 1) % ring.length; }
    const p = ring[i], q = ring[(i + 1) % ring.length], t = segs[i] ? d / segs[i] : 0;
    let x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
    const dx = x - cx, dy = y - cy, len = Math.hypot(dx, dy) || 1;
    x += dx / len * out; y += dy / len * out;
    res.push({ p: origin.clone().addScaledVector(e1, x).addScaledVector(e2, y), v: (t < 0.5 ? p : q)[2] });
  }
  return res;
}
