// The identity key at unlock (public/js/store/v2/identity.js): two devices
// can both find none and both make one.
import { describe, it, expect, vi, beforeEach } from "vitest";

/** @type {Array<[string, string]>} */
const calls = [];
/** @type {{ stored: any, putStatus: number }} */
const server = { stored: null, putStatus: 200 };

vi.mock("../../public/js/api.js", async () => {
  class ApiError extends Error {
    constructor(/** @type {string} */ message, /** @type {number} */ status) {
      super(message);
      this.status = status;
    }
  }
  return {
    ApiError,
    api: async (/** @type {string} */ path, /** @type {any} */ options = {}) => {
      const method = options.method ?? "GET";
      calls.push([path, method]);
      if (method === "PUT") {
        if (server.putStatus === 409) throw new ApiError("Already set.", 409);
        server.stored = { public_key: options.body.public_key, sealed_seed: options.body.sealed_seed };
        return { ok: true };
      }
      if (!server.stored) throw new ApiError("None yet.", 404);
      return server.stored;
    },
  };
});

const vault = vi.hoisted(() => ({
  makeIdentity: vi.fn(async () => ({ publicKey: "mine", sealedSeed: "i1.mine" })),
  openIdentity: vi.fn(async () => null),
}));
vi.mock("../../public/js/vault.js", () => vault);

// A path in a variable: page code, which the tests' type check shouldn't follow.
const identityModule = "../../public/js/store/v2/identity.js";
const { ensureIdentity } = await import(identityModule);

beforeEach(() => {
  calls.length = 0;
  server.stored = null;
  server.putStatus = 200;
  vault.makeIdentity.mockClear();
  vault.openIdentity.mockClear();
});

describe("ensureIdentity", () => {
  it("makes and stores a key when the account has none", async () => {
    await ensureIdentity();
    expect(server.stored).toEqual({ public_key: "mine", sealed_seed: "i1.mine" });
    expect(vault.openIdentity).not.toHaveBeenCalled();
  });

  it("T41: opens the stored key when another device stored one first", async () => {
    server.putStatus = 409;
    vault.makeIdentity.mockImplementationOnce(async () => {
      // The other device wins between our read and our write.
      server.stored = { public_key: "theirs", sealed_seed: "i1.theirs" };
      return { publicKey: "mine", sealedSeed: "i1.mine" };
    });
    await ensureIdentity();
    expect(vault.openIdentity).toHaveBeenCalledWith({ publicKey: "theirs", sealedSeed: "i1.theirs" });
    expect(server.stored.public_key).toBe("theirs");
  });

  it("makes nothing when the account has a key", async () => {
    server.stored = { public_key: "theirs", sealed_seed: "i1.theirs" };
    await ensureIdentity();
    expect(vault.makeIdentity).not.toHaveBeenCalled();
    expect(calls).toEqual([["/api/identity", "GET"]]);
  });
});
