// The mark log's sealed records (public/js/crypto/mark.js) and the mark
// key's module (scripts/escrow-lib.mjs with the purpose "mark").
import { describe, it, expect } from "vitest";
import {
  markKeyFor, newMarkId, markIdHex, sealMarkRecord, openMarkRecord, isSealedMark, photoType, SEALED_CHARS,
} from "../../public/js/crypto/mark.js";
import { MARK_KEYS } from "../../public/js/crypto/mark-key.js";
import { escrowKeyId } from "../../public/js/crypto/escrow.js";
import { CantOpen } from "../../public/js/crypto/fields.js";
import { fromBase64url, toBase64url } from "../../public/js/crypto/keys.js";
import { escrowKeysModule, openSeedFile, LOCALHOST_PASSPHRASE } from "../../scripts/escrow-lib.mjs";
import { VaultCore } from "../../public/js/crypto/vault-core.js";
import { newShareKey, sealShareFile } from "../../public/js/crypto/share.js";
import { SEALED_CHARS as SERVER_SEALED_CHARS, parseMark } from "../../src/marks/parse.js";
import { newRecoveryCode, readRecoveryCode } from "../../public/js/recovery.js";

/**
 * A file in the project, as the other unit tests read one (no Node types here).
 * @param {string} path
 * @returns {Promise<Uint8Array>}
 */
async function readFile(path) {
  const fsModule = "node:fs";
  /** @type {{ readFileSync: (path: string) => Uint8Array }} */
  const fs = await import(fsModule);
  return fs.readFileSync(path);
}

const RECORD = { user: "user-1", identity: null, share: "share-1", file: "file-1", at: "2026-12-03T10:00:00Z" };

async function localhost() {
  const key = markKeyFor("localhost");
  if (!key) throw new Error("No localhost mark key.");
  const seed = await openSeedFile(await readFile("scripts/mark/localhost.enc"), LOCALHOST_PASSPHRASE);
  return { key, seed };
}

describe("the mark log's records", () => {
  it("T57: seals a record that only the offline seed opens, for its own mark id", async () => {
    const { key, seed } = await localhost();
    const id = markIdHex(newMarkId());
    const sealed = await sealMarkRecord(id, RECORD, key);
    expect(isSealedMark(sealed)).toBe(true);
    expect(await openMarkRecord(sealed, id, seed)).toEqual({ v: 1, ...RECORD });
  });

  it("T55: does not open a record moved to another mark id", async () => {
    const { key, seed } = await localhost();
    const sealed = await sealMarkRecord("0011223344556677", RECORD, key);
    await expect(openMarkRecord(sealed, "0011223344556678", seed)).rejects.toBeInstanceOf(CantOpen);
  });

  it("gives every record one length, whatever it holds", async () => {
    const { key } = await localhost();
    const short = await sealMarkRecord("0011223344556677", RECORD, key);
    const long = await sealMarkRecord("0011223344556677", { ...RECORD, identity: "ab".repeat(32), user: "u".repeat(36) }, key);
    expect(short.split(".")[2]).toHaveLength(SEALED_CHARS);
    expect(long.length).toBe(short.length);
  });

  it("refuses shapes that are not a sealed record", () => {
    const keyId = "a".repeat(43);
    for (const value of [null, "", "w1.x.y", `x1.${keyId}.${"a".repeat(SEALED_CHARS)}`, `w1.${keyId}.${"a".repeat(SEALED_CHARS - 1)}`,
      `w1.${keyId}.${"+".repeat(SEALED_CHARS)}`]) {
      expect(isSealedMark(value)).toBe(false);
    }
  });

  it("gives no key where photos get no mark", () => {
    expect(markKeyFor("example.com")).toBeNull();
    expect(markKeyFor("toString")).toBeNull();
  });

  it("keeps the generated key file as the script writes it, each key with its own id", async () => {
    const file = new TextDecoder().decode(await readFile("public/js/crypto/mark-key.js"));
    expect(file).toBe(escrowKeysModule(MARK_KEYS, "mark"));
    for (const entry of Object.values(MARK_KEYS)) {
      if (entry) expect(await escrowKeyId(fromBase64url(entry.publicKey))).toBe(entry.id);
    }
  });
});

describe("the server's check of a mark", () => {
  it("T56: expects a sealed record of the length the device makes", async () => {
    expect(SERVER_SEALED_CHARS).toBe(SEALED_CHARS);
    const { key } = await localhost();
    const sealed = await sealMarkRecord("0011223344556677", RECORD, key);
    expect(parseMark({ id: "0011223344556677", sealed })).toEqual({ id: "0011223344556677", sealed });
  });
});

describe("the photo's type", () => {
  it("reads WebP from its header, and anything else as JPEG", () => {
    expect(photoType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(photoType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  });
});

describe("marking the shared photos the crypto Worker opens", () => {
  const SHARE = "share-1";
  const THUMB = new Uint8Array(20).fill(1), FULL = new Uint8Array(300).fill(2);

  /**
   * A Worker with one shared photo or video, and a mark log that answers
   * with the statuses given, then 201.
   * @param {{ statuses?: number[], kind?: "photo" | "video", noKey?: boolean }} [options]
   */
  async function setUp({ statuses = [], kind = "photo", noKey = false } = {}) {
    const { key, seed } = await localhost();
    const linkKey = newShareKey();
    const sealed = await sealShareFile({ shareId: SHARE, fileId: "f1", key: linkKey, video: kind === "video", thumb: THUMB.slice().buffer, full: FULL.slice().buffer });
    /** @type {{ id: string, sealed: string }[]} */
    const posted = [];
    /** @type {Uint8Array[]} */
    const painted = [];
    const replies = [...statuses];
    const vault = new VaultCore(undefined, undefined,
      async (_share, _file, part) => (part === "thumb" ? sealed.body.slice(0, sealed.thumbBytes) : sealed.body.slice(sealed.thumbBytes)),
      undefined, undefined, null, {
        key: noKey ? null : key,
        async post(id, record) {
          posted.push({ id, sealed: record });
          return replies.shift() ?? 201;
        },
        async paint(bytes, id) {
          painted.push(id);
          return new Uint8Array([...new Uint8Array(bytes), 9]).buffer;
        },
      });
    await vault.setup({ userId: "me", code: /** @type {string} */ (readRecoveryCode(newRecoveryCode())) });
    const args = { shareId: SHARE, key: toBase64url(linkKey), fileId: "f1", kind };
    return { vault, args, posted, painted, seed };
  }

  it("P30: logs one mark for a file, and puts it in its thumbnail and its full size", async () => {
    const { vault, args, posted, painted, seed } = await setUp();
    const thumb = new Uint8Array(await vault.openShareThumb(args));
    expect(thumb).toEqual(new Uint8Array([...THUMB, 9]));
    await vault.adoptShareFile({ ...args, mediaId: "m1" });
    expect(posted).toHaveLength(1);
    expect(painted).toHaveLength(3);
    for (const id of painted) expect(markIdHex(id)).toBe(posted[0].id);
    expect(await openMarkRecord(posted[0].sealed, posted[0].id, seed))
      .toEqual({ v: 1, user: "me", identity: null, share: SHARE, file: "f1", at: expect.stringMatching(/Z$/) });
  });

  it("P30: gives no photo out when the mark cannot be logged, and logs it on the next try", async () => {
    const { vault, args, posted } = await setUp({ statuses: [500] });
    await expect(vault.openShareThumb(args)).rejects.toThrow("Couldn't open the shared photo");
    expect(new Uint8Array(await vault.openShareThumb(args))).toEqual(new Uint8Array([...THUMB, 9]));
    expect(posted).toHaveLength(2);
  });

  it("T55: picks another mark id when the log has the first one", async () => {
    const { vault, args, posted, painted } = await setUp({ statuses: [409] });
    await vault.openShareThumb(args);
    expect(posted).toHaveLength(2);
    expect(posted[0].id).not.toBe(posted[1].id);
    expect(markIdHex(painted[0])).toBe(posted[1].id);
  });

  it("leaves a video's own frames as they are, and marks its thumbnail", async () => {
    const { vault, args, painted } = await setUp({ kind: "video" });
    await vault.adoptShareFile({ ...args, mediaId: "m1" });
    expect(painted).toHaveLength(1);
  });

  it("marks nothing where the site has no mark key", async () => {
    const { vault, args, posted, painted } = await setUp({ noKey: true });
    expect(new Uint8Array(await vault.openShareThumb(args))).toEqual(THUMB);
    expect(posted).toHaveLength(0);
    expect(painted).toHaveLength(0);
  });

  it("marks nothing once locked", async () => {
    const { vault, args, posted } = await setUp();
    await vault.openShareThumb(args);
    vault.lock();
    await expect(vault.openShareThumb(args)).rejects.toThrow("locked");
    expect(posted).toHaveLength(1);
  });
});
