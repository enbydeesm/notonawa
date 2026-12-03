// PRF output on the page (public/js/webauthn.js, public/js/key-flows.js):
// asked for only with user verification, and zeroed wherever the page holds
// a copy it won't hand to the crypto Worker.
import { describe, it, expect, vi, beforeAll } from "vitest";
import { newRecoveryCode } from "../../public/js/recovery.js";

/** What the stubbed browser was asked for. @type {any[]} */
const asked = [];
/** The browser's own copy of the last PRF output given. @type {Uint8Array[]} */
const browserCopies = [];

/** A passkey answer with PRF output, as the browser gives one. */
function credential() {
  const first = crypto.getRandomValues(new Uint8Array(32));
  browserCopies.push(first);
  return {
    id: "cred-1",
    toJSON: () => ({ id: "cred-1", response: {}, clientExtensionResults: {} }),
    getClientExtensionResults: () => ({ prf: { results: { first } } }),
  };
}

/** Sign-in answers for key-flows.js, each with PRF output of its own. @type {ArrayBuffer[]} */
const signIns = [];
/** @type {any} */
let keys = {};

vi.mock("../../public/js/auth-flows.js", () => ({
  signInWithPasskey: async () => ({ prfOutput: signIns.shift() ?? null }),
  askRecoveryCode: async () => newRecoveryCode(),
  recoverySecret: async () => "",
  showRecoveryCode: async () => {},
  withReauth: async (/** @type {() => unknown} */ run) => run(),
}));
vi.mock("../../public/js/api.js", () => ({ api: async () => keys }));
vi.mock("../../public/js/vault.js", () => ({ onWipe: () => {}, unlock: async () => null }));

// Imported by a path in a variable: they're page code, which the type check
// of the tests (no DOM types) shouldn't follow.
/** @type {any} */
let webauthn;
/** @type {any} */
let flows;
const page = (/** @type {string} */ name) => `../../public/js/${name}.js`;

beforeAll(async () => {
  /** @type {any} */ (globalThis).PublicKeyCredential = {};
  Object.defineProperty(/** @type {any} */ (globalThis).navigator, "credentials", {
    configurable: true,
    value: { get: async (/** @type {any} */ o) => (asked.push(o), credential()) },
  });
  webauthn = await import(page("webauthn"));
  flows = await import(page("key-flows"));
});

const zero = (/** @type {ArrayBuffer | Uint8Array} */ b) => new Uint8Array(b).every((x) => x === 0);
const filled = () => crypto.getRandomValues(new Uint8Array(32)).buffer;

describe("prfOutputFor", () => {
  it("T29: asks for PRF output only with user verification", async () => {
    await webauthn.prfOutputFor("AAAA");
    const { publicKey } = asked.at(-1);
    expect(publicKey.userVerification).toBe("required");
    expect(publicKey.extensions.prf.eval.first).toBeDefined();
  });

  it("T30: moves the output into a buffer of its own, zeroing the browser's copy", async () => {
    const out = await webauthn.prfOutputFor("AAAA");
    expect(out && zero(out)).toBe(false);
    expect(zero(/** @type {Uint8Array} */ (browserCopies.at(-1)))).toBe(true);
  });
});

describe("usePasskey", () => {
  it("T30: zeroes the browser's copy of the output too", async () => {
    const { prfOutput } = await webauthn.usePasskey({ challenge: "AAAA", userVerification: "required" });
    expect(prfOutput && zero(prfOutput)).toBe(false);
    expect(asked.at(-1).publicKey.userVerification).toBe("required");
    expect(zero(/** @type {Uint8Array} */ (browserCopies.at(-1)))).toBe(true);
  });
});

describe("wipePrf", () => {
  it("T30: zeroes what it's given, and leaves an emptied buffer alone", () => {
    const prf = filled();
    webauthn.wipePrf(prf);
    expect(zero(prf)).toBe(true);
    expect(() => webauthn.wipePrf(null)).not.toThrow();
  });
});

describe("PRF output held after sign-in (key-flows.js)", () => {
  // A passkey that can give PRF output but has no wrap yet: the unlock view
  // needs the output later, so it's held.
  const held = { user_id: "u1", has_key: true, passkey: null, recovery: { current: true } };

  it("T30: zeroes held output when a new sign-in replaces it, and on forgetting", async () => {
    keys = held;
    const first = filled();
    const second = filled();
    signIns.push(first, second);
    expect(await flows.signInAndUnlock()).toEqual({ state: "code", reason: "no-wrap" });
    expect(zero(first)).toBe(false);
    await flows.signInAndUnlock();
    expect(zero(first)).toBe(true);
    expect(zero(second)).toBe(false);
    flows.forgetPending();
    expect(zero(second)).toBe(true);
  });

  it("T30: zeroes a passkey's output that can't prove it, before asking for the code", async () => {
    keys = { ...held, recovery: { id: "w1", current: true } };
    const prf = filled();
    signIns.push(prf);
    const { proof } = await flows.proveIt();
    expect(proof.secret).toHaveProperty("code");
    expect(zero(prf)).toBe(true);
  });
});
