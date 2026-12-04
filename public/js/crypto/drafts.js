// The forms left open when the journal locked itself, sealed with the data
// key so they can open again at the next unlock (form-drafts.js). Pure,
// apart from WebCrypto.
//
// Bound to the account and to being a draft, so nothing else sealed with
// the key (a note, a record) opens as one, and a draft opens as nothing
// else: opening one only ever gives back what the page itself sealed.
// Kept in the page's memory only, never stored.

import { toBase64url, fromBase64url } from "./keys.js";

/** The most a draft can hold (a pose with many ropes is the biggest). */
export const MAX_DRAFT_LENGTH = 20_000_000;
const FORMAT = /^d1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/;

/** @param {string} userId */
function binding(userId) {
  return /** @type {Uint8Array<ArrayBuffer>} */ (new TextEncoder().encode(`notonawa|draft|v1|${userId}`));
}

/**
 * Seals the drafts (anything JSON can hold).
 * @param {CryptoKey} key
 * @param {string} userId
 * @param {unknown} drafts
 * @returns {Promise<string>}
 */
export async function sealDraft(key, userId, drafts) {
  const plain = new TextEncoder().encode(JSON.stringify(drafts));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: binding(userId) }, key, plain);
  const value = `d1.${toBase64url(iv)}.${toBase64url(sealed)}`;
  if (value.length > MAX_DRAFT_LENGTH) throw new Error("Too much to keep.");
  return value;
}

/**
 * Opens drafts sealed by sealDraft. Throws if they won't open.
 * @param {CryptoKey} key
 * @param {string} userId
 * @param {string} sealed
 * @returns {Promise<unknown>}
 */
export async function openDraft(key, userId, sealed) {
  if (typeof sealed !== "string" || !FORMAT.test(sealed)) throw new Error("Not a draft.");
  const [, iv, body] = sealed.split(".");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64url(iv), additionalData: binding(userId) }, key, fromBase64url(body)
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
