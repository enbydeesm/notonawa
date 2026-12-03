// The post-quantum public-key encryption contacts use (X-Wing,
// MLKEM768-X25519, through hpke-js: @hpke/core and @hpke/hybridkem-x-wing),
// from the vendored bundle the pages load (public/js/vendor/hpke.js, which
// `vendor.mjs --check` keeps in step with node_modules).
//
// Three checks: the KEM against the draft's published vector
// (draft-ietf-hpke-pq-05: a seed gives its public key, and its encapsulated
// secret decapsulates to its shared secret; the vector's AEAD is
// ChaCha20Poly1305, not ours), a message the earlier library sealed with our
// exact suite (hpke-v1-fixture.js: keys and messages from before the switch
// still open), and our suite's own round trips and refusals.
import { describe, it, expect } from "vitest";
import { CipherSuite, XWing, HkdfSha256, Aes256Gcm } from "../../public/js/vendor/hpke.js";
import { vector } from "./hpke-xwing-vector.js";
import { fixture } from "./hpke-v1-fixture.js";

/** @param {string} hex */
const bytes = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (b) => parseInt(b, 16));
/** @param {ArrayBuffer | Uint8Array} b */
const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
const text = (/** @type {string} */ s) => new TextEncoder().encode(s);

const suite = new CipherSuite({ kem: new XWing(), kdf: new HkdfSha256(), aead: new Aes256Gcm() });
const info = text("notonawa msg v1");

describe("X-Wing against the published vector", () => {
  it("is the KEM the vector names", () => {
    expect([vector.mode, vector.kem_id, vector.kdf_id]).toEqual([0, 0x647a, 0x0001]);
    expect(suite.kem.id).toBe(0x647a);
  });

  it("gets the vector's 1,216-byte public key from its 32-byte private key (the seed)", async () => {
    const pair = await suite.kem.generateKeyPairDerand(bytes(vector.skRm));
    expect(hex(await suite.kem.serializePrivateKey(pair.privateKey))).toBe(vector.skRm);
    expect(hex(await suite.kem.serializePublicKey(pair.publicKey))).toBe(vector.pkRm);
    expect([bytes(vector.skRm).length, bytes(vector.pkRm).length, bytes(vector.enc).length]).toEqual([32, 1216, 1120]);
  });

  it("decapsulates the vector's encapsulated secret to its shared secret", async () => {
    const recipientKey = await suite.kem.deserializePrivateKey(bytes(vector.skRm));
    expect(hex(await suite.kem.decap({ enc: bytes(vector.enc), recipientKey }))).toBe(vector.shared_secret);
  });
});

describe("a message the earlier library sealed (hpke 1.1.8, @panva/hpke-noble 1.1.8)", () => {
  it("opens with its seed, which still gives the same public key", async () => {
    const seed = bytes(fixture.seed);
    const pair = await suite.kem.generateKeyPairDerand(seed);
    expect(hex(await suite.kem.serializePublicKey(pair.publicKey))).toBe(fixture.publicKey);
    const sealed = bytes(fixture.sealed);
    const opened = await suite.open(
      { recipientKey: await suite.kem.deserializePrivateKey(seed), enc: sealed.subarray(0, 1120), info },
      sealed.subarray(1120), text(fixture.aad),
    );
    expect(new TextDecoder().decode(opened)).toBe(fixture.plaintext);
  });
});

describe("our suite", () => {
  const aad = text("notonawa|test|v1");

  it("T47: is MLKEM768-X25519, HKDF-SHA256, AES-256-GCM", () => {
    expect([suite.kem.id, suite.kdf.id, suite.aead.id]).toEqual([0x647a, 0x0001, 0x0002]);
    expect([suite.kem.privateKeySize, suite.kem.publicKeySize, suite.kem.encSize]).toEqual([32, 1216, 1120]);
  });

  it("seals to a public key and opens with its private key", async () => {
    const pair = await suite.kem.generateKeyPair();
    const { enc, ct } = await suite.seal({ recipientPublicKey: pair.publicKey, info }, text("hello"), aad);
    expect(new TextDecoder().decode(await suite.open({ recipientKey: pair.privateKey, enc, info }, ct, aad))).toBe("hello");
  });

  it("gets the same key pair back from its 32-byte seed, as the sealed identity seed does", async () => {
    const pair = await suite.kem.generateKeyPair();
    const seed = new Uint8Array(await suite.kem.serializePrivateKey(pair.privateKey));
    const again = await suite.kem.generateKeyPairDerand(seed);
    expect(hex(await suite.kem.serializePublicKey(again.publicKey))).toBe(hex(await suite.kem.serializePublicKey(pair.publicKey)));
    const { enc, ct } = await suite.seal({ recipientPublicKey: pair.publicKey, info }, text("hi"));
    const recipientKey = await suite.kem.deserializePrivateKey(seed);
    expect(new TextDecoder().decode(await suite.open({ recipientKey, enc, info }, ct))).toBe("hi");
  });

  it("refuses the wrong key, changed bytes, other additional data or info", async () => {
    const pair = await suite.kem.generateKeyPair();
    const other = await suite.kem.generateKeyPair();
    const { enc, ct } = await suite.seal({ recipientPublicKey: pair.publicKey, info }, text("hello"), aad);
    const flip = (/** @type {ArrayBuffer} */ b, /** @type {number} */ i) => {
      const c = new Uint8Array(b).slice();
      c[i] ^= 1;
      return c;
    };
    const open = (/** @type {CryptoKey} */ key, /** @type {Uint8Array | ArrayBuffer} */ e, /** @type {Uint8Array | ArrayBuffer} */ c,
      /** @type {Uint8Array} */ a, /** @type {Uint8Array} */ i) => suite.open({ recipientKey: key, enc: e, info: i }, c, a);
    await expect(open(other.privateKey, enc, ct, aad, info)).rejects.toThrow();
    await expect(open(pair.privateKey, enc, flip(ct, 0), aad, info)).rejects.toThrow();
    // Both halves of the hybrid: ML-KEM's ciphertext first, X25519's last 32 bytes.
    await expect(open(pair.privateKey, flip(enc, 0), ct, aad, info)).rejects.toThrow();
    await expect(open(pair.privateKey, flip(enc, 1119), ct, aad, info)).rejects.toThrow();
    await expect(open(pair.privateKey, enc, ct, text("other"), info)).rejects.toThrow();
    await expect(open(pair.privateKey, enc, ct, aad, text("other"))).rejects.toThrow();
  });
});
