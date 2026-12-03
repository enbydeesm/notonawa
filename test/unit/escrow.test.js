// Operator recovery: the escrow (public/js/crypto/escrow.js), the crypto
// Worker's escrow operations, the scripts' part (scripts/escrow-lib.mjs)
// and the server's parsing (src/keys/parse.js).
import { describe, it, expect } from "vitest";
import {
  sealEscrow, openEscrow, escrowKeyFor, escrowKeyIdOf, escrowKeyId, SEALED_CHARS,
} from "../../public/js/crypto/escrow.js";
import { ESCROW_KEYS } from "../../public/js/crypto/escrow-key.js";
import { CantOpen } from "../../public/js/crypto/fields.js";
import { WrongSecret, unwrapDataKey, recoveryKeyMaterial, fromBase64url } from "../../public/js/crypto/keys.js";
import { VaultCore } from "../../public/js/crypto/vault-core.js";
import { newRecoveryCode, readRecoveryCode, loginSecret } from "../../public/js/recovery.js";
import {
  newEscrowKey, escrowKeysModule, recoverFromEscrow, openSeedFile, LOCALHOST_PASSPHRASE,
} from "../../scripts/escrow-lib.mjs";
import { sha256Hex } from "../../src/auth/session.js";
import { parseEscrow } from "../../src/keys/parse.js";

const USER = "user-1";

/** A file in the project, as the other unit tests read one (no Node types here). */
async function readFile(/** @type {string} */ path) {
  const fsModule = "node:fs";
  const { readFileSync } = /** @type {{ readFileSync: (path: string) => Uint8Array }} */ (await import(fsModule));
  return readFileSync(path);
}
const newCode = () => readRecoveryCode(newRecoveryCode()) ?? "";

async function testKey() {
  const made = await newEscrowKey();
  return { seed: made.seed, key: { id: made.id, publicKey: fromBase64url(made.publicKey) } };
}

describe("escrow", () => {
  it("T47, T51: seals a data key that only the escrow seed opens, for the same user", async () => {
    const { seed, key } = await testKey();
    const raw = crypto.getRandomValues(new Uint8Array(32));
    const sealed = await sealEscrow(raw, USER, key);
    expect(escrowKeyIdOf(sealed)).toBe(key.id);
    expect(sealed.split(".")[2]).toHaveLength(SEALED_CHARS);
    expect(await openEscrow(sealed, USER, seed)).toEqual(raw);
    await expect(openEscrow(sealed, "user-2", seed)).rejects.toThrow(CantOpen);
    const other = await testKey();
    await expect(openEscrow(sealed, USER, other.seed)).rejects.toThrow(CantOpen);
  });

  it("T51: does not open when the server changes the key id in it", async () => {
    const { seed, key } = await testKey();
    const sealed = await sealEscrow(crypto.getRandomValues(new Uint8Array(32)), USER, key);
    const [, , body] = sealed.split(".");
    await expect(openEscrow(`x1.${"A".repeat(43)}.${body}`, USER, seed)).rejects.toThrow(CantOpen);
  });

  it("refuses a key whose id is not its own", async () => {
    const { key } = await testKey();
    await expect(sealEscrow(new Uint8Array(32), USER, { ...key, id: "B".repeat(43) })).rejects.toThrow();
  });

  it("T50: finds a site's key by hostname, and none for a site without one", () => {
    expect(escrowKeyFor("example.com")).toBeNull();
    expect(escrowKeyFor("toString")).toBeNull();
    expect(escrowKeyFor("localhost")?.id).toBe(ESCROW_KEYS.localhost?.id);
  });

  it("T50: keeps the generated key file as the script writes it, each key with its own id", async () => {
    const file = new TextDecoder().decode(await readFile("public/js/crypto/escrow-key.js"));
    expect(file).toBe(escrowKeysModule(ESCROW_KEYS));
    for (const entry of Object.values(ESCROW_KEYS)) {
      if (entry) expect(await escrowKeyId(fromBase64url(entry.publicKey))).toBe(entry.id);
    }
  });

  it("T47: keeps the localhost seed file in step with the localhost public key", async () => {
    const seed = await openSeedFile(await readFile("scripts/escrow/localhost.enc"), LOCALHOST_PASSPHRASE);
    const key = escrowKeyFor("localhost");
    if (!key) throw new Error("No localhost key.");
    const sealed = await sealEscrow(new Uint8Array(32).fill(7), USER, key);
    expect(await openEscrow(sealed, USER, seed)).toEqual(new Uint8Array(32).fill(7));
  });

  it("parses an escrow's shape on the server, and refuses anything else", async () => {
    const { key } = await testKey();
    const sealed = await sealEscrow(new Uint8Array(32), USER, key);
    expect(parseEscrow(sealed)).toEqual({ keyId: key.id, sealed });
    for (const bad of [null, "", "x1.short.body", sealed.replace("x1.", "x2."), `${sealed}A`, 42]) {
      expect(() => parseEscrow(bad)).toThrow();
    }
  });
});

describe("VaultCore's escrow", () => {
  it("T40: seals the new key at setup only when asked, and only where the site has an escrow key", async () => {
    const { seed, key } = await testKey();
    const code = newCode();
    const vault = new VaultCore(undefined, undefined, undefined, undefined, undefined, key);
    const wraps = await vault.setup({ userId: USER, code, escrow: true });
    if (!wraps.escrow) throw new Error("No escrow.");
    const raw = await openEscrow(wraps.escrow, USER, seed);
    const opened = await unwrapDataKey(wraps.recovery, { userId: USER, secret: recoveryKeyMaterial(code) }, { extractable: true });
    expect(new Uint8Array(/** @type {ArrayBuffer} */ (await crypto.subtle.exportKey("raw", opened)))).toEqual(raw);

    expect((await vault.setup({ userId: USER, code: newCode() })).escrow).toBeNull();
    expect((await new VaultCore().setup({ userId: USER, code: newCode(), escrow: true })).escrow).toBeNull();
  });

  it("T40, T50: seals the key later only with proof", async () => {
    const { seed, key } = await testKey();
    const code = newCode();
    const vault = new VaultCore(undefined, undefined, undefined, undefined, undefined, key);
    const wraps = await vault.setup({ userId: USER, code });
    await expect(vault.escrow({ userId: USER, proof: { wrap: wraps.recovery, secret: { code: newCode() } } }))
      .rejects.toThrow(WrongSecret);
    const sealed = await vault.escrow({ userId: USER, proof: { wrap: wraps.recovery, secret: { code } } });
    expect(await openEscrow(sealed, USER, seed)).toHaveLength(32);
    await expect(new VaultCore().escrow({ userId: USER, proof: { wrap: wraps.recovery, secret: { code } } })).rejects.toThrow();
  });
});

describe("recoverFromEscrow", () => {
  it("T40, T51: makes a new code whose wrap opens the same data key, and whose hash signs in", async () => {
    const { seed, key } = await testKey();
    const vault = new VaultCore(undefined, undefined, undefined, undefined, undefined, key);
    const wraps = await vault.setup({ userId: USER, code: newCode(), escrow: true });
    const { code, hash, wrap } = await recoverFromEscrow(wraps.escrow ?? "", USER, seed);
    const canonical = readRecoveryCode(code) ?? "";
    expect(hash).toBe(await sha256Hex(await loginSecret(canonical)));
    const again = new VaultCore();
    await again.unlock({ userId: USER, wrap, secret: { code: canonical } });
    expect(again.unlocked).toBe(true);
    await expect(recoverFromEscrow(wraps.escrow ?? "", "user-2", seed)).rejects.toThrow(CantOpen);
  });
});

describe("scripts/escrow-keys.mjs", () => {
  it("T47: refuses to write a site's private key inside this repo", async () => {
    const childProcess = "node:child_process";
    const { spawnSync } = /** @type {any} */ (await import(childProcess));
    const before = new TextDecoder().decode(await readFile("public/js/crypto/escrow-key.js"));
    for (const out of ["escrow-prod.enc", "backups/escrow-prod.enc", "."]) {
      const run = spawnSync("node", ["scripts/escrow-keys.mjs", "notonawa.app", "--out", out], {
        encoding: "utf8", env: { .../** @type {any} */ (globalThis).process.env, ESCROW_PASSPHRASE: "a passphrase long enough to pass" },
      });
      expect([run.status, run.stderr.trim()], out).toEqual([1, "Keep the private key out of this repo."]);
    }
    expect(new TextDecoder().decode(await readFile("public/js/crypto/escrow-key.js"))).toBe(before);
  });
});
