// Sealing the daily backups so only the holder of the backup private key can
// open them: not the Worker that makes them, and not anyone who gets into
// Cloudflare. Each backup is sealed with HPKE to the backup public key, an
// X-Wing key (ML-KEM-768 and X25519, through public/js/crypto/identity.js,
// as escrows are), so a future quantum computer cannot open a backup that
// someone copies today. RSA-OAEP, which backups used before, can be broken
// by one. WebCrypto and hpke-js only, so the Worker and the scripts (Node)
// share it.
//
// File: "NNB2" | key id (32 bytes: the SHA-256 of the public key) |
// sealTo's output (the encapsulated secret, then the ciphertext and its
// tag). The seal is bound to
//
//   notonawa|backup|v2|<key id, base64url>
//
// The older "NNB1" backups (RSA-OAEP) open with scripts/backup-lib.mjs's
// openOldBackup.

import { newIdentity, sealTo, openWith, PUBLIC_KEY_BYTES, ENC_BYTES } from "../../public/js/crypto/identity.js";
import { toBase64url, fromBase64url } from "../../public/js/crypto/keys.js";

const MAGIC = new TextEncoder().encode("NNB2");
const KEY_ID_BYTES = 32;
const HEADER = MAGIC.length + KEY_ID_BYTES;

/** @typedef {{ id: Uint8Array<ArrayBuffer>, publicKey: Uint8Array<ArrayBuffer> }} BackupKey */

/** @param {Uint8Array} keyId */
function backupData(keyId) {
  return `notonawa|backup|v2|${toBase64url(keyId)}`;
}

/** @param {Uint8Array} file */
function hasMagic(file, magic = MAGIC) {
  return file.length >= magic.length && magic.every((b, i) => file[i] === b);
}

/**
 * A new backup key pair (scripts/backup-keys.mjs): the X-Wing seed, which
 * stays offline, and the public key, as BACKUP_PUBLIC_KEY's text.
 * @returns {Promise<{ seed: Uint8Array<ArrayBuffer>, publicKey: string }>}
 */
export async function newBackupKeys() {
  const { seed, publicKey } = await newIdentity();
  return { seed, publicKey: toBase64url(publicKey) };
}

/**
 * @param {string} text the public key (wrangler.jsonc's BACKUP_PUBLIC_KEY), base64url
 * @returns {Promise<BackupKey>}
 */
export async function importPublicKey(text) {
  if (text.trim().startsWith("{")) {
    throw new Error("BACKUP_PUBLIC_KEY is an old RSA key: make an X-Wing one with scripts/backup-keys.mjs.");
  }
  const publicKey = /^[A-Za-z0-9_-]+$/.test(text) ? fromBase64url(text) : new Uint8Array();
  if (publicKey.length !== PUBLIC_KEY_BYTES) throw new Error("BACKUP_PUBLIC_KEY should be an X-Wing public key.");
  return { id: new Uint8Array(await crypto.subtle.digest("SHA-256", publicKey)), publicKey };
}

/**
 * @param {Uint8Array} plaintext
 * @param {BackupKey} key
 * @returns {Promise<Uint8Array>}
 */
export async function sealBackup(plaintext, key) {
  const sealed = await sealTo(key.publicKey, plaintext, backupData(key.id));
  const out = new Uint8Array(HEADER + sealed.length);
  out.set(MAGIC, 0);
  out.set(key.id, MAGIC.length);
  out.set(sealed, HEADER);
  return out;
}

/**
 * Whether a file is an older NNB1 backup, sealed with RSA-OAEP.
 * @param {Uint8Array} file
 */
export function isOldBackup(file) {
  return hasMagic(file, new TextEncoder().encode("NNB1"));
}

/**
 * @param {Uint8Array} file
 * @param {Uint8Array} seed the backup private key
 * @returns {Promise<Uint8Array>}
 */
export async function openBackup(file, seed) {
  file = new Uint8Array(file);
  if (!hasMagic(file)) throw new Error("This isn't a nōtonawa daily backup.");
  if (file.length < HEADER + ENC_BYTES + 16) throw new Error("Couldn't open it: the file is damaged.");
  try {
    return await openWith(seed, file.subarray(HEADER), backupData(file.subarray(MAGIC.length, HEADER)));
  } catch {
    throw new Error("Couldn't open it: wrong key, or the file is damaged.");
  }
}
