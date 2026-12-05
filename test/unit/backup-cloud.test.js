import { describe, it, expect } from "vitest";
import { newBackupKeys, importPublicKey, sealBackup, openBackup, isOldBackup } from "../../src/backup/crypto.js";
import { backupKey, expiredBackupKeys } from "../../src/backup/names.js";
import { backupToSql, openOldBackup, OLD_RSA } from "../../scripts/backup-lib.mjs";

/** An RSA key pair as the older NNB1 backups used (2048 bits: quick to make). */
function rsaPair() {
  return /** @type {Promise<CryptoKeyPair>} */ (crypto.subtle.generateKey(
    { ...OLD_RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["encrypt", "decrypt"],
  ));
}

/** An NNB1 backup, as the Worker sealed them before X-Wing (RSA-OAEP). */
async function oldBackup(/** @type {Uint8Array<ArrayBuffer>} */ plain, /** @type {CryptoKey} */ publicKey) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const locked = new Uint8Array(await crypto.subtle.encrypt(OLD_RSA, publicKey, raw));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const header = new Uint8Array([...new TextEncoder().encode("NNB1"), locked.length >> 8, locked.length & 255, ...locked, ...iv]);
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  return new Uint8Array([...header, ...new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: header }, key, plain))]);
}

describe("sealed backups", () => {
  it("T31: open only with the private key", async () => {
    const keys = await newBackupKeys();
    const other = await newBackupKeys();
    const plain = new TextEncoder().encode("the whole journal");
    const sealed = await sealBackup(plain, await importPublicKey(keys.publicKey));
    expect(isOldBackup(sealed)).toBe(false);
    expect(new TextDecoder().decode(await openBackup(sealed, keys.seed))).toBe("the whole journal");
    await expect(openBackup(sealed, other.seed)).rejects.toThrow("wrong key");
    const tampered = sealed.slice();
    tampered[tampered.length - 1] ^= 1;
    await expect(openBackup(tampered, keys.seed)).rejects.toThrow("damaged");
  });

  it("T31: seals with X-Wing, bound to the key id", async () => {
    const keys = await newBackupKeys();
    const key = await importPublicKey(keys.publicKey);
    const sealed = await sealBackup(new TextEncoder().encode("x"), key);
    expect(new TextDecoder().decode(sealed.subarray(0, 4))).toBe("NNB2");
    expect(sealed.subarray(4, 36)).toEqual(new Uint8Array(await crypto.subtle.digest("SHA-256", key.publicKey)));
    const otherId = sealed.slice();
    otherId[4] ^= 1;
    await expect(openBackup(otherId, keys.seed)).rejects.toThrow("wrong key");
  });

  it("T31: won't take an old RSA key, or anything but an X-Wing public key", async () => {
    const { kty, n, e } = /** @type {JsonWebKey} */ (await crypto.subtle.exportKey("jwk", (await rsaPair()).publicKey));
    await expect(importPublicKey(JSON.stringify({ kty, n, e }))).rejects.toThrow("old RSA key");
    await expect(importPublicKey("abc")).rejects.toThrow("X-Wing public key");
    await expect(importPublicKey("not base64!")).rejects.toThrow("X-Wing public key");
  });

  it("T31: still opens the older NNB1 backups, only with their RSA key", async () => {
    const pair = await rsaPair();
    const other = await rsaPair();
    const sealed = await oldBackup(/** @type {Uint8Array<ArrayBuffer>} */ (new TextEncoder().encode("an old journal")), pair.publicKey);
    expect(isOldBackup(sealed)).toBe(true);
    expect(new TextDecoder().decode(await openOldBackup(sealed, pair.privateKey))).toBe("an old journal");
    await expect(openOldBackup(sealed, other.privateKey)).rejects.toThrow("wrong key");
    await expect(openBackup(sealed, new Uint8Array(32))).rejects.toThrow("isn't a nōtonawa daily backup");
  });
});

describe("backup names", () => {
  it("T31: names each by when it was taken, and finds those over 30 days old", () => {
    const now = Date.UTC(2026, 9, 17, 3, 17, 0);
    expect(backupKey(now)).toBe("notonawa-daily-20261017T031700Z.json.gz.enc");
    const keys = [
      backupKey(now - 31 * 86400000), backupKey(now - 29 * 86400000), backupKey(now), "something-else.txt",
    ];
    expect(expiredBackupKeys(keys, now)).toEqual([keys[0]]);
  });
});

describe("backupToSql", () => {
  it("makes the tables, their rows, then indexes and triggers", () => {
    const sql = backupToSql({
      format: "notonawa-backup",
      schema: [
        { type: "table", name: "people", sql: "CREATE TABLE people (id TEXT, name TEXT, n INTEGER)" },
        { type: "index", name: "idx", sql: "CREATE INDEX idx ON people(name)" },
        { type: "table", name: "empty", sql: "CREATE TABLE empty (x)" },
      ],
      tables: { people: [{ id: "p1", name: "O'Neil", n: 3 }, { id: "p2", name: null, n: 1.5 }], empty: [] },
    });
    expect(sql.split("\n")).toEqual([
      "PRAGMA defer_foreign_keys = true;",
      "CREATE TABLE people (id TEXT, name TEXT, n INTEGER);",
      `INSERT INTO "people" ("id", "name", "n") VALUES ('p1', 'O''Neil', 3);`,
      `INSERT INTO "people" ("id", "name", "n") VALUES ('p2', NULL, 1.5);`,
      "CREATE TABLE empty (x);",
      "CREATE INDEX idx ON people(name);",
      "",
    ]);
  });

  it("refuses anything else", () => {
    expect(() => backupToSql({ format: "other", schema: [], tables: {} })).toThrow();
  });
});
