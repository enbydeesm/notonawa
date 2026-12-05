import { describe, it, expect } from "vitest";
import { env, createScheduledController, SELF } from "cloudflare:test";
import worker from "../../src/index.js";
import { call, createOtherUser, sessionCookieFor, signedInUser, sql, sealed, fakeWrap, ORIGIN } from "../helpers.js";
import { newShareId } from "../../public/js/crypto/share.js";
import { toBase64url, snapshotKey, fileKey, MAX_LIVE_SHARES } from "../../src/shares/parse.js";
import { MAX_ACCOUNT_BYTES } from "../../src/media/parse.js";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Bytes standing in for a sealed snapshot (the server can't tell them from
 * real ciphertext).
 * @param {number} [bytes]
 */
const snapshotBytes = (bytes = 64) => crypto.getRandomValues(new Uint8Array(bytes));

/** Someone else, signed in. */
async function otherUser() {
  const id = await createOtherUser();
  return { id, cookie: await sessionCookieFor(id) };
}

/**
 * Makes a share as the signed-in user (or with cookie).
 * @param {Record<string, unknown>} [change]
 * @param {string} [cookie]
 */
async function share(change = {}, cookie) {
  const bytes = /** @type {Uint8Array | undefined} */ (change.bytes) ?? snapshotBytes();
  const { bytes: _bytes, ...rest } = change;
  const body = { id: newShareId(), kind: "tie", label: sealed("For Sam"), link_key: sealed("key"), expires: "1d", max_uses: 1, snapshot: toBase64url(bytes), ...rest };
  const res = await call("/api/shares", { method: "POST", body, cookie });
  return { id: /** @type {string} */ (body.id), bytes, res };
}

/**
 * @param {string} id
 * @param {string | null} [cookie] null: signed out
 */
const open = (id, cookie) => call("/api/shares/open", { method: "POST", body: { id }, cookie });

const fromBase64url = (/** @type {string} */ text) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

describe("making a share", () => {
  it("P9: stores the sealed snapshot in my folder and lists it, newest first", async () => {
    const me = await signedInUser();
    const first = await share({ max_uses: null, expires: "never" });
    const second = await share({ kind: "plan" });
    expect(first.res).toEqual({ status: 201, body: { id: first.id } });
    const object = await env.PHOTOS.get(snapshotKey(me.id, first.id));
    expect(new Uint8Array(await /** @type {R2ObjectBody} */ (object).arrayBuffer())).toEqual(first.bytes);

    const list = (await call("/api/shares")).body;
    expect(list.map((/** @type {any} */ s) => s.id).slice(0, 2)).toEqual([second.id, first.id]);
    const listed = list.find((/** @type {any} */ s) => s.id === first.id);
    expect(listed).toEqual({
      id: first.id, kind: "tie", label: sealed("For Sam"), link_key: sealed("key"), bytes: 64, expires_at: null, max_uses: null, use_count: 0, connect: 0,
      files: 0, created_at: expect.stringMatching(/Z$/),
    });
    // A day from now, as an ISO timestamp.
    const expires = list.find((/** @type {any} */ s) => s.id === second.id).expires_at;
    expect(Math.abs(Date.parse(expires) - Date.now() - DAY)).toBeLessThan(60_000);
  });

  it("refuses an id that's taken, and leaves the first alone", async () => {
    const me = await signedInUser();
    const { id, bytes } = await share();
    const again = await call("/api/shares", { method: "POST", body: {
      id, kind: "tie", label: null, link_key: sealed("key"), expires: "1d", max_uses: 1, snapshot: toBase64url(snapshotBytes()),
    } });
    expect(again.status).toBe(409);
    const object = await env.PHOTOS.get(snapshotKey(me.id, id));
    expect(new Uint8Array(await /** @type {R2ObjectBody} */ (object).arrayBuffer())).toEqual(bytes);
  });

  it("T22, T37: stops at 50 live shares, not counting expired ones", async () => {
    const user = await otherUser();
    for (let i = 0; i < MAX_LIVE_SHARES - 1; i++) {
      await sql("INSERT INTO shares (id, owner_id, kind, bytes) VALUES (?, ?, 'tie', 1)", newShareId(), user.id).run();
    }
    await sql("INSERT INTO shares (id, owner_id, kind, bytes, expires_at) VALUES (?, ?, 'tie', 1, '2000-01-01T00:00:00Z')",
      newShareId(), user.id).run();
    expect((await share({}, user.cookie)).res.status).toBe(201);
    const over = await share({}, user.cookie);
    expect(over.res).toMatchObject({ status: 400, body: { error: expect.stringContaining("at most 50") } });
    expect(await env.PHOTOS.head(snapshotKey(user.id, over.id))).toBeNull();
  });

  it("T37: counts shares and photos together in the account's 1 GB", async () => {
    const user = await otherUser();
    const tie = (await call("/api/ties", { method: "POST", cookie: user.cookie, body: { tie_type: "floor", tie_date: "2026-10-01" } })).body.id;
    await sql(`INSERT INTO media (id, owner_id, tie_id, kind, mime, position, thumb_bytes, bytes)
               VALUES (?, ?, ?, 'photo', 'image/jpeg', 0, 1, ?)`, crypto.randomUUID(), user.id, tie, MAX_ACCOUNT_BYTES - 100).run();
    expect((await share({ bytes: snapshotBytes(100) }, user.cookie)).res.status).toBe(201);
    const over = await share({ bytes: snapshotBytes(28) }, user.cookie);
    expect(over.res).toMatchObject({ status: 400, body: { error: expect.stringContaining("filled your 1 GB") } });
    // And a photo now can't fit either.
    const res = await fetchPhotoUpload(user.cookie, tie);
    expect(res.status).toBe(400);
  });

  it("T27, P9: only takes a sealed name, and nothing typed goes in the address", async () => {
    expect((await share({ label: "For Sam" })).res.status).toBe(400);
  });
});

/**
 * Uploads a small photo (for the shared quota).
 * @param {string} cookie
 * @param {string} tie
 */
function fetchPhotoUpload(cookie, tie) {
  return call(`/api/media/${crypto.randomUUID()}?tie_id=${tie}&kind=photo&mime=image/jpeg&thumb_bytes=1`, {
    method: "PUT", body: "xx", cookie,
  });
}

describe("opening a share", () => {
  it("T27, P1, P9: gives someone else the sealed snapshot and counts the use; the last use deletes it, file and all", async () => {
    const me = await signedInUser();
    const { id, bytes } = await share({ max_uses: 2 });
    const sam = await otherUser();
    const res = await open(id, sam.cookie);
    expect(res).toEqual({ status: 200, body: { kind: "tie", created_at: expect.any(String), own: false, snapshot: expect.any(String), connection_id: null, offer: null } });
    expect(fromBase64url(res.body.snapshot)).toEqual(bytes);
    expect(await sql("SELECT use_count FROM shares WHERE id = ?", id).first()).toEqual({ use_count: 1 });

    expect((await open(id, (await otherUser()).cookie)).status).toBe(200);
    expect(await sql("SELECT count(*) AS n FROM shares WHERE id = ?", id).first()).toEqual({ n: 0 });
    expect(await env.PHOTOS.head(snapshotKey(me.id, id))).toBeNull();
    expect(await open(id, sam.cookie)).toEqual({ status: 404, body: { error: "This share has ended or doesn't exist." } });
  });

  it("P1: keeps nothing about who opened it, only the count", async () => {
    const { id } = await share({ max_uses: 5 });
    const sam = await otherUser();
    // Every row anywhere that holds Sam's id, but sessions (which note each request's time).
    const rowsWithSam = async () => {
      const { results: tables } = await sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name != 'sessions'").all();
      const found = [];
      for (const { name } of tables) {
        const { results } = await sql(`SELECT * FROM "${name}"`).all();
        found.push(...results.filter((r) => JSON.stringify(r).includes(sam.id)).map((r) => [name, r]));
      }
      return found;
    };
    const before = await rowsWithSam();
    expect((await open(id, sam.cookie)).status).toBe(200);
    expect(await rowsWithSam()).toEqual(before);
    expect(await sql("SELECT use_count FROM shares WHERE id = ?", id).first()).toEqual({ use_count: 1 });
  });

  it("T27: lets only one of two people take a share with one use left", async () => {
    const { id } = await share({ max_uses: 1 });
    const [a, b] = await Promise.all([otherUser(), otherUser()]);
    const results = await Promise.all([open(id, a.cookie), open(id, b.cookie)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 404]);
  });

  it("opens my own without counting a use", async () => {
    const { id } = await share({ max_uses: 1 });
    expect((await open(id)).body).toMatchObject({ own: true });
    expect((await open(id)).body).toMatchObject({ own: true });
    expect(await sql("SELECT use_count FROM shares WHERE id = ?", id).first()).toEqual({ use_count: 0 });
  });

  it("P1: can be opened any number of times when it isn't limited", async () => {
    const { id } = await share({ max_uses: null });
    const sam = await otherUser();
    for (let i = 0; i < 3; i++) expect((await open(id, sam.cookie)).status).toBe(200);
    expect(await sql("SELECT use_count FROM shares WHERE id = ?", id).first()).toEqual({ use_count: 3 });
  });

  it("T27, P12: says the same for an expired share as for one that never was", async () => {
    const { id } = await share({ max_uses: null });
    await sql("UPDATE shares SET expires_at = '2000-01-01T00:00:00Z' WHERE id = ?", id).run();
    const sam = await otherUser();
    const expired = await open(id, sam.cookie);
    const never = await open(newShareId(), sam.cookie);
    expect(expired).toEqual(never);
    expect(expired.status).toBe(404);
    // Nor does it count a use, or show in my list.
    expect(await sql("SELECT use_count FROM shares WHERE id = ?", id).first()).toEqual({ use_count: 0 });
    expect((await call("/api/shares")).body.some((/** @type {any} */ s) => s.id === id)).toBe(false);
  });

  it("refuses an id that isn't one, and needs a signed-in person", async () => {
    expect((await call("/api/shares/open", { method: "POST", body: { id: "../x" } })).status).toBe(400);
    const { id } = await share();
    expect((await open(id, null)).status).toBe(401);
  });
});

describe("revoking a share", () => {
  it("T27, P9: deletes it and its file at once; no one can open it after", async () => {
    const me = await signedInUser();
    const { id } = await share({ max_uses: null });
    expect((await call(`/api/shares/${id}`, { method: "DELETE" })).status).toBe(204);
    expect(await env.PHOTOS.head(snapshotKey(me.id, id))).toBeNull();
    expect((await open(id, (await otherUser()).cookie)).status).toBe(404);
    expect((await call(`/api/shares/${id}`, { method: "DELETE" })).status).toBe(404);
  });

  it("can't revoke someone else's", async () => {
    const sam = await otherUser();
    const { id } = await share({}, sam.cookie);
    expect((await call(`/api/shares/${id}`, { method: "DELETE" })).status).toBe(404);
    expect(await env.PHOTOS.head(snapshotKey(sam.id, id))).not.toBeNull();
  });
});

describe("shares are deleted", () => {
  it("with the account, files too", async () => {
    const sam = await otherUser();
    const { id } = await share({}, sam.cookie);
    expect((await call("/api/account", { method: "DELETE", cookie: sam.cookie })).status).toBe(200);
    expect(await sql("SELECT count(*) AS n FROM shares WHERE owner_id = ?", sam.id).first()).toEqual({ n: 0 });
    expect(await env.PHOTOS.head(snapshotKey(sam.id, id))).toBeNull();
  });

  it("on starting a new key, as their names couldn't be opened", async () => {
    const sam = await otherUser();
    const { id } = await share({}, sam.cookie);
    const { loginSecret, newRecoveryCode, readRecoveryCode } = await import("../../public/js/recovery.js");
    const secret = await loginSecret(/** @type {string} */ (readRecoveryCode(newRecoveryCode())));
    const res = await call("/api/keys/setup", { method: "POST", cookie: sam.cookie,
      body: { recovery_secret: secret, recovery_wrap: fakeWrap("recovery"), replace: true } });
    expect(res.status).toBe(204);
    expect(await sql("SELECT count(*) AS n FROM shares WHERE owner_id = ?", sam.id).first()).toEqual({ n: 0 });
    expect(await env.PHOTOS.head(snapshotKey(sam.id, id))).toBeNull();
  });

  it("T27, P9: by the daily clean-up once expired, files too, leaving live ones", async () => {
    const me = await signedInUser();
    const expired = await share({ max_uses: null });
    const live = await share({ max_uses: null });
    await sql("UPDATE shares SET expires_at = '2000-01-01T00:00:00Z' WHERE id = ?", expired.id).run();
    await worker.scheduled(createScheduledController(), env);
    expect(await sql("SELECT id FROM shares WHERE id IN (?, ?)", expired.id, live.id).all()).toMatchObject({ results: [{ id: live.id }] });
    expect(await env.PHOTOS.head(snapshotKey(me.id, expired.id))).toBeNull();
    expect(await env.PHOTOS.head(snapshotKey(me.id, live.id))).not.toBeNull();
  });
});

describe("the daily sweep of files without a row", () => {
  it("keeps live shares' files, and deletes a share's file whose row is gone", async () => {
    const me = await signedInUser();
    const live = await share({ max_uses: null });
    const orphan = snapshotKey(me.id, newShareId());
    await env.PHOTOS.put(orphan, new Uint8Array([1, 2, 3]));
    const { sweepOrphans } = await import("../../src/media/storage.js");
    await sweepOrphans(env.DB, env.PHOTOS, Date.now() + 2 * DAY);
    expect(await env.PHOTOS.head(orphan)).toBeNull();
    expect(await env.PHOTOS.head(snapshotKey(me.id, live.id))).not.toBeNull();
  });
});

describe("the export", () => {
  it("lists my shares with their sealed names, not their snapshots", async () => {
    await share({ kind: "workshop", max_uses: null, expires: "never" });
    const doc = (await call("/api/data/export")).body;
    expect(doc.account.shares).toContainEqual({
      kind: "workshop", label: sealed("For Sam"), expires_at: null, max_uses: null, use_count: 0, files: 0, created_at: expect.any(String),
    });
    // Nor their link keys: those open them, so they stay with the account.
    expect(JSON.stringify(doc.account.shares)).not.toContain("snapshot");
    expect(JSON.stringify(doc.account.shares)).not.toContain("link_key");
  });
});

describe("photos and videos in a share", () => {
  const newFileId = () => crypto.randomUUID();

  /**
   * Uploads one file to a share (bytes standing in for a sealed one: its
   * thumbnail is the first thumb of them).
   * @param {string} id
   * @param {{ file?: string, kind?: string, bytes?: number, thumb?: number, cookie?: string }} [options]
   */
  function upload(id, { file = newFileId(), kind = "photo", bytes = 40, thumb = 10, cookie } = {}) {
    const body = "t".repeat(thumb) + "f".repeat(bytes - thumb);
    return call(`/api/shares/${id}/files/${file}?kind=${kind}&thumb_bytes=${thumb}`, { method: "PUT", body, cookie })
      .then((res) => ({ ...res, file }));
  }

  /**
   * Fetches a part of a share's file, as the crypto Worker does.
   * @param {string} id
   * @param {string} file
   * @param {"thumb" | "full"} part
   * @param {string} cookie
   */
  async function fetchPart(id, file, part, cookie) {
    const res = await SELF.fetch(`${ORIGIN}/api/shares/files`, {
      method: "POST", headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ id, file, part }),
    });
    return { status: res.status, text: await res.text() };
  }

  /**
   * @param {string} id
   * @param {string} [cookie]
   */
  const ready = (id, cookie) => call(`/api/shares/${id}/ready`, { method: "POST", cookie });

  it("can't be opened until every file has arrived and it's ready; then its files can be fetched by part", async () => {
    const me = await signedInUser();
    const { id, res } = await share({ files: 2, max_uses: null });
    expect(res.status).toBe(201);
    const sam = await otherUser();
    expect((await open(id, sam.cookie)).status).toBe(404);
    expect((await call("/api/shares")).body.some((/** @type {any} */ s) => s.id === id)).toBe(false);

    const first = await upload(id);
    expect(first.status).toBe(201);
    expect(await ready(id)).toMatchObject({ status: 400, body: { error: expect.stringContaining("didn't arrive") } });
    const second = await upload(id, { kind: "video", bytes: 30, thumb: 5 });
    expect(second.status).toBe(201);
    expect((await upload(id)).body.error).toContain("all its photos");
    expect((await ready(id)).status).toBe(204);
    expect((await ready(id)).status).toBe(404);

    expect((await open(id, sam.cookie)).status).toBe(200);
    expect(await fetchPart(id, first.file, "thumb", sam.cookie)).toEqual({ status: 200, text: "t".repeat(10) });
    expect(await fetchPart(id, second.file, "full", sam.cookie)).toEqual({ status: 200, text: "f".repeat(25) });
    expect((await fetchPart(id, newFileId(), "full", sam.cookie)).status).toBe(404);
    // Counted in my 1 GB with the snapshot, and listed with them.
    expect(await sql("SELECT bytes FROM shares WHERE id = ?", id).first()).toEqual({ bytes: 64 + 40 + 30 });
    expect((await call("/api/shares")).body.find((/** @type {any} */ s) => s.id === id)).toMatchObject({ files: 2, bytes: 134 });
    expect(await env.PHOTOS.head(fileKey(me.id, id, first.file))).not.toBeNull();
  });

  it("only takes a file once, up to 5 videos, and only for my own unfinished share", async () => {
    const { id } = await share({ files: 7 });
    const one = await upload(id);
    expect((await upload(id, { file: one.file })).status).toBe(409);
    for (let i = 0; i < 5; i++) expect((await upload(id, { kind: "video" })).status).toBe(201);
    expect((await upload(id, { kind: "video" })).body.error).toContain("at most 5 videos");
    const sam = await otherUser();
    expect((await upload(id, { cookie: sam.cookie })).status).toBe(404);
    expect((await ready(id, sam.cookie)).status).toBe(404);
    // A share without files is ready at once, and takes none.
    const plain = await share();
    expect((await upload(plain.id)).status).toBe(404);
  });

  it("T37: stops at the account's 1 GB, leaving no file behind", async () => {
    const user = await otherUser();
    const { id } = await share({ files: 1 }, user.cookie);
    const tie = (await call("/api/ties", { method: "POST", cookie: user.cookie, body: { tie_type: "floor", tie_date: "2026-10-01" } })).body.id;
    await sql(`INSERT INTO media (id, owner_id, tie_id, kind, mime, position, thumb_bytes, bytes)
               VALUES (?, ?, ?, 'photo', 'image/jpeg', 0, 1, ?)`, crypto.randomUUID(), user.id, tie, MAX_ACCOUNT_BYTES - 100).run();
    const over = await upload(id, { cookie: user.cookie, bytes: 50 });
    expect(over.body.error).toContain("filled your 1 GB");
    expect(await env.PHOTOS.head(fileKey(user.id, id, over.file))).toBeNull();
  });

  it("restarts its expiry when it's ready, so uploading doesn't use it up", async () => {
    const { id } = await share({ files: 1, expires: "1h" });
    await sql("UPDATE shares SET created_at = '2000-01-01T00:00:00Z', expires_at = '2000-01-01T01:00:00Z' WHERE id = ?", id).run();
    await upload(id);
    expect((await ready(id)).status).toBe(204);
    const { expires_at: expires } = /** @type {any} */ (await sql("SELECT expires_at FROM shares WHERE id = ?", id).first());
    expect(Math.abs(Date.parse(expires) - Date.now() - 60 * 60 * 1000)).toBeLessThan(60_000);
  });

  it("keeps its files an hour after its last use, but can't be opened again", async () => {
    const me = await signedInUser();
    const { id } = await share({ files: 1, max_uses: 1 });
    const { file } = await upload(id);
    await ready(id);
    const sam = await otherUser();
    expect((await open(id, sam.cookie)).status).toBe(200);
    expect((await open(id, (await otherUser()).cookie)).status).toBe(404);
    expect((await open(id)).status).toBe(404);
    expect((await call("/api/shares")).body.some((/** @type {any} */ s) => s.id === id)).toBe(false);
    expect((await fetchPart(id, file, "full", sam.cookie)).status).toBe(200);

    // The daily clean-up leaves it for the hour, then deletes it, files too.
    await worker.scheduled(createScheduledController(), env);
    expect((await fetchPart(id, file, "full", sam.cookie)).status).toBe(200);
    await sql("UPDATE shares SET expires_at = '2000-01-01T00:00:00Z' WHERE id = ?", id).run();
    expect((await fetchPart(id, file, "full", sam.cookie)).status).toBe(404);
    await worker.scheduled(createScheduledController(), env);
    expect(await sql("SELECT count(*) AS n FROM shares WHERE id = ?", id).first()).toEqual({ n: 0 });
    expect(await env.PHOTOS.head(fileKey(me.id, id, file))).toBeNull();
  });

  it("keeps its files an hour after it expires, too", async () => {
    const { id } = await share({ files: 1, max_uses: null });
    const { file } = await upload(id);
    await ready(id);
    const sam = await otherUser();
    await sql(`UPDATE shares SET expires_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-30 minutes') WHERE id = ?`, id).run();
    expect((await open(id, sam.cookie)).status).toBe(404);
    expect((await fetchPart(id, file, "thumb", sam.cookie)).status).toBe(200);
  });

  it("T27: are gone at once when it's revoked", async () => {
    const me = await signedInUser();
    const { id } = await share({ files: 1, max_uses: null });
    const { file } = await upload(id);
    await ready(id);
    expect((await call(`/api/shares/${id}`, { method: "DELETE" })).status).toBe(204);
    expect(await env.PHOTOS.head(fileKey(me.id, id, file))).toBeNull();
    expect((await fetchPart(id, file, "thumb", (await otherUser()).cookie)).status).toBe(404);
  });

  it("an unfinished share is deleted by the clean-up after a day, files and all, and counts in the 50 till then", async () => {
    const me = await signedInUser();
    const { id } = await share({ files: 2 });
    const { file } = await upload(id);
    expect(await sql("SELECT count(*) AS n FROM shares WHERE id = ? AND ready = 0", id).first()).toEqual({ n: 1 });
    await worker.scheduled(createScheduledController(), env);
    expect(await sql("SELECT count(*) AS n FROM shares WHERE id = ?", id).first()).toEqual({ n: 1 });
    await sql("UPDATE shares SET created_at = '2000-01-01T00:00:00Z' WHERE id = ?", id).run();
    await worker.scheduled(createScheduledController(), env);
    expect(await sql("SELECT count(*) AS n FROM shares WHERE id = ?", id).first()).toEqual({ n: 0 });
    expect(await env.PHOTOS.head(fileKey(me.id, id, file))).toBeNull();

    const user = await otherUser();
    for (let i = 0; i < MAX_LIVE_SHARES - 1; i++) {
      await sql("INSERT INTO shares (id, owner_id, kind, bytes, files, ready) VALUES (?, ?, 'tie', 1, 1, 0)", newShareId(), user.id).run();
    }
    expect((await share({}, user.cookie)).res.status).toBe(201);
    expect((await share({}, user.cookie)).res.body.error).toContain("at most 50");
  });

  it("go with the account", async () => {
    const sam = await otherUser();
    const { id } = await share({ files: 1 }, sam.cookie);
    const { file } = await upload(id, { cookie: sam.cookie });
    expect((await call("/api/account", { method: "DELETE", cookie: sam.cookie })).status).toBe(200);
    expect(await env.PHOTOS.head(fileKey(sam.id, id, file))).toBeNull();
  });
});
