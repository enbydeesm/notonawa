// Codes people type, in groups of 4: invite codes (and recovery codes made
// before 2026-11) in Crockford base32 (no I, L, O or U), easy to read out
// and type; recovery codes in base58 (recovery.js), shorter for their 256
// bits but case-sensitive. Pure,
// and shared by the pages and scripts/. src/auth/parse.js has its own copy of
// normaliseCode for the Worker; keep the two the same.

const BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * A new random code, e.g. 10 bytes -> "7K2M-9QXA-…" (16 characters).
 * @param {number} bytes a multiple of 5
 */
export function newCode(bytes) {
  return formatCode(base32(crypto.getRandomValues(new Uint8Array(bytes))));
}

/**
 * @param {Uint8Array} bytes
 */
export function base32(bytes) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out;
}

export const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/**
 * Bytes as base58 (Bitcoin's alphabet: no 0, O, I or l), left-padded with
 * "1" (its zero) to a fixed length, so every code is as long.
 * @param {Uint8Array} bytes
 * @param {number} length enough for the bytes (58^length >= 256^bytes)
 */
export function base58(bytes, length) {
  let n = 0n;
  for (const byte of bytes) n = (n << 8n) | BigInt(byte);
  let out = "";
  for (; n > 0n; n /= 58n) out = BASE58[Number(n % 58n)] + out;
  if (out.length > length) throw new RangeError("base58: too many bytes for the length");
  return out.padStart(length, "1");
}

/** @param {string} code canonical, e.g. "7K2M9QXA" -> "7K2M-9QXA" */
export function formatCode(code) {
  return code.match(/.{1,4}/g)?.join("-") ?? "";
}

/**
 * Makes a typed code canonical: capitals, no spaces or dashes, and the
 * look-alike letters read as the digits they're mistaken for. null if it has
 * anything else in it.
 * @param {unknown} value
 * @returns {string | null}
 */
export function normaliseCode(value) {
  if (typeof value !== "string") return null;
  const code = value.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (!code || [...code].some((c) => !BASE32.includes(c))) return null;
  return code;
}
