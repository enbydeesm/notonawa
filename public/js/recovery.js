// Recovery codes. The browser makes one and shows it to the user once; the
// code itself is never sent anywhere. The server gets a login secret derived
// from it (HKDF) and keeps only a hash of that. A different derivation of
// the code (crypto/keys.js) unlocks the user's encryption key, and the
// login secret can't be turned into that.
// Pure apart from WebCrypto, and shared with scripts/recovery-code.mjs.

import { BASE58, base58, formatCode, normaliseCode } from "./codes.js";

// 32 random bytes = 256 bits, in base58 (case-sensitive): 44 characters.
export const RECOVERY_CODE_LENGTH = 44;
// Codes made before, 20 random bytes = 160 bits in Crockford base32, still
// work: they're their owners' only way back in.
const OLD_CODE_LENGTH = 32;

export function newRecoveryCode() {
  return formatCode(base58(crypto.getRandomValues(new Uint8Array(32)), RECOVERY_CODE_LENGTH));
}

/**
 * @param {unknown} typed
 * @returns {string | null} the canonical code, or null if it can't be one
 */
export function readRecoveryCode(typed) {
  if (typeof typed !== "string") return null;
  const code = typed.replace(/[\s-]/g, "");
  if (code.length === RECOVERY_CODE_LENGTH) return [...code].every((c) => BASE58.includes(c)) ? code : null;
  const old = normaliseCode(code);
  return old && old.length === OLD_CODE_LENGTH ? old : null;
}

/**
 * The login secret for a recovery code, as sent to the server: 32 bytes,
 * base64url.
 * @param {string} code canonical (see readRecoveryCode)
 * @returns {Promise<string>}
 */
export async function loginSecret(code) {
  const encode = (/** @type {string} */ text) => new TextEncoder().encode(text);
  const key = await crypto.subtle.importKey("raw", encode(code), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: encode("notonawa recovery"), info: encode("login") },
    key,
    256
  );
  let binary = "";
  for (const b of new Uint8Array(bits)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
