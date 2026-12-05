// Operator recovery's routes: PUT and DELETE /api/keys/escrow, the escrow
// at a key reset, and what GET /api/keys, GET /api/account and the export
// say about it (src/keys/, src/account/, src/data/).
import { describe, it, expect } from "vitest";
import { call, sql, createOtherUser, sessionCookieFor, fakeWrap, fakeEscrow } from "../helpers.js";
import { isoAt } from "../../src/auth/session.js";
import { POLICY_VERSION } from "../../src/policy-version.js";

/** A user with a key (a recovery wrap), signed in just now. */
async function userWithKey() {
  const id = await createOtherUser();
  await sql(`INSERT INTO key_wraps (id, user_id, kind, recovery_secret_hash, salt, iv, wrapped, version)
             VALUES (?, ?, 'recovery', 'h', 's', 'i', 'w', 1)`, crypto.randomUUID(), id).run();
  return { id, cookie: await sessionCookieFor(id) };
}

const escrowOf = (/** @type {string} */ id) => sql("SELECT key_id, sealed FROM key_escrows WHERE user_id = ?", id).first();

describe("PUT and DELETE /api/keys/escrow", () => {
  it("T40, T48, P28: turns operator recovery on, replaces the escrow, and turns it off", async () => {
    const me = await userWithKey();
    const first = fakeEscrow();
    expect((await call("/api/keys/escrow", { method: "PUT", cookie: me.cookie, body: { escrow: first } })).status).toBe(204);
    expect(await escrowOf(me.id)).toEqual({ key_id: first.split(".")[1], sealed: first });
    expect((await call("/api/keys", { cookie: me.cookie })).body.escrow_key_id).toBe(first.split(".")[1]);
    expect((await call("/api/account", { cookie: me.cookie })).body.escrow).toBe(true);

    const second = fakeEscrow();
    await call("/api/keys/escrow", { method: "PUT", cookie: me.cookie, body: { escrow: second } });
    expect(await escrowOf(me.id)).toEqual({ key_id: second.split(".")[1], sealed: second });

    expect((await call("/api/keys/escrow", { method: "DELETE", cookie: me.cookie })).status).toBe(204);
    expect(await escrowOf(me.id)).toBeNull();
    expect((await call("/api/keys", { cookie: me.cookie })).body.escrow_key_id).toBeNull();
    expect((await call("/api/account", { cookie: me.cookie })).body.escrow).toBe(false);
  });

  it("T2: needs a recent sign-in, both ways", async () => {
    const me = await userWithKey();
    const stale = await sessionCookieFor(me.id, { createdAt: isoAt(Date.now() - 30 * 60 * 1000) });
    expect((await call("/api/keys/escrow", { method: "PUT", cookie: stale, body: { escrow: fakeEscrow() } })).body.reauth).toBe(true);
    expect(await escrowOf(me.id)).toBeNull();
    await call("/api/keys/escrow", { method: "PUT", cookie: me.cookie, body: { escrow: fakeEscrow() } });
    expect((await call("/api/keys/escrow", { method: "DELETE", cookie: stale })).body.reauth).toBe(true);
    expect(await escrowOf(me.id)).not.toBeNull();
  });

  it("refuses an escrow of the wrong shape, and an account without a key", async () => {
    const me = await userWithKey();
    expect((await call("/api/keys/escrow", { method: "PUT", cookie: me.cookie, body: { escrow: "x1.a.b" } })).status).toBe(400);
    const keyless = await createOtherUser();
    const res = await call("/api/keys/escrow", { method: "PUT", cookie: await sessionCookieFor(keyless), body: { escrow: fakeEscrow() } });
    expect(res.status).toBe(409);
  });

  it("T42: is only ever the signed-in account's own", async () => {
    const me = await userWithKey();
    const other = await userWithKey();
    await call("/api/keys/escrow", { method: "PUT", cookie: other.cookie, body: { escrow: fakeEscrow() } });
    await call("/api/keys/escrow", { method: "DELETE", cookie: me.cookie });
    expect(await escrowOf(other.id)).not.toBeNull();
  });

  it("T48, P29: can be turned off, but not on, before agreeing to a changed policy", async () => {
    const id = await createOtherUser({ termsVersion: "2000-01-01" });
    await sql(`INSERT INTO key_wraps (id, user_id, kind, recovery_secret_hash, salt, iv, wrapped, version)
               VALUES (?, ?, 'recovery', 'h', 's', 'i', 'w', 1)`, crypto.randomUUID(), id).run();
    await sql("INSERT INTO key_escrows (user_id, key_id, sealed) VALUES (?, 'k', 'x1.k.s')", id).run();
    const cookie = await sessionCookieFor(id);
    expect((await call("/api/keys/escrow", { method: "PUT", cookie, body: { escrow: fakeEscrow() } })).body.consent).toBe(true);
    expect((await call("/api/keys/escrow", { method: "DELETE", cookie })).status).toBe(204);
    expect(await escrowOf(id)).toBeNull();
    expect(POLICY_VERSION).not.toBe("2000-01-01");
  });
});

describe("POST /api/keys/setup and the escrow", () => {
  it("T40, T52: a new key replaces the escrow, or deletes it when none comes with it", async () => {
    const me = await userWithKey();
    await call("/api/keys/escrow", { method: "PUT", cookie: me.cookie, body: { escrow: fakeEscrow() } });
    const { loginSecret, newRecoveryCode, readRecoveryCode } = await import("../../public/js/recovery.js");
    const secret = async () => loginSecret(readRecoveryCode(newRecoveryCode()) ?? "");
    const fresh = fakeEscrow();
    const reset = await call("/api/keys/setup", {
      method: "POST", cookie: me.cookie, body: { recovery_secret: await secret(), recovery_wrap: fakeWrap("recovery"), escrow: fresh, replace: true },
    });
    expect(reset.status).toBe(204);
    expect((await escrowOf(me.id))?.sealed).toBe(fresh);

    await call("/api/keys/setup", {
      method: "POST", cookie: me.cookie, body: { recovery_secret: await secret(), recovery_wrap: fakeWrap("recovery"), replace: true },
    });
    expect(await escrowOf(me.id)).toBeNull();
  });
});

describe("the recovery log", () => {
  it("T48, T49: shows in Account and the export, newest first in Account, and the escrow never leaves", async () => {
    const me = await userWithKey();
    const escrow = fakeEscrow();
    await call("/api/keys/escrow", { method: "PUT", cookie: me.cookie, body: { escrow } });
    await sql(`INSERT INTO operator_recoveries (id, user_id, at, unlocked) VALUES
               (?, ?, '2026-11-01T10:00:00Z', 0), (?, ?, '2026-12-01T10:00:00Z', 1)`,
    crypto.randomUUID(), me.id, crypto.randomUUID(), me.id).run();
    expect((await call("/api/account", { cookie: me.cookie })).body.recoveries).toEqual([
      { at: "2026-12-01T10:00:00Z", unlocked: true }, { at: "2026-11-01T10:00:00Z", unlocked: false },
    ]);
    const exported = await call("/api/data/export", { cookie: me.cookie });
    expect(exported.body.account.operator_recoveries).toEqual([
      { at: "2026-11-01T10:00:00Z", unlocked: false }, { at: "2026-12-01T10:00:00Z", unlocked: true },
    ]);
    expect(JSON.stringify(exported.body)).not.toContain(escrow.split(".")[2]);
  });
});

describe("an account that never turned operator recovery on", () => {
  it("P27: has it off: no escrow, as Account and GET /api/keys say", async () => {
    const me = await userWithKey();
    expect(await escrowOf(me.id)).toBeNull();
    expect((await call("/api/account", { cookie: me.cookie })).body.escrow).toBe(false);
    expect((await call("/api/keys", { cookie: me.cookie })).body.escrow_key_id).toBeNull();
  });
});
