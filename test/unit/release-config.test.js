// The release switch (phase 7 of encrypting everything): production and dev
// make new accounts format 2 and convert format 1 accounts at their next
// unlock (wrangler.jsonc). The API tests pin both back to format 1 for the
// routes they test (vitest.config.js), so this is where the real values are
// checked.
import { describe, it, expect } from "vitest";
import wrangler from "../../wrangler.jsonc?raw";

// Whole-line comments only: the file has URLs with // in them (as
// scripts/ui/harness.mjs reads it).
const config = JSON.parse(wrangler.replace(/^\s*\/\/.*$/gm, ""));

describe("the release switch", () => {
  it("T15, T24, P3, P10, P21: makes new accounts format 2 and converts format 1 ones at unlock, in production and dev", () => {
    for (const vars of [config.vars, config.env.dev.vars]) {
      expect([vars.NEW_ACCOUNT_FORMAT, vars.CONVERT_ON_UNLOCK]).toEqual(["2", "1"]);
    }
  });
});

// What the threat model relies on in the deployed config. Wrangler applies
// the top-level observability to env.dev unless env.dev sets its own.
describe("the deployed config", () => {
  const envs = [["production", config], ["dev", config.env.dev]];

  it("T22, T26, P1, P2, P7: keeps no request logs in either environment", () => {
    expect(config.observability).toEqual({ enabled: false });
    expect(config.env.dev.observability?.enabled ?? false).toBe(false);
  });

  it("T3, T36, T56, P7: has the five rate limits in each environment, each counting a minute", () => {
    for (const [, env] of envs) {
      expect(env.ratelimits.map((/** @type {any} */ r) => r.name).sort())
        .toEqual(["AUTH_RATE_LIMIT", "LINK_RATE_LIMIT", "MAILBOX_RATE_LIMIT", "MARK_RATE_LIMIT", "SHARE_RATE_LIMIT"]);
      for (const r of env.ratelimits) expect(r.simple.period).toBe(60);
    }
  });

  it("T1: ties passkeys to each site's own domain", () => {
    expect([config.vars.RP_ID, config.vars.ORIGIN]).toEqual(["notonawa.app", "https://notonawa.app"]);
    expect([config.env.dev.vars.RP_ID, config.env.dev.vars.ORIGIN]).toEqual(["dev.notonawa.app", "https://dev.notonawa.app"]);
  });
});
