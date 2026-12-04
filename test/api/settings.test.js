import { describe, it, expect } from "vitest";
import { call, createOtherUser, sessionCookieFor, signedInUser, sql } from "../helpers.js";

describe("account settings", () => {
  it("starts on the defaults, and saves only what's sent", async () => {
    await signedInUser();
    expect((await call("/api/account/settings")).body).toEqual({ top_label: null, bottom_label: null, theme: null, seen_release: null, hide_welcome: false, default_shape: null, scene_names: null, location_cards: null, unlock_minutes: null });

    const saved = await call("/api/account/settings", { method: "PUT", body: { top_label: " rigger ", theme: "light" } });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ top_label: "rigger", bottom_label: null, theme: "light", seen_release: null, hide_welcome: false, default_shape: null, scene_names: null, location_cards: null, unlock_minutes: null });

    await call("/api/account/settings", { method: "PUT", body: { bottom_label: "bunny" } });
    expect((await call("/api/account/settings")).body).toEqual({ top_label: "rigger", bottom_label: "bunny", theme: "light", seen_release: null, hide_welcome: false, default_shape: null, scene_names: null, location_cards: null, unlock_minutes: null });

    // Empty goes back to the default.
    await call("/api/account/settings", { method: "PUT", body: { top_label: "", bottom_label: "Bottom" } });
    expect((await call("/api/account/settings")).body).toEqual({ top_label: null, bottom_label: null, theme: "light", seen_release: null, hide_welcome: false, default_shape: null, scene_names: null, location_cards: null, unlock_minutes: null });
  });

  it("remembers the last release notes seen, leaving the rest alone", async () => {
    await signedInUser();
    const cookie = await sessionCookieFor(await createOtherUser());
    const saved = await call("/api/account/settings", { method: "PUT", body: { seen_release: "2026.10.19.001" }, cookie });
    expect(saved.body).toEqual({ top_label: null, bottom_label: null, theme: null, seen_release: "2026.10.19.001", hide_welcome: false, default_shape: null, scene_names: null, location_cards: null, unlock_minutes: null });
    expect((await call("/api/account/settings", { cookie })).body.seen_release).toBe("2026.10.19.001");
    expect((await call("/api/account/settings", { method: "PUT", body: { seen_release: "newest" }, cookie })).status).toBe(400);
    // Another account's is its own.
    expect((await call("/api/account/settings")).body.seen_release).toBe(null);
  });

  it("remembers \"Don't show this again\" on the welcome, for every account until it's ticked", async () => {
    await signedInUser();
    expect((await call("/api/account/settings")).body.hide_welcome).toBe(false);
    const saved = await call("/api/account/settings", { method: "PUT", body: { hide_welcome: true } });
    expect(saved.body.hide_welcome).toBe(true);
    expect((await call("/api/account/settings")).body.hide_welcome).toBe(true);
    expect((await call("/api/account/settings", { method: "PUT", body: { hide_welcome: "yes" } })).status).toBe(400);
    const other = await createOtherUser();
    expect((await call("/api/account/settings", { cookie: await sessionCookieFor(other) })).body.hide_welcome).toBe(false);
  });

  it("keeps the poser's default body for the account, and refuses one the sliders don't have", async () => {
    await signedInUser();
    expect((await call("/api/account/settings")).body.default_shape).toBe(null);
    const saved = await call("/api/account/settings", { method: "PUT", body: { default_shape: [20, 70, 60, 165] } });
    expect(saved.body.default_shape).toEqual([20, 70, 60, 165]);
    expect((await call("/api/account/settings")).body.default_shape).toEqual([20, 70, 60, 165]);
    expect((await call("/api/account/settings", { method: "PUT", body: { default_shape: [20, 70, 60, 300] } })).status).toBe(400);
    const other = await createOtherUser();
    expect((await call("/api/account/settings", { cookie: await sessionCookieFor(other) })).body.default_shape).toBe(null);
    await call("/api/account/settings", { method: "PUT", body: { default_shape: null } });
    expect((await call("/api/account/settings")).body.default_shape).toBe(null);
  });

  it("refuses names that clash, with what's already saved too", async () => {
    await signedInUser();
    await call("/api/account/settings", { method: "PUT", body: { top_label: "rigger" } });
    const clash = await call("/api/account/settings", { method: "PUT", body: { bottom_label: "Rigger" } });
    expect(clash.status).toBe(400);
    expect(clash.body.error).toMatch("different names");
    expect((await call("/api/account/settings", { method: "PUT", body: { theme: "sepia" } })).status).toBe(400);
  });

  it("is each account's own", async () => {
    await signedInUser();
    await call("/api/account/settings", { method: "PUT", body: { top_label: "rigger" } });
    const other = await createOtherUser();
    const theirs = await call("/api/account/settings", { cookie: await sessionCookieFor(other) });
    expect(theirs.body.top_label).toBeNull();
  });

  it("can be read in a recovery session, but not changed", async () => {
    const me = await signedInUser();
    const cookie = await sessionCookieFor(me.id, { kind: "recovery" });
    expect((await call("/api/account/settings", { cookie })).status).toBe(200);
    expect((await call("/api/account/settings", { method: "PUT", body: { theme: "dark" }, cookie })).status).toBe(403);
  });

  it("keeps a format 2 account's role names and default body out: they're in its sealed settings record", async () => {
    const id = await createOtherUser();
    await sql("UPDATE users SET format = 2, top_label = 'Old' WHERE id = ?", id).run();
    const cookie = await sessionCookieFor(id);
    expect((await call("/api/account/settings", { cookie })).body).toMatchObject({ top_label: null, bottom_label: null, default_shape: null });
    for (const body of [{ top_label: "Rigger" }, { default_shape: [50, 50, 50, 170] }, { theme: "light", bottom_label: "x" }]) {
      expect((await call("/api/account/settings", { method: "PUT", body, cookie })).status).toBe(400);
    }
    expect((await call("/api/account/settings", { method: "PUT", body: { theme: "light" }, cookie })).body).toMatchObject({ theme: "light", top_label: null });
  });

  it("keeps how long the journal stays unlocked, for either format, refusing anything else", async () => {
    await signedInUser();
    // An account from before the setting: none chosen yet (asked once, unlock-prompt.js).
    expect((await call("/api/account/settings")).body).toMatchObject({ unlock_minutes: null });
    const saved = await call("/api/account/settings", { method: "PUT", body: { unlock_minutes: 480 } });
    expect(saved.body).toMatchObject({ unlock_minutes: 480 });
    for (const wrong of [30, "60", null]) {
      expect((await call("/api/account/settings", { method: "PUT", body: { unlock_minutes: wrong } })).status).toBe(400);
    }
    expect((await call("/api/account/settings")).body).toMatchObject({ unlock_minutes: 480 });
  });

  it("keeps how scene names and location nicknames show (format 1), refusing anything else", async () => {
    await signedInUser();
    const saved = await call("/api/account/settings", { method: "PUT", body: { scene_names: "only", location_cards: "nickname" } });
    expect(saved.body).toMatchObject({ scene_names: "only", location_cards: "nickname" });
    expect((await call("/api/account/settings", { method: "PUT", body: { scene_names: "middle" } })).status).toBe(400);
    expect((await call("/api/account/settings")).body).toMatchObject({ scene_names: "only", location_cards: "nickname" });
  });
});
