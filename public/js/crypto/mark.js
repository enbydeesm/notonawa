// The mark log: what a mark on a shared photo points to (mark-embed.js puts
// the mark in the photo). Pure apart from WebCrypto and the HPKE library
// (through identity.js).
//
// A device that opens a shared photo picks a random 64-bit mark id, puts it
// in the photo, and sends the server the record below, sealed to the
// site's mark key. The record says which account opened which share's
// file. The server keeps it next to the mark id, with no owner, so the
// server cannot read who opened what. The private key stays offline with
// the operator (scripts/escrow-keys.mjs --purpose mark). With a photo that
// someone passed on, the operator reads the mark id from it
// (scripts/mark-open.mjs) and opens its record.
//
// Format: "w1.<key id>.<base64url sealed>". The key id is the SHA-256 of
// the public key. The sealed part is HPKE (identity.js's sealTo) of the
// record as JSON padded to RECORD_BYTES, bound to
//
//   notonawa|mark|v1|<mark id>|<key id>
//
// so the server cannot move a record to another mark id.

import { sealTo, openWith, PUBLIC_KEY_BYTES, ENC_BYTES } from "./identity.js";
import { toBase64url, fromBase64url } from "./keys.js";
import { CantOpen } from "./fields.js";
import { escrowKeyId, escrowKeyFor, KEY_ID_CHARS } from "./escrow.js";
import { MARK_KEYS } from "./mark-key.js";
import { ID_BYTES } from "./mark-embed.js";

/** The record's JSON is padded with spaces to this size, so all have one length. */
const RECORD_BYTES = 256;
/** The sealed part's length in base64url: encapsulated key, record, tag. */
export const SEALED_CHARS = Math.ceil(((ENC_BYTES + RECORD_BYTES + 16) * 4) / 3);

/**
 * What a mark points to. identity: the SHA-256 of the account's identity
 * public key (format 2), in hex, or null.
 * @typedef {{ v: 1, user: string, identity: string | null, share: string, file: string, at: string }} MarkRecord
 */

/** @typedef {import("./escrow.js").EscrowKey} MarkKey */

/**
 * The mark key for a site, or null where photos get no mark.
 * @param {string} hostname
 * @returns {MarkKey | null}
 */
export function markKeyFor(hostname) {
  return escrowKeyFor(hostname, MARK_KEYS);
}

/** @returns {Uint8Array<ArrayBuffer>} */
export function newMarkId() {
  return crypto.getRandomValues(new Uint8Array(ID_BYTES));
}

/** @param {Uint8Array} bytes */
export function markIdHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * @param {string} markId hex
 * @param {string} keyId
 */
export function markData(markId, keyId) {
  return `notonawa|mark|v1|${markId}|${keyId}`;
}

/**
 * Seals a mark's record to the mark key.
 * @param {string} markId hex
 * @param {Omit<MarkRecord, "v">} record
 * @param {MarkKey} key
 * @returns {Promise<string>}
 */
export async function sealMarkRecord(markId, record, key) {
  if (!/^[0-9a-f]{16}$/.test(markId) || key.publicKey.length !== PUBLIC_KEY_BYTES) throw new Error("Cannot seal that.");
  if (await escrowKeyId(key.publicKey) !== key.id) throw new Error("That mark key's id does not match it.");
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, ...record }));
  if (json.length > RECORD_BYTES) throw new Error("That mark record is too long.");
  const padded = new Uint8Array(RECORD_BYTES).fill(0x20);
  padded.set(json);
  return `w1.${key.id}.${toBase64url(await sealTo(key.publicKey, padded, markData(markId, key.id)))}`;
}

/**
 * Whether a value has a sealed record's shape (the server's check).
 * @param {unknown} sealed
 */
export function isSealedMark(sealed) {
  const parts = typeof sealed === "string" ? sealed.split(".") : [];
  return parts.length === 3 && parts[0] === "w1" && parts[1].length === KEY_ID_CHARS && parts[2].length === SEALED_CHARS
    && /^[A-Za-z0-9_-]+$/.test(parts[1] + parts[2]);
}

/**
 * Opens a mark's record with the operator's seed (scripts only). Throws
 * CantOpen if it is not this mark id's, or not sealed to this seed's key.
 * @param {unknown} sealed
 * @param {string} markId hex
 * @param {Uint8Array} seed
 * @returns {Promise<MarkRecord>}
 */
export async function openMarkRecord(sealed, markId, seed) {
  if (!isSealedMark(sealed)) throw new CantOpen();
  const [, keyId, body] = String(sealed).split(".");
  const raw = await openWith(seed, fromBase64url(body), markData(markId, keyId));
  return JSON.parse(new TextDecoder().decode(raw).trimEnd());
}

/**
 * The photo's type from its first bytes: WebP, or else JPEG.
 * @param {Uint8Array} head
 * @returns {"image/webp" | "image/jpeg"}
 */
export function photoType(head) {
  const text = String.fromCharCode(...head.subarray(0, 12));
  return text.startsWith("RIFF") && text.slice(8, 12) === "WEBP" ? "image/webp" : "image/jpeg";
}
