// The per-minute limits that are not on signing in (that one is in
// auth.test.js): new-device link requests and mailbox messages per IP
// address, and opening shares per account. The local runtime counts them
// as Cloudflare does, with wrangler.jsonc's limits.
import { describe, it, expect } from "vitest";
import { SELF } from "cloudflare:test";
import { ORIGIN, call, createOtherUser, inOneRateWindow, sessionCookieFor } from "../helpers.js";

/**
 * POSTs n times from one address and gives back the statuses.
 * @param {string} path
 * @param {string} ip
 * @param {number} n
 */
async function postFrom(path, ip, n) {
  const statuses = [];
  for (let i = 0; i < n; i++) {
    const res = await SELF.fetch(ORIGIN + path, {
      method: "POST", body: "{}",
      headers: { "content-type": "application/json", origin: ORIGIN, "cf-connecting-ip": ip },
    });
    await res.text();
    statuses.push(res.status);
  }
  return statuses;
}

describe("rate limits", { timeout: 60_000 }, () => {
  it("T3, T36: limit link requests to 60 a minute from one address", async () => {
    await inOneRateWindow();
    const statuses = await postFrom("/api/link", "192.0.2.10", 61);
    expect(statuses.slice(0, 60)).not.toContain(429);
    expect(statuses.at(-1)).toBe(429);
    expect((await postFrom("/api/link", "192.0.2.11", 1))[0]).not.toBe(429);
  });

  it("T3, T36: limit mailbox messages to 60 a minute from one address", async () => {
    await inOneRateWindow();
    const path = `/api/mailboxes/${"A".repeat(22)}/messages`;
    const statuses = await postFrom(path, "192.0.2.20", 61);
    expect(statuses.slice(0, 60)).not.toContain(429);
    expect(statuses.at(-1)).toBe(429);
    expect((await postFrom(path, "192.0.2.21", 1))[0]).not.toBe(429);
  });

  it("T22, T36: limit opening shares to 30 a minute for one account", async () => {
    await inOneRateWindow();
    const cookie = await sessionCookieFor(await createOtherUser());
    const other = await sessionCookieFor(await createOtherUser());
    const open = (/** @type {string} */ c) => call("/api/shares/open", { method: "POST", cookie: c, body: { id: "B".repeat(22) } });
    const statuses = [];
    for (let i = 0; i < 31; i++) statuses.push((await open(cookie)).status);
    expect(statuses.slice(0, 30)).toEqual(Array(30).fill(404));
    expect(statuses.at(-1)).toBe(429);
    expect((await open(other)).status).toBe(404);
  });
});
