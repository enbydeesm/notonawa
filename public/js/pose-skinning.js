// Dual-quaternion skinning for the poser's body: each vertex is moved by a
// blend of its bones' turns and moves as one rigid motion, rather than a
// blend of where each bone would put it (three.js's own, linear blending).
// A tightly bent elbow or knee then keeps its volume and rounds off,
// rather than folding to a sharp point, and a twisted forearm doesn't
// shrink. Pure: the shader code is a string, and the CPU's version
// (dqTransform, for tapping the body where it's drawn) is plain math.
//
// Where a limb meets the trunk (the armpit and the front of the hip), the
// skin is blended in straight lines instead (linear blending), more the
// more evenly it's shared between the trunk and the limb (straightShare):
// there, dual quaternions swing the shared skin round in an arc with the
// limb, so a raised arm pulled the side of the chest out into a wing, and
// a thigh drawn up and out pushed the front of the hip into a pit, where
// skin stretched straight across looks as a body does.
//
// Bone matrices are rigid (a turn and a move, no scaling), as the body's
// are. The body's bind matrix is the identity, so it's left out.

/**
 * A rigid motion as a dual quaternion: its turn (`r`, x y z w) and its
 * move (`d`, the dual part).
 * @typedef {{ r: [number, number, number, number], d: [number, number, number, number] }} DualQuat
 */

/**
 * The turn of a rigid 4 × 4 matrix as a quaternion.
 * @param {ArrayLike<number>} e the matrix's elements, column by column (three.js's Matrix4.elements)
 * @returns {[number, number, number, number]}
 */
function turnOf(e) {
  // R(row, column) = e[column * 4 + row]
  const r00 = e[0], r10 = e[1], r20 = e[2], r01 = e[4], r11 = e[5], r21 = e[6], r02 = e[8], r12 = e[9], r22 = e[10];
  const trace = r00 + r11 + r22;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    return [(r21 - r12) / s, (r02 - r20) / s, (r10 - r01) / s, s / 4];
  }
  if (r00 > r11 && r00 > r22) {
    const s = Math.sqrt(1 + r00 - r11 - r22) * 2;
    return [s / 4, (r01 + r10) / s, (r02 + r20) / s, (r21 - r12) / s];
  }
  if (r11 > r22) {
    const s = Math.sqrt(1 + r11 - r00 - r22) * 2;
    return [(r01 + r10) / s, s / 4, (r12 + r21) / s, (r02 - r20) / s];
  }
  const s = Math.sqrt(1 + r22 - r00 - r11) * 2;
  return [(r02 + r20) / s, (r12 + r21) / s, s / 4, (r10 - r01) / s];
}

/**
 * A rigid matrix as a dual quaternion.
 * @param {ArrayLike<number>} e column by column
 * @returns {DualQuat}
 */
export function toDualQuat(e) {
  const [x, y, z, w] = turnOf(e);
  const [tx, ty, tz] = [e[12], e[13], e[14]];
  // d = ½ (t, 0) × r
  return {
    r: [x, y, z, w],
    d: [
      0.5 * (tx * w + ty * z - tz * y),
      0.5 * (ty * w + tz * x - tx * z),
      0.5 * (tz * w + tx * y - ty * x),
      -0.5 * (tx * x + ty * y + tz * z),
    ],
  };
}

/**
 * Blends rigid motions by weight, each turned the same way round as the
 * first (q and −q are the same turn), and normalised.
 * @param {DualQuat[]} motions
 * @param {ArrayLike<number>} weights
 * @returns {DualQuat}
 */
export function blendDualQuats(motions, weights) {
  const r = [0, 0, 0, 0], d = [0, 0, 0, 0];
  const first = motions[0].r;
  motions.forEach(({ r: qr, d: qd }, i) => {
    const w = weights[i];
    if (!w) return;
    const sign = qr[0] * first[0] + qr[1] * first[1] + qr[2] * first[2] + qr[3] * first[3] < 0 ? -w : w;
    for (let k = 0; k < 4; k++) {
      r[k] += sign * qr[k];
      d[k] += sign * qd[k];
    }
  });
  const length = Math.hypot(r[0], r[1], r[2], r[3]) || 1;
  return {
    r: /** @type {[number, number, number, number]} */ (r.map((n) => n / length)),
    d: /** @type {[number, number, number, number]} */ (d.map((n) => n / length)),
  };
}

/**
 * A point moved by a (normalised) dual quaternion.
 * @param {DualQuat} dq
 * @param {[number, number, number]} p
 * @returns {[number, number, number]}
 */
export function dqTransform({ r, d }, [px, py, pz]) {
  const [x, y, z, w] = r;
  // Turned: p + 2 r × (r × p + w p)
  const cx = y * pz - z * py + w * px, cy = z * px - x * pz + w * py, cz = x * py - y * px + w * pz;
  const tx = px + 2 * (y * cz - z * cy), ty = py + 2 * (z * cx - x * cz), tz = pz + 2 * (x * cy - y * cx);
  // Moved: 2 (w d − d.w r + r × d)
  const mx = 2 * (w * d[0] - d[3] * x + (y * d[2] - z * d[1]));
  const my = 2 * (w * d[1] - d[3] * y + (z * d[0] - x * d[2]));
  const mz = 2 * (w * d[2] - d[3] * z + (x * d[1] - y * d[0]));
  return [tx + mx, ty + my, tz + mz];
}

/** The trunk's bones beside the shoulders and hips. */
const TRUNK_BONE = /^(root|pelvis\.[LR]|spine0[1-5]|clavicle\.[LR]|shoulder01\.[LR])$/;
/** The upper arms' and thighs' bones. */
const LIMB_BONE = /^(upperarm0[12]|upperleg0[12])\.[LR]$/;

/**
 * Each bone's kind, by name: 1 the trunk beside a shoulder or hip, 2 an
 * upper arm or thigh, 0 any other.
 * @param {readonly string[]} names the body's bones
 * @returns {Uint8Array}
 */
export const boneKinds = (names) => Uint8Array.from(names, (n) => (TRUNK_BONE.test(n) ? 1 : LIMB_BONE.test(n) ? 2 : 0));

/**
 * The most of a blend that's linear: all of it left a sharp ledge under a
 * raised arm, where the straight skin met the rounded; half meets in
 * between the two.
 */
const STRAIGHTEST = 0.5;

/** How many rounds each vertex's share is averaged with its neighbours' (vertexShares), so it changes gradually over the skin. */
const SHARE_ROUNDS = 6;

/**
 * How much of a point's blend is dual-quaternion (the rest is linear):
 * least where its weights are shared evenly between the trunk and a limb,
 * all where they aren't shared between them at all (and smoothly
 * between, so neighbouring skin doesn't part).
 * @param {Uint8Array} kinds boneKinds's
 * @param {ArrayLike<number>} bones
 * @param {ArrayLike<number>} weights adding up to 1
 */
export function straightShare(kinds, bones, weights) {
  let trunk = 0, limb = 0;
  for (let k = 0; k < bones.length; k++) {
    if (kinds[bones[k]] === 1) trunk += weights[k];
    else if (kinds[bones[k]] === 2) limb += weights[k];
  }
  return 1 - STRAIGHTEST * Math.min(1, 4 * trunk * limb);
}

/**
 * Every vertex's dual-quaternion share (straightShare), averaged with its
 * neighbours' a few times where the body's triangles are given, so the
 * skin goes from straight to rounded gradually rather than at a ledge.
 * @param {{ vertices: number, joints: ArrayLike<number>, weights: ArrayLike<number>, faces?: ArrayLike<number> }} body weights as bytes (of 255)
 * @param {Uint8Array} kinds
 * @returns {Float32Array}
 */
export function vertexShares(body, kinds) {
  let out = new Float32Array(body.vertices);
  for (let v = 0; v < body.vertices; v++) {
    const bones = [0, 1, 2, 3].map((k) => body.joints[v * 4 + k]);
    const weights = [0, 1, 2, 3].map((k) => body.weights[v * 4 + k] / 255);
    out[v] = straightShare(kinds, bones, weights);
  }
  const faces = body.faces;
  if (!faces) return out;
  for (let round = 0; round < SHARE_ROUNDS; round++) {
    const sums = new Float64Array(body.vertices), counts = new Uint16Array(body.vertices);
    for (let f = 0; f < faces.length; f += 3) {
      for (let k = 0; k < 3; k++) {
        const v = faces[f + k];
        sums[v] += out[faces[f + ((k + 1) % 3)]] + out[faces[f + ((k + 2) % 3)]];
        counts[v] += 2;
      }
    }
    const next = new Float32Array(body.vertices);
    for (let v = 0; v < body.vertices; v++) next[v] = counts[v] ? 0.5 * out[v] + 0.5 * sums[v] / counts[v] : out[v];
    out = next;
  }
  return out;
}

/**
 * A point moved by its bones: the dual-quaternion blend, as much as
 * `share` says, and the linear blend for the rest.
 * @param {DualQuat[]} motions each bone's
 * @param {ArrayLike<number>} weights
 * @param {number} share straightShare's
 * @param {[number, number, number]} p
 * @returns {[number, number, number]}
 */
export function skinPoint(motions, weights, share, p) {
  const dq = dqTransform(blendDualQuats(motions, weights), p);
  if (share >= 1) return dq;
  const straight = [0, 0, 0];
  let total = 0;
  motions.forEach((m, i) => {
    const w = weights[i];
    if (!w) return;
    const q = dqTransform(m, p);
    for (let k = 0; k < 3; k++) straight[k] += w * q[k];
    total += w;
  });
  return /** @type {[number, number, number]} */ (dq.map((d, k) => share * d + (1 - share) * straight[k] / (total || 1)));
}

/** GLSL: the same, before the vertex shader's main(). */
const FUNCTIONS = /* glsl */`
attribute float dqShare;
vec4 dqTurnOf( mat4 m ) {
  float trace = m[0][0] + m[1][1] + m[2][2];
  if ( trace > 0.0 ) {
    float s = sqrt( trace + 1.0 ) * 2.0;
    return vec4( ( m[1][2] - m[2][1] ) / s, ( m[2][0] - m[0][2] ) / s, ( m[0][1] - m[1][0] ) / s, 0.25 * s );
  }
  if ( m[0][0] > m[1][1] && m[0][0] > m[2][2] ) {
    float s = sqrt( 1.0 + m[0][0] - m[1][1] - m[2][2] ) * 2.0;
    return vec4( 0.25 * s, ( m[1][0] + m[0][1] ) / s, ( m[2][0] + m[0][2] ) / s, ( m[1][2] - m[2][1] ) / s );
  }
  if ( m[1][1] > m[2][2] ) {
    float s = sqrt( 1.0 + m[1][1] - m[0][0] - m[2][2] ) * 2.0;
    return vec4( ( m[1][0] + m[0][1] ) / s, 0.25 * s, ( m[2][1] + m[1][2] ) / s, ( m[2][0] - m[0][2] ) / s );
  }
  float s = sqrt( 1.0 + m[2][2] - m[0][0] - m[1][1] ) * 2.0;
  return vec4( ( m[2][0] + m[0][2] ) / s, ( m[2][1] + m[1][2] ) / s, 0.25 * s, ( m[0][1] - m[1][0] ) / s );
}
vec4 dqMoveOf( mat4 m, vec4 r ) {
  vec3 t = m[3].xyz;
  return 0.5 * vec4( t * r.w + cross( t, r.xyz ), -dot( t, r.xyz ) );
}
void dqAdd( inout vec4 real, inout vec4 dual, mat4 m, float w, vec4 first ) {
  vec4 r = dqTurnOf( m );
  float s = dot( r, first ) < 0.0 ? -w : w;
  real += s * r;
  dual += s * dqMoveOf( m, r );
}
vec3 dqTurn( vec4 r, vec3 p ) {
  return p + 2.0 * cross( r.xyz, cross( r.xyz, p ) + r.w * p );
}
vec3 dqMove( vec4 r, vec4 d ) {
  return 2.0 * ( r.w * d.xyz - d.w * r.xyz + cross( r.xyz, d.xyz ) );
}
`;

/** GLSL, in place of skinnormal_vertex (which runs first): the blend, and the normal turned by it. */
const NORMAL = /* glsl */`
#ifdef USE_SKINNING
  vec4 dqFirst = dqTurnOf( boneMatX );
  vec4 dqReal = vec4( 0.0 );
  vec4 dqDual = vec4( 0.0 );
  dqAdd( dqReal, dqDual, boneMatX, skinWeight.x, dqFirst );
  dqAdd( dqReal, dqDual, boneMatY, skinWeight.y, dqFirst );
  dqAdd( dqReal, dqDual, boneMatZ, skinWeight.z, dqFirst );
  dqAdd( dqReal, dqDual, boneMatW, skinWeight.w, dqFirst );
  float dqLength = length( dqReal );
  dqReal /= dqLength;
  dqDual /= dqLength;
  objectNormal = dqTurn( dqReal, objectNormal );
#endif
`;

/** GLSL, in place of skinning_vertex: the point turned and moved by the blend, partly linear (skinPoint). */
const POSITION = /* glsl */`
#ifdef USE_SKINNING
  vec4 dqAt = vec4( transformed, 1.0 );
  vec3 dqStraight = ( boneMatX * dqAt * skinWeight.x + boneMatY * dqAt * skinWeight.y
    + boneMatZ * dqAt * skinWeight.z + boneMatW * dqAt * skinWeight.w ).xyz;
  transformed = mix( dqStraight, dqTurn( dqReal, transformed ) + dqMove( dqReal, dqDual ), dqShare );
#endif
`;

/**
 * Puts dual-quaternion skinning into a three.js material's vertex shader
 * (for its onBeforeCompile); the geometry needs a `dqShare` attribute
 * (vertexShares).
 * @param {string} vertexShader
 * @returns {string}
 */
export function withDualQuatSkinning(vertexShader) {
  for (const chunk of ["#include <skinning_pars_vertex>", "#include <skinnormal_vertex>", "#include <skinning_vertex>"]) {
    if (!vertexShader.includes(chunk)) throw new Error(`The shader has no ${chunk}.`);
  }
  return vertexShader
    .replace("#include <skinning_pars_vertex>", `#include <skinning_pars_vertex>\n${FUNCTIONS}`)
    .replace("#include <skinnormal_vertex>", NORMAL)
    .replace("#include <skinning_vertex>", POSITION);
}
