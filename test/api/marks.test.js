// The mark log (src/marks/): POST /api/marks and the daily clean-up.
import { describe, it, expect } from "vitest";
import { env } from "cloudflare:test";
import { call, createOtherUser, inOneRateWindow, sessionCookieFor, signedInUser, sql } from "../helpers.js";
import { cleanUpMarks } from "../../src/marks/db.js";
import { MARK_DAYS, SEALED_CHARS } from "../../src/marks/parse.js";

const SEALED = `w1.${"k".repeat(43)}.${"s".repeat(SEALED_CHARS)}`;
let next = 0;
/** A new mark id, 16 hex characters. */
const newId = () => (++next).toString(16).padStart(16, "0");

describe("POST /api/marks", () => {
  it("T55: logs a mark's sealed record with no owner", async () => {
    const me = await signedInUser();
    const id = newId();
    expect(await call("/api/marks", { method: "POST", body: { id, sealed: SEALED } })).toEqual({ status: 201, body: {} });
    const row = await sql("SELECT * FROM marks WHERE id = ?", id).first();
    expect(row).toEqual({ id, sealed: SEALED, created_at: expect.stringMatching(/Z$/) });
    expect(JSON.stringify(row)).not.toContain(me.id);
  });

  it("T55: refuses an id in use, and keeps the first record", async () => {
    const id = newId();
    expect((await call("/api/marks", { method: "POST", body: { id, sealed: SEALED } })).status).toBe(201);
    const other = SEALED.replace("w1.k", "w1.j");
    expect((await call("/api/marks", { method: "POST", body: { id, sealed: other } })).status).toBe(409);
    expect(await sql("SELECT sealed FROM marks WHERE id = ?", id).first()).toEqual({ sealed: SEALED });
  });

  it("T56: refuses what is not a mark id and a sealed record", async () => {
    for (const body of [
      {}, { id: newId() }, { id: "ABCDEF0123456789", sealed: SEALED }, { id: "0123", sealed: SEALED },
      { id: newId(), sealed: SEALED + "x" }, { id: newId(), sealed: SEALED.replace("w1.", "x1.") },
      { id: newId(), sealed: `w1.${"k".repeat(43)}.${"+".repeat(SEALED_CHARS)}` },
    ]) {
      expect((await call("/api/marks", { method: "POST", body })).status, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
  });

  it("T56: limits marks to 120 a minute for one account", { timeout: 60_000 }, async () => {
    await inOneRateWindow();
    const cookie = await sessionCookieFor(await createOtherUser());
    const statuses = [];
    for (let i = 0; i < 121; i++) statuses.push((await call("/api/marks", { method: "POST", cookie, body: { id: newId(), sealed: SEALED } })).status);
    expect(statuses.slice(0, 120)).toEqual(Array(120).fill(201));
    expect(statuses.at(-1)).toBe(429);
    const other = await sessionCookieFor(await createOtherUser());
    expect((await call("/api/marks", { method: "POST", cookie: other, body: { id: newId(), sealed: SEALED } })).status).toBe(201);
  });

  it("needs to be signed in", async () => {
    expect((await call("/api/marks", { method: "POST", body: { id: newId(), sealed: SEALED }, cookie: null })).status).toBe(401);
  });
});

describe("the mark clean-up", () => {
  it(`P31, T56, T57: deletes marks older than ${MARK_DAYS} days and keeps the rest`, async () => {
    const old = newId(), recent = newId();
    await sql("INSERT INTO marks (id, sealed, created_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?))", old, SEALED, `-${MARK_DAYS + 1} days`).run();
    await sql("INSERT INTO marks (id, sealed, created_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', ?))", recent, SEALED, `-${MARK_DAYS - 1} days`).run();
    await cleanUpMarks(env.DB);
    expect(await sql("SELECT id FROM marks WHERE id IN (?, ?)", old, recent).all()).toMatchObject({ results: [{ id: recent }] });
  });
});
