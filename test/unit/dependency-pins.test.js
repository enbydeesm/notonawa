// T19: the libraries that ship to the page or run the Worker are pinned to
// one exact version, so an update is always a change a person makes and
// reviews (with scripts/vendor.mjs --check keeping the copies in step).
import { describe, it, expect } from "vitest";
import pkg from "../../package.json";

const SHIPPED = ["@simplewebauthn/server", "@hpke/core", "@hpke/hybridkem-x-wing", "@mediabunny/aac-encoder", "mediabunny", "three", "uqr"];

describe("shipped dependencies", () => {
  it("T19: are pinned to exact versions", () => {
    /** @type {Record<string, string>} */
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const name of SHIPPED) expect(all[name], name).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
