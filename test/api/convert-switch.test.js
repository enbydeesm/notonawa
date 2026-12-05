// The release switch as GET /api/keys reports it. The other API tests run
// with CONVERT_ON_UNLOCK "0" (vitest.config.js), so this one calls the
// Worker with production's "1" (wrangler.jsonc, pinned in
// test/unit/release-config.test.js).
import { describe, it, expect } from "vitest";
import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import worker from "../../src/index.js";
import { ORIGIN, createOtherUser, sessionCookieFor } from "../helpers.js";

/** GET /api/keys with the switch set as given. */
async function keys(/** @type {string} */ cookie, /** @type {string} */ convert) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`${ORIGIN}/api/keys`, { headers: { cookie } }), /** @type {Env} */ (/** @type {unknown} */ ({ ...env, CONVERT_ON_UNLOCK: convert })), ctx);
  await waitOnExecutionContext(ctx);
  return res.json();
}

describe("GET /api/keys's convert", () => {
  it("P3, P10, P21: tells a format 1 account to convert at unlock when the switch is on", async () => {
    const cookie = await sessionCookieFor(await createOtherUser());
    expect(await keys(cookie, "1")).toMatchObject({ format: 1, convert: true });
    expect(await keys(cookie, "0")).toMatchObject({ format: 1, convert: false });
  });
});
