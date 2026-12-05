// Identity keys (src/identity/) and mailboxes (src/mailboxes/), format 2:
// a key set once (a second is refused, even with a fresh sign-in); mailboxes written to
// with their token and no session, read and emptied by their owner.
import { describe, it, expect, beforeEach } from "vitest";
import { SELF, env } from "cloudflare:test";
import { ORIGIN, call, createOtherUser, sessionCookieFor, signedInUser, sql } from "../helpers.js";
import { isoAt } from "../../src/auth/session.js";
import { MAX_WAITING, INTRO_EXPIRY, NEVER, MAX_MAILBOXES, MAX_MESSAGE, MESSAGE_DAYS } from "../../src/mailboxes/parse.js";
import { EXPIRY } from "../../src/shares/parse.js";
import { cleanUpMailboxes } from "../../src/mailboxes/cleanup.js";

const chars = (/** @type {number} */ n) => [...crypto.getRandomValues(new Uint8Array(n))]
  .map((b) => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"[b % 64]).join("");
const identity = () => ({ public_key: chars(1622), sealed_seed: `i1.${chars(16)}.${chars(64)}` });
const token = () => chars(43);

/** A format 2 account and its session (an hour old unless fresh). */
async function v2User({ fresh = false } = {}) {
  const id = await createOtherUser();
  await sql("UPDATE users SET format = 2 WHERE id = ?", id).run();
  const signedIn = isoAt(Date.now() - (fresh ? 0 : 60 * 60 * 1000));
  return { id, cookie: await sessionCookieFor(id, { createdAt: signedIn, lastUsedAt: signedIn }) };
}

/**
 * Sends a message as the page does: no cookie at all.
 * @param {string} mailbox
 * @param {Record<string, unknown>} body
 * @param {{ cookie?: string, origin?: string }} [options]
 */
async function send(mailbox, body, { cookie, origin = ORIGIN } = {}) {
  /** @type {Record<string, string>} */
  const headers = { "content-type": "application/json", origin };
  if (cookie) headers.cookie = cookie;
  const res = await SELF.fetch(`${ORIGIN}/api/mailboxes/${mailbox}/messages`, { method: "POST", headers, body: JSON.stringify(body) });
  return res.status;
}

/**
 * @param {string} cookie
 * @param {"intro" | "contact"} [kind]
 * @param {string} [expires] an intro's, as the invite's
 */
async function newMailbox(cookie, kind = "contact", expires = "7d") {
  const box = { id: chars(22), token: token(), kind, ...(kind === "intro" ? { expires } : {}) };
  const res = await call("/api/mailboxes", { method: "POST", body: box, cookie });
  expect(res.status).toBe(201);
  return { ...box, expires_at: res.body.expires_at };
}

beforeEach(async () => {
  await sql("DELETE FROM mailboxes").run();
});

describe("identity keys", () => {
  it("are set once, then read back", async () => {
    const { cookie } = await v2User();
    expect((await call("/api/identity", { cookie })).status).toBe(404);
    const key = identity();
    expect((await call("/api/identity", { method: "PUT", body: key, cookie })).status).toBe(201);
    expect((await call("/api/identity", { cookie })).body).toMatchObject(key);
  });

  it("T41: are set once: a second is refused, even after a fresh sign-in, and the first kept", async () => {
    const { id } = await v2User();
    const first = identity();
    expect((await call("/api/identity", { method: "PUT", body: first, cookie: await sessionCookieFor(id) })).status).toBe(201);
    expect((await call("/api/identity", { method: "PUT", body: identity(), cookie: await sessionCookieFor(id) })).status).toBe(409);
    expect((await call("/api/identity", { cookie: await sessionCookieFor(id) })).body.public_key).toBe(first.public_key);
  });

  it("refuse what isn't one", async () => {
    const { cookie } = await v2User();
    for (const bad of [{ ...identity(), public_key: chars(100) }, { ...identity(), sealed_seed: "plain" }, {}]) {
      expect((await call("/api/identity", { method: "PUT", body: bad, cookie })).status).toBe(400);
    }
  });

  it("are format 2's (or converting)", async () => {
    expect((await call("/api/identity")).status).toBe(410);
  });
});

describe("mailboxes", () => {
  it("T3: take a message with their token and no session, and give it to their owner", async () => {
    const me = await v2User();
    const box = await newMailbox(me.cookie);
    expect(await send(box.id, { token: box.token, body: "m1.1.abc.def" })).toBe(204);
    const [message] = (await call("/api/mailboxes/messages", { cookie: me.cookie })).body;
    expect(message).toMatchObject({ mailbox_id: box.id, slot: null, body: "m1.1.abc.def" });
    // Only the token's hash is kept.
    expect(await sql("SELECT token_hash FROM mailboxes WHERE id = ?", box.id).first("token_hash")).not.toBe(box.token);
  });

  it("T3, P12: say the same for a wrong token and no such mailbox", async () => {
    const me = await v2User();
    const box = await newMailbox(me.cookie);
    expect(await send(box.id, { token: token(), body: "m1.1.a.b" })).toBe(404);
    expect(await send(chars(22), { token: box.token, body: "m1.1.a.b" })).toBe(404);
    expect((await call("/api/mailboxes/messages", { cookie: me.cookie })).body).toEqual([]);
  });

  it("T26, P2, P9: ignore the sender's session: the message isn't tied to them", async () => {
    const me = await v2User();
    const sender = await v2User();
    const box = await newMailbox(me.cookie);
    expect(await send(box.id, { token: box.token, body: "m1.1.a.b" }, { cookie: sender.cookie })).toBe(204);
    expect(await sql("SELECT * FROM mailbox_messages").first()).not.toHaveProperty("sender");
  });

  it("T2: still need the app's origin", async () => {
    const box = await newMailbox((await v2User()).cookie);
    expect(await send(box.id, { token: box.token, body: "m1.1.a.b" }, { origin: "https://evil.example" })).toBe(403);
  });

  it("keep only the newest profile message waiting", async () => {
    const me = await v2User();
    const box = await newMailbox(me.cookie);
    await send(box.id, { token: box.token, slot: "profile", body: "m1.1.old.x" });
    await send(box.id, { token: box.token, body: "m1.2.other.x" });
    await send(box.id, { token: box.token, slot: "profile", body: "m1.3.new.x" });
    const bodies = (await call("/api/mailboxes/messages", { cookie: me.cookie })).body.map((/** @type {any} */ m) => m.body);
    expect(bodies.sort()).toEqual(["m1.2.other.x", "m1.3.new.x"]);
  });

  it("T17: list messages that arrived in the same second in the order they came", async () => {
    const me = await v2User();
    const box = await newMailbox(me.cookie);
    const sent = Array.from({ length: 8 }, (_, i) => `m1.${i + 1}.${chars(8)}.x`);
    for (const body of sent) expect(await send(box.id, { token: box.token, body })).toBe(204);
    await sql("UPDATE mailbox_messages SET created_at = '2026-11-20T12:00:00Z' WHERE mailbox_id = ?", box.id).run();
    const listed = (await call("/api/mailboxes/messages", { cookie: me.cookie })).body.map((/** @type {any} */ m) => m.body);
    expect(listed).toEqual(sent);
  });

  it("T36: hold at most 100 waiting", async () => {
    const me = await v2User();
    const box = await newMailbox(me.cookie);
    await env.DB.batch(Array.from({ length: MAX_WAITING }, (_, i) => env.DB.prepare(
      "INSERT INTO mailbox_messages (id, mailbox_id, body, bytes, expires_at) VALUES (?, ?, 'm', 1, '2999-01-01T00:00:00Z')",
    ).bind(`w${i}`, box.id)));
    expect(await send(box.id, { token: box.token, body: "m1.1.a.b" })).toBe(429);
  });

  it("delete messages acknowledged, only their owner's", async () => {
    const me = await v2User();
    const other = await v2User();
    const box = await newMailbox(me.cookie);
    await send(box.id, { token: box.token, body: "m1.1.a.b" });
    const [message] = (await call("/api/mailboxes/messages", { cookie: me.cookie })).body;
    expect((await call("/api/mailboxes/messages/ack", { method: "POST", body: { ids: [message.id] }, cookie: other.cookie })).body).toEqual({ deleted: 0 });
    expect((await call("/api/mailboxes/messages/ack", { method: "POST", body: { ids: [message.id] }, cookie: me.cookie })).body).toEqual({ deleted: 1 });
    expect((await call("/api/mailboxes/messages", { cookie: me.cookie })).body).toEqual([]);
  });

  it("T40: are deleted by their owner only, messages with them; then sending fails", async () => {
    const me = await v2User();
    const other = await v2User();
    const box = await newMailbox(me.cookie);
    await send(box.id, { token: box.token, body: "m1.1.a.b" });
    expect((await call(`/api/mailboxes/${box.id}`, { method: "DELETE", cookie: other.cookie })).status).toBe(404);
    expect((await call(`/api/mailboxes/${box.id}`, { method: "DELETE", cookie: me.cookie })).status).toBe(204);
    expect(await sql("SELECT COUNT(*) AS n FROM mailbox_messages").first("n")).toBe(0);
    expect(await send(box.id, { token: box.token, body: "m1.2.a.b" })).toBe(404);
  });

  it("offer the same choices for an intro as for the invite", () => {
    expect(Object.keys(INTRO_EXPIRY)).toEqual(Object.keys(EXPIRY));
  });

  it("an invite's intro lasts as long as the invite; then it's closed, and the daily job deletes it", async () => {
    const me = await v2User();
    const lasts = async (/** @type {string} */ expires) => {
      const box = await newMailbox(me.cookie, "intro", expires);
      return box.expires_at === NEVER ? "never" : Math.round((Date.parse(box.expires_at) - Date.now()) / 60_000);
    };
    expect([await lasts("10m"), await lasts("1d"), await lasts("7d"), await lasts("never")]).toEqual([10, 24 * 60, 7 * 24 * 60, "never"]);
    for (const expires of [undefined, "2w"]) {
      expect((await call("/api/mailboxes", { method: "POST", body: { id: chars(22), token: token(), kind: "intro", expires }, cookie: me.cookie })).status)
        .toBe(400);
    }
    const intro = await newMailbox(me.cookie, "intro");
    await sql("UPDATE mailboxes SET expires_at = '2000-01-01T00:00:00Z' WHERE id = ?", intro.id).run();
    expect(await send(intro.id, { token: intro.token, body: "abc" })).toBe(404);
    expect(await cleanUpMailboxes(env.DB)).toEqual({ mailboxes: 1, messages: 0 });
  });

  it("T36: the daily job deletes messages unfetched for 90 days", async () => {
    const me = await v2User();
    const box = await newMailbox(me.cookie);
    await send(box.id, { token: box.token, body: "m1.1.a.b" });
    await sql("UPDATE mailbox_messages SET expires_at = '2000-01-01T00:00:00Z'").run();
    expect(await cleanUpMailboxes(env.DB)).toEqual({ mailboxes: 0, messages: 1 });
  });

  it("refuse what isn't sealed, a bad token, or a bad kind", async () => {
    const me = await v2User();
    const box = await newMailbox(me.cookie);
    expect(await send(box.id, { token: box.token, body: "has spaces in it" })).toBe(400);
    expect(await send(box.id, { token: "short", body: "m1.1.a.b" })).toBe(400);
    expect((await call("/api/mailboxes", { method: "POST", body: { id: chars(22), token: token(), kind: "other" }, cookie: me.cookie })).status).toBe(400);
  });

  it("are format 2's", async () => {
    await signedInUser();
    expect((await call("/api/mailboxes/messages")).status).toBe(410);
  });
});

describe("a key reset (threat-model.md, T40)", () => {
  it("T40: deletes format 2's records with markers other devices sync, and the files, identity key and mailboxes", async () => {
    const me = await v2User({ fresh: true });
    const other = await v2User();
    expect((await call("/api/identity", { method: "PUT", body: identity(), cookie: me.cookie })).status).toBe(201);
    const box = await newMailbox(me.cookie);
    expect(await send(box.id, { token: box.token, body: "m1.1.a.b" })).toBe(204);
    const record = (/** @type {string} */ id, /** @type {string} */ owner, /** @type {string} */ kind, /** @type {number} */ seq) =>
      sql("INSERT INTO records (id, owner_id, kind, version, seq, key, body, bytes) VALUES (?, ?, ?, 1, ?, 'k2.x', 'e2.x', 8)", id, owner, kind, seq).run();
    await record(`r1-${me.id}`, me.id, "tie", 1);
    await record(`r2-${me.id}`, me.id, "person", 2);
    await record(`r3-${other.id}`, other.id, "tie", 1);
    await sql("UPDATE users SET sync_seq = 2 WHERE id = ?", me.id).run();
    await sql("INSERT INTO files (id, owner_id, kind, thumb_bytes, bytes) VALUES (?, ?, 'photo', 1, 2)", `f-${me.id}`, me.id).run();

    const { fakeWrap } = await import("../helpers.js");
    const { loginSecret, newRecoveryCode, readRecoveryCode } = await import("../../public/js/recovery.js");
    const secret = await loginSecret(/** @type {string} */ (readRecoveryCode(newRecoveryCode())));
    const res = await call("/api/keys/setup", { method: "POST", cookie: me.cookie, body: { recovery_secret: secret, recovery_wrap: fakeWrap("recovery"), replace: true } });
    expect(res.status).toBe(204);

    expect(await sql("SELECT count(*) AS n FROM records WHERE owner_id = ?", me.id).first()).toEqual({ n: 0 });
    // Marked deleted with the next seqs, in their order, so a device syncing from 2 drops both.
    expect((await sql("SELECT id, kind, seq FROM record_deletions WHERE owner_id = ? ORDER BY seq", me.id).all()).results)
      .toEqual([{ id: `r1-${me.id}`, kind: "tie", seq: 3 }, { id: `r2-${me.id}`, kind: "person", seq: 4 }]);
    expect(await sql("SELECT sync_seq FROM users WHERE id = ?", me.id).first()).toEqual({ sync_seq: 4 });
    const synced = await call("/api/sync?since=2", { cookie: me.cookie });
    expect(JSON.stringify(synced.body)).toContain(`r1-${me.id}`);
    expect(JSON.stringify(synced.body)).toContain(`r2-${me.id}`);
    for (const table of ["files", "mailboxes"]) {
      expect(await sql(`SELECT count(*) AS n FROM ${table} WHERE owner_id = ?`, me.id).first(), table).toEqual({ n: 0 });
    }
    expect(await sql("SELECT count(*) AS n FROM mailbox_messages WHERE mailbox_id = ?", box.id).first()).toEqual({ n: 0 });
    // A new identity key can be set: the old one's gone.
    expect((await call("/api/identity", { cookie: me.cookie })).status).toBe(404);
    expect((await call("/api/identity", { method: "PUT", body: identity(), cookie: me.cookie })).status).toBe(201);
    // Not theirs.
    expect(await sql("SELECT kind FROM records WHERE id = ?", `r3-${other.id}`).first()).toEqual({ kind: "tie" });
  });

  it("does nothing more for an account with no records", async () => {
    const me = await v2User({ fresh: true });
    const { fakeWrap } = await import("../helpers.js");
    const { loginSecret, newRecoveryCode, readRecoveryCode } = await import("../../public/js/recovery.js");
    const secret = await loginSecret(/** @type {string} */ (readRecoveryCode(newRecoveryCode())));
    const res = await call("/api/keys/setup", { method: "POST", cookie: me.cookie, body: { recovery_secret: secret, recovery_wrap: fakeWrap("recovery"), replace: true } });
    expect(res.status).toBe(204);
    expect(await sql("SELECT count(*) AS n FROM record_deletions WHERE owner_id = ?", me.id).first()).toEqual({ n: 0 });
  });
});

describe("mailbox limits and answers", () => {
  it("T36: hold at most 1,000 mailboxes an account", async () => {
    const me = await v2User();
    await env.DB.batch(Array.from({ length: MAX_MAILBOXES }, () => env.DB.prepare(
      "INSERT INTO mailboxes (id, owner_id, token_hash, kind) VALUES (?, ?, ?, 'contact')",
    ).bind(chars(22), me.id, chars(43))));
    const res = await call("/api/mailboxes", { method: "POST", body: { id: chars(22), token: token(), kind: "contact" }, cookie: me.cookie });
    expect(res.status).toBe(400);
    expect(await sql("SELECT COUNT(*) AS n FROM mailboxes WHERE owner_id = ?", me.id).first("n")).toBe(MAX_MAILBOXES);
  });

  it("T36: refuse a message over 200,000 characters, and keep one for 90 days", async () => {
    const me = await v2User();
    const box = await newMailbox(me.cookie);
    const long = `m1.1.a.${"b".repeat(MAX_MESSAGE)}`;
    expect(await send(box.id, { token: box.token, body: long })).toBe(400);
    expect(await send(box.id, { token: box.token, body: "m1.1.a.b" })).toBe(204);
    const expires = Date.parse(/** @type {string} */ (await sql("SELECT expires_at FROM mailbox_messages WHERE mailbox_id = ?", box.id).first("expires_at")));
    const days = (expires - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(MESSAGE_DAYS - 1);
    expect(days).toBeLessThanOrEqual(MESSAGE_DAYS);
  });

  it("P12: answer a wrong token exactly as no such mailbox", async () => {
    const me = await v2User();
    const box = await newMailbox(me.cookie);
    const answer = async (/** @type {string} */ id, /** @type {string} */ t) => {
      const res = await SELF.fetch(`${ORIGIN}/api/mailboxes/${id}/messages`, {
        method: "POST", headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ token: t, body: "m1.1.a.b" }),
      });
      return [res.status, await res.text()];
    };
    expect(await answer(box.id, token())).toEqual(await answer(chars(22), box.token));
  });
});

describe("another account's identity key", () => {
  it("T8: is never given out: each account reads only its own", async () => {
    const alex = await v2User();
    const sam = await v2User();
    const key = identity();
    expect((await call("/api/identity", { method: "PUT", body: key, cookie: alex.cookie })).status).toBe(201);
    expect((await call("/api/identity", { cookie: sam.cookie })).status).toBe(404);
    expect((await call(`/api/identity/${alex.id}`, { cookie: sam.cookie })).body?.public_key).toBeUndefined();
  });
});
