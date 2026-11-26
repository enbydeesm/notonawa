// The account's identity key (format 2, src/identity/): made once, by
// whichever device finds none first. Used by the journal at every unlock
// and by conversion.

import * as vault from "../../vault.js";
import { api, ApiError } from "../../api.js";

/**
 * Makes the account's identity key if it has none yet (PUT /api/identity,
 * set once). Two devices can both find none: the server keeps the first
 * (409 for the other), and the one that lost opens the stored key, so its
 * Worker doesn't hold the one it just made.
 */
export async function ensureIdentity() {
  try {
    await api("/api/identity");
    return;
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 404) throw err;
  }
  const { publicKey, sealedSeed } = await vault.makeIdentity();
  try {
    await api("/api/identity", { method: "PUT", body: { public_key: publicKey, sealed_seed: sealedSeed } });
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 409) throw err;
    const stored = await api("/api/identity");
    await vault.openIdentity({ publicKey: stored.public_key, sealedSeed: stored.sealed_seed });
  }
}
