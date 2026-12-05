// Building the built-in harnesses (scripts/harness/build.mjs): the real body
// from public/figure, posed in a harness's position, and helpers that lay
// rope on its skin as a rigger would (bands round the chest and arms,
// lines over the shoulders, cuffs round a limb), kept as the poser keeps
// rope points: millimetres from a bone, on the skin as it is there.
import { readFileSync } from "node:fs";
import { Matrix4, Vector3 } from "../../public/js/vendor/three.js";
import { BONES, BODY_FILE, readBody, bodyPositions } from "../../public/js/figure-body.js";
import { toDualQuat, skinPoint, boneKinds, vertexShares } from "../../public/js/pose-skinning.js";
import { bindInverses } from "../../public/js/pose-skin-bind.js";
import { MAX_ROPE_POINTS, ropeSpot } from "../../public/js/pose-format.js";
import { makeSkeleton, posed, toBone, useSkin, vertexParts, onBone, ropePoint } from "../../public/js/pose-skeleton.js";
import { bonePoint } from "../../public/js/pose-format.js";

const file = readFileSync(`public${BODY_FILE}`);
export const body = readBody(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
export const parts = vertexParts(body);
const shares = vertexShares(body, boneKinds(BONES));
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
    out.set(skinPoint(ms, ws, shares[v], [bind[v * 3], bind[v * 3 + 1], bind[v * 3 + 2]]), v * 3);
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
  let pt = bonePoint(bone, toBone(fig.skeleton, bone, p));
  // Where the skin blends between parts (the top of a shoulder turned
  // round), working a place back onto one bone can miss it: the part next
  // to it that lands nearest is taken instead.
  const missOf = (/** @type {any} */ q) => ropePoint(fig.skeleton, q, fig.pose).distanceTo(p);
  if (missOf(pt) > 0.5) {
    const near = { l_shoulder: ["chest"], r_shoulder: ["chest"], chest: ["l_shoulder", "r_shoulder", "spine", "head"], spine: ["chest", "pelvis"],
      l_elbow: ["l_shoulder"], r_elbow: ["r_shoulder"], pelvis: ["spine"] }[bone] ?? [];
    for (const other of near.filter((n) => !only || only.includes(n))) {
      const q = bonePoint(other, toBone(fig.skeleton, other, p));
      if (missOf(q) < missOf(pt)) pt = q;
    }
  }
  if (process.env.HARNESS_MISS) {
    const miss = missOf(pt);
    if (miss > 0.5) console.log("miss", pt[0], miss.toFixed(2), p.toArray().map((v) => v.toFixed(1)).join(","));
  }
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

/** Each vertex's normal on the skin as posed (worked out once a figure). */
export function normalsOf(fig) {
  if (fig.normals) return fig.normals;
  const n = new Float32Array(fig.skin.length);
  const f = body.faces;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < f.length; i += 3) {
    a.fromArray(fig.skin, f[i] * 3); b.fromArray(fig.skin, f[i + 1] * 3); c.fromArray(fig.skin, f[i + 2] * 3);
    const face = b.clone().sub(a).cross(c.clone().sub(a));
    for (const v of [f[i], f[i + 1], f[i + 2]]) { n[v * 3] += face.x; n[v * 3 + 1] += face.y; n[v * 3 + 2] += face.z; }
  }
  for (let v = 0; v < n.length; v += 3) {
    const len = Math.hypot(n[v], n[v + 1], n[v + 2]) || 1;
    n[v] /= len; n[v + 1] /= len; n[v + 2] /= len;
  }
  return (fig.normals = n);
}

/** The skin nearest a place (on these parts), `out` cm off it along the skin's normal. */
export function onSkin(fig, names, q, out = 0.8) {
  const ns = normalsOf(fig);
  let best = -1, d = Infinity;
  for (const v of onParts(names)) {
    const e = (fig.skin[v * 3] - q.x) ** 2 + (fig.skin[v * 3 + 1] - q.y) ** 2 + (fig.skin[v * 3 + 2] - q.z) ** 2;
    if (e < d) [best, d] = [v, e];
  }
  // Along the skin's normal there onto the plane it faces, so the place
  // keeps where it is across the skin (not snapped to the vertex).
  const n = V(ns, best);
  const lift = V(fig.skin, best).sub(q).dot(n) + out;
  return { p: q.clone().addScaledVector(n, lift), v: best };
}

/**
 * A rope laid as a rigger taps it: the places given, in order, on the
 * skin (layer 0), and where the rope crosses rope laid before it a point
 * is put in a layer up, and only there: on the new rope where it goes
 * over, or on the rope it crosses where a tap is marked `under` (the
 * stretch to it goes under what it crosses, as a line passing behind a
 * stem). Crossings are found between the taps, along the skin (the line
 * between two taps pulled onto it every `sample` cm), or straight for a
 * stretch to or from a tap marked `air` (off the skin, a stem between the
 * arms). Each separate crossing gets its own point.
 * @param {any} fig @param {{ p: Vector3, v: number, under?: boolean, air?: boolean }[]} taps
 * @param {{ sample?: number, near?: number }} [options]
 * @returns {{ p: Vector3, v: number, layer: number }[]}
 */
export function layRope(fig, taps, { sample = 1, near = 1.1 } = {}) {
  const partOf = (/** @type {number} */ v) => parts.names[parts.of[v]];
  /** Each stretch: its places between its taps, and the points put in it (by place). */
  const laid = [];
  const tapLayer = taps.map(() => 0);
  const layerOf = (/** @type {any} */ seg) => Math.max(0, ...seg.inserts.map((/** @type {any} */ x) => x.pt.layer));
  for (let i = 1; i < taps.length; i++) {
    const [a, b] = [taps[i - 1], taps[i]];
    const names = [...new Set([partOf(a.v), partOf(b.v)])];
    const air = a.air || b.air;
    const n = Math.max(1, Math.round(a.p.distanceTo(b.p) / sample));
    const at = [];
    for (let k = 1; k < n; k++) {
      const q = a.p.clone().lerp(b.p, k / n);
      const s = onSkin(fig, names, q);
      at.push(air ? { p: q, v: s.v } : s);
    }
    const seg = { at, inserts: [] };
    // Each run of places near rope laid before (not the two stretches just before) is one crossing.
    const earlier = laid.slice(0, -2);
    /** @type {{ k: number, j: number, m: number, d: number } | null} */
    let run = null;
    const close = () => {
      if (!run) return;
      const other = earlier[run.j];
      if (b.under) other.inserts.push({ k: run.m, pt: { ...other.at[run.m], layer: Math.min(4, layerOf(seg) + 1) } });
      else seg.inserts.push({ k: run.k, pt: { ...at[run.k], layer: Math.min(4, layerOf(other) + 1) } });
      run = null;
    };
    for (let k = 0; k < at.length; k++) {
      let hit = null;
      earlier.forEach((other, j) => other.at.forEach((q, m) => {
        const d = q.p.distanceTo(at[k].p);
        if (d < near && (!hit || d < hit.d)) hit = { k, j, m, d };
      }));
      // Not right at the taps: a tap on rope is handled below.
      if (hit && k > 0 && k < at.length - 1) {
        if (!run || hit.d < run.d) run = run ? { ...hit } : hit;
      } else close();
    }
    close();
    laid.push(seg);
    // A tap on top of rope laid before goes over it too.
    for (const other of laid.slice(0, -3)) for (const q of other.at) if (q.p.distanceTo(b.p) < near) tapLayer[i] = Math.max(tapLayer[i], layerOf(other) + 1);
    tapLayer[i] = Math.min(4, tapLayer[i]);
  }
  const out = [{ ...taps[0], layer: 0 }];
  laid.forEach((seg, i) => {
    for (const { pt } of [...seg.inserts].sort((x, y) => x.k - y.k)) out.push(pt);
    out.push({ ...taps[i + 1], layer: tapLayer[i + 1] });
  });
  return out;
}

/**
 * The ropes for one continuous rope's points: up to MAX_ROPE_POINTS a
 * rope, each after the first tied on at the end of the one before (as the
 * poser carries a full rope on), the layers as laid.
 * @param {any} fig @param {{ p: Vector3, v: number, layer: number }[]} laid
 * @param {(points: any[]) => any} rope makes a rope from points
 */
export function continuous(fig, laid, rope) {
  const all = laid.map((t) => point(fig, t, t.layer));
  const ropes = [];
  let rest = all;
  while (rest.length > MAX_ROPE_POINTS) {
    ropes.push(rope(rest.slice(0, MAX_ROPE_POINTS)));
    rest = [ropeSpot(ropes.length - 1, MAX_ROPE_POINTS - 2, 1), ...rest.slice(MAX_ROPE_POINTS)];
  }
  ropes.push(rope(rest));
  return ropes;
}

/**
 * A line of places with the ones it can do without left out (Douglas and
 * Peucker's way): a place goes if the line between the ones either side
 * passes within `tol` cm of it, so a flat stretch (across the chest) keeps
 * a few and a curve (round an arm) keeps as many as it needs, as a rigger
 * tapping would. The first and last stay.
 * @template {{ p: Vector3 }} T @param {T[]} list @param {number} [tol]
 * @returns {T[]}
 */
export function fewer(list, tol = 0.5) {
  if (list.length < 3) return list;
  const keep = new Set([0, list.length - 1]);
  const split = (/** @type {number} */ a, /** @type {number} */ b) => {
    let far = -1, at = -1;
    const [pa, pb] = [list[a].p, list[b].p];
    const ab = pb.clone().sub(pa), len2 = ab.lengthSq() || 1;
    for (let i = a + 1; i < b; i++) {
      const t = Math.max(0, Math.min(1, list[i].p.clone().sub(pa).dot(ab) / len2));
      const d = list[i].p.distanceTo(pa.clone().addScaledVector(ab, t));
      if (d > far) [far, at] = [d, i];
    }
    if (far > tol) {
      keep.add(at);
      split(a, at);
      split(at, b);
    }
  };
  split(0, list.length - 1);
  return list.filter((_, i) => keep.has(i));
}
