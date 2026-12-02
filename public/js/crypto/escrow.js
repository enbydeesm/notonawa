// Operator recovery (key escrow): the data key sealed to the operator's
// escrow public key. With it, the operator can make a recovery wrap for a
// new code when someone loses every passkey and their recovery code. Pure
// apart from WebCrypto and the HPKE library (through identity.js).
//
// The private key (an X-Wing seed) stays offline with the operator
// (scripts/escrow-keys.mjs). Neither the Worker nor Cloudflare has it, so
// the server stores the escrow but cannot open it. The operator can: that
// is the point, and the threat model's T47 to T54 are its cost.
//
// The public keys are fixed in the app's code (escrow-key.js), one per
// site, and the crypto Worker picks its own by its hostname. Neither the
// page nor the server can name the key that a data key is sealed to.
//
// Format: "x1.<key id>.<base64url sealed>". The key id is the SHA-256 of
// the public key. The sealed part is HPKE (identity.js's sealTo), bound to
//
//   notonawa|escrow|v1|<user id>|<key id>
//
// so the server cannot pass one account's escrow off as another's.

import { sealTo, openWith, PUBLIC_KEY_BYTES } from "./identity.js";
import { toBase64url, fromBase64url } from "./keys.js";
import { CantOpen } from "./fields.js";
import { ESCROW_KEYS } from "./escrow-key.js";

const KEY_BYTES = 32;
/** The sealed part's length in base64url: 1,120 encapsulated, 32 key, 16 tag. */
export const SEALED_CHARS = 1558;
/** A key id's length in base64url (a SHA-256). */
export const KEY_ID_CHARS = 43;

/** @typedef {{ id: string, publicKey: Uint8Array<ArrayBuffer> }} EscrowKey */

/**
 * @param {string} userId
 * @param {string} keyId
 */
export function escrowData(userId, keyId) {
  return `notonawa|escrow|v1|${userId}|${keyId}`;
}

/**
 * @param {Uint8Array} publicKey
 * @returns {Promise<string>}
 */
export async function escrowKeyId(publicKey) {
  return toBase64url(await crypto.subtle.digest("SHA-256", new Uint8Array(publicKey)));
}

/**
 * The escrow key for a site, or null where operator recovery is not set up.
 * @param {string} hostname
 * @param {Record<string, { id: string, publicKey: string } | null>} [keys]
 * @returns {EscrowKey | null}
 */
export function escrowKeyFor(hostname, keys = ESCROW_KEYS) {
  const entry = Object.hasOwn(keys, hostname) ? keys[hostname] : null;
  return entry ? { id: entry.id, publicKey: fromBase64url(entry.publicKey) } : null;
}

/**
 * Seals the data key's bytes to the escrow key.
 * @param {Uint8Array} rawKey the data key, 32 bytes
 * @param {string} userId
 * @param {EscrowKey} key
 * @returns {Promise<string>}
 */
export async function sealEscrow(rawKey, userId, key) {
  if (rawKey.length !== KEY_BYTES || key.publicKey.length !== PUBLIC_KEY_BYTES) throw new Error("Cannot seal that.");
  if (await escrowKeyId(key.publicKey) !== key.id) throw new Error("That escrow key's id does not match it.");
  return `x1.${key.id}.${toBase64url(await sealTo(key.publicKey, rawKey, escrowData(userId, key.id)))}`;
}

/**
 * The key id that an escrow was sealed to, or null for anything else.
 * @param {unknown} sealed
 * @returns {string | null}
 */
export function escrowKeyIdOf(sealed) {
  const parts = typeof sealed === "string" ? sealed.split(".") : [];
  return parts.length === 3 && parts[0] === "x1" && parts[1].length === KEY_ID_CHARS ? parts[1] : null;
}

/**
 * Opens an escrow with the operator's seed (scripts only). Throws CantOpen
 * if it is not this user's, or not sealed to this seed's key.
 * @param {unknown} sealed
 * @param {string} userId
 * @param {Uint8Array} seed
 * @returns {Promise<Uint8Array<ArrayBuffer>>} the data key's bytes
 */
export async function openEscrow(sealed, userId, seed) {
  const keyId = escrowKeyIdOf(sealed);
  if (!keyId) throw new CantOpen();
  const raw = await openWith(seed, fromBase64url(String(sealed).split(".")[2]), escrowData(userId, keyId));
  if (raw.length !== KEY_BYTES) throw new CantOpen();
  return raw;
}
