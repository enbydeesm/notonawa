import { describe, it, expect } from "vitest";
import { needsConsent, allowedWithoutConsent } from "../../src/consent/parse.js";
import { CONSENT_VERSION } from "../../src/policy-version.js";

describe("needsConsent", () => {
  it("asks anyone who agreed to an older version, or none", () => {
    expect(needsConsent("2026-10-17T08:00:00Z", "2026-10-17T08:00:00Z")).toBe(false);
    expect(needsConsent("2026-11-01T00:00:00Z", "2026-10-17T08:00:00Z")).toBe(false);
    expect(needsConsent("2026-10-17T07:59:59Z", "2026-10-17T08:00:00Z")).toBe(true);
    expect(needsConsent(null, "2026-10-12-draft")).toBe(true);
  });

  it("orders the first, named draft before the dated versions", () => {
    expect(needsConsent("2026-10-12-draft", "2026-10-12-draft")).toBe(false);
    expect(needsConsent("2026-10-12-draft", "2026-10-17T08:00:00Z")).toBe(true);
    expect(needsConsent("2026-10-17T08:00:00Z", "2026-10-12-draft")).toBe(false);
  });
});

describe("allowedWithoutConsent", () => {
  it("P29: allows reading, agreeing, the account, keys and notices", () => {
    expect(allowedWithoutConsent("GET", "/api/ties/123")).toBe(true);
    expect(allowedWithoutConsent("POST", "/api/consent")).toBe(true);
    expect(allowedWithoutConsent("DELETE", "/api/account")).toBe(true);
    expect(allowedWithoutConsent("PUT", "/api/keys/passkeys/abc")).toBe(true);
    expect(allowedWithoutConsent("POST", "/api/encryption/seal")).toBe(true);
    expect(allowedWithoutConsent("POST", "/api/notices/n1/dismiss")).toBe(true);
  });

  it("blocks anything that adds to or changes the journal", () => {
    expect(allowedWithoutConsent("POST", "/api/ties")).toBe(false);
    expect(allowedWithoutConsent("PUT", "/api/people/1")).toBe(false);
    expect(allowedWithoutConsent("POST", "/api/data/import/items")).toBe(false);
    expect(allowedWithoutConsent("POST", "/api/accounts-lookalike")).toBe(false);
  });
});

describe("CONSENT_VERSION", () => {
  // Operator recovery (2026-12-02) changed what we can read, so everyone
  // agrees again: a later policy may raise it, never lower it.
  it("P27, P29: asks everyone who agreed before operator recovery to agree again", () => {
    expect(needsConsent("2026-12-02T23:17:51Z", CONSENT_VERSION)).toBe(true);
  });
});
