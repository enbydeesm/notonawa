// The crypto Worker's message handling (public/js/crypto-worker.js), run in
// Node with `self` stubbed: which operations a message can reach, and that
// what comes back never holds a key.
import { describe, it, expect, beforeAll } from "vitest";
import { ESCROW_KEYS } from "../../public/js/crypto/escrow-key.js";
import { escrowKeyIdOf } from "../../public/js/crypto/escrow.js";
import { unwrapDataKey, recoveryKeyMaterial, fromBase64url, toBase64url } from "../../public/js/crypto/keys.js";
import { openSeed } from "../../public/js/crypto/identity.js";
import { newRecoveryCode, readRecoveryCode } from "../../public/js/recovery.js";
import { newEscrowKey } from "../../scripts/escrow-lib.mjs";

const USER = "user-1";
/** @type {any[]} */
const replies = [];
/** @type {Array<(event: { data: unknown }) => Promise<void>>} */
const listeners = [];

beforeAll(async () => {
  /** @type {any} */ (globalThis).self = {
    location: { hostname: "localhost" },
    addEventListener: (/** @type {string} */ _type, /** @type {any} */ listener) => listeners.push(listener),
    postMessage: (/** @type {any} */ reply) => replies.push(reply),
  };
  // A path in a variable: Worker code, which the tests' type check shouldn't follow.
  const workerModule = "../../public/js/crypto-worker.js";
  await import(workerModule);
});

let next = 0;
/** Sends the Worker a message and gives back its reply. */
async function call(/** @type {unknown} */ op, /** @type {unknown} */ args) {
  const id = ++next;
  await listeners[0]({ data: { id, op, args } });
  return replies.find((r) => r.id === id);
}

/** Every value inside a result, however deep. */
function* values(/** @type {unknown} */ v) {
  yield v;
  if (v && typeof v === "object" && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer)) {
    for (const inner of Object.values(v)) yield* values(inner);
  }
}

/** A result as text, its bytes as base64url, to search for a key in. */
const asText = (/** @type {unknown} */ results) =>
  JSON.stringify(results, (_k, v) => (v instanceof Uint8Array ? toBase64url(v) : v));

const newCode = () => readRecoveryCode(newRecoveryCode()) ?? "";

describe("the crypto Worker", () => {
  it("T44: runs only its own operations, not names every object has", async () => {
    for (const op of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf", undefined]) {
      const reply = await call(op, {});
      expect(reply.error, String(op)).toMatch(/^Unknown operation/);
      expect(reply.result).toBeUndefined();
    }
  });

  it("T29, T50: never gives back a key, and seals the escrow only to its own site's key", async () => {
    const code = newCode();
    const results = [];
    const setup = await call("setup", { userId: USER, code, escrow: true });
    results.push(setup.result);
    const proof = { wrap: setup.result.recovery, secret: { code } };

    // A message can't choose the escrow key: one passed in is ignored.
    const attacker = await newEscrowKey();
    const tricks = { key: attacker, escrowKey: attacker, publicKey: attacker };
    const escrow = await call("escrow", { userId: USER, proof, ...tricks });
    results.push(escrow.result);
    const siteKeyId = ESCROW_KEYS.localhost?.id;
    expect(escrowKeyIdOf(setup.result.escrow)).toBe(siteKeyId);
    expect(escrowKeyIdOf(escrow.result)).toBe(siteKeyId);

    const identity = await call("makeIdentity", {});
    results.push(identity.result);
    /** @type {[string, unknown][]} */
    const others = [
      ["status", {}],
      ["addWrap", { userId: USER, proof, add: { kind: "recovery", secret: { code: newCode() } } }],
      ["seal", { kind: "tie", records: [{ id: "t1", title: "Floor", notes: "Went well" }] }],
      ["recordIds", { self: true, settings: true }],
      ["linkStart", {}],
    ];
    for (const [op, args] of others) {
      const reply = await call(op, args);
      expect(reply.error, op).toBeUndefined();
      results.push(reply.result);
    }

    // The keys as the Worker holds them, taken out here only to compare.
    const secret = recoveryKeyMaterial(code);
    const dataKey = await unwrapDataKey(setup.result.recovery, { userId: USER, secret }, { extractable: true });
    const raw = new Uint8Array(/** @type {ArrayBuffer} */ (await crypto.subtle.exportKey("raw", dataKey)));
    const publicKey = fromBase64url(identity.result.publicKey);
    const where = { userId: USER, publicKey };
    const seed = await openSeed(dataKey, where, identity.result.sealedSeed);
    for (const v of values(results)) expect(v instanceof CryptoKey).toBe(false);
    expect(asText(results)).not.toContain(toBase64url(raw));
    expect(asText(results)).not.toContain(toBase64url(seed));
  });
});
