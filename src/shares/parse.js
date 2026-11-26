// Shares: limits, request parsing and where their files go. Pure, so it's
// easy to test.
//
// A share is a sealed copy of a profile, tie, plan or workshop. The browser
// seals it with a key that's only in the link (public/js/crypto/share.js),
// so we store and hand back bytes we can't open. See considerations.md,
// "Sharing between accounts".

import { BadInput } from "../http.js";
import { encryptedText, toFlag } from "../parse.js";
import {
  MAX_ACCOUNT_BYTES, MAX_OBJECT_BYTES, MAX_VIDEO_BYTES, MAX_PER_ITEM, MAX_VIDEOS_PER_ITEM, KINDS, parseMediaId,
} from "../media/parse.js";

export const SHARE_KINDS = /** @type {const} */ (["profile", "tie", "plan", "workshop"]);

/**
 * How long a share lasts, as the page offers it, and the SQLite modifier
 * that adds it to now (null: until it's revoked). Only these fixed
 * modifiers reach SQL.
 */
export const EXPIRY = /** @type {const} */ ({
  "10m": "+10 minutes", "1h": "+1 hour", "1d": "+1 day", "7d": "+7 days", "30d": "+30 days", never: null,
});

/** The most times a share can be opened, when it's limited at all. */
export const MAX_USES = 100;
/** The largest sealed snapshot (its text, drawings and poses; photos are separate files). */
export const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;
/** Shares an account can have live at once. */
export const MAX_LIVE_SHARES = 50;
/** A sealed label (a label is short; sealing adds a third and more). */
export const MAX_SEALED_LABEL = 1000;
/** Photos and videos a share can carry: as many as one item can have. */
export const MAX_SHARE_FILES = MAX_PER_ITEM;
/**
 * How long a share with photos is kept after it ends (used up or
 * expired), so whoever opened it can still fetch them. As SQLite
 * modifiers, so they can go into SQL.
 */
export const FILES_GRACE = "-1 hour";
/** How long a share whose files never all arrived is kept. */
export const UNFINISHED_GRACE = "-1 day";
// A 12-byte IV and a 16-byte tag: anything shorter can't be sealed.
const MIN_SNAPSHOT_BYTES = 28;

// 16 random bytes, base64url, made in the browser (crypto/share.js).
const SHARE_ID = /^[A-Za-z0-9_-]{22}$/;
const BASE64URL = /^[A-Za-z0-9_-]*$/;

/** @typedef {typeof SHARE_KINDS[number]} ShareKind */

/**
 * @typedef {{
 *   id: string, kind: ShareKind, label: string | null, linkKey: string,
 *   expires: string | null, maxUses: number | null, snapshot: Uint8Array, connect: 0 | 1, files: number,
 * }} NewShare
 */

/**
 * @param {unknown} value
 * @returns {string}
 */
export function parseShareId(value) {
  if (typeof value !== "string" || !SHARE_ID.test(value)) throw new BadInput("That isn't a share id.");
  return value;
}

/**
 * A new share: POST /api/shares with { id, kind, label, link_key, expires,
 * max_uses, snapshot, connect, files } (the snapshot sealed, as base64url;
 * the label and link key sealed with the owner's data key; connect: a
 * profile invite that offers to connect our accounts; files: how many
 * photos and videos will be uploaded with it, 0 if none).
 * @param {Record<string, any>} body
 * @returns {NewShare}
 */
export function parseNewShare(body) {
  const id = parseShareId(body.id);
  if (!SHARE_KINDS.includes(body.kind)) throw new BadInput("Only a profile, tie, plan or workshop can be shared.");
  if (!Object.hasOwn(EXPIRY, body.expires)) throw new BadInput("Choose how long the share lasts.");
  const maxUses = body.max_uses ?? null;
  if (maxUses !== null && !(Number.isInteger(maxUses) && maxUses >= 1 && maxUses <= MAX_USES)) {
    throw new BadInput(`A share can be opened between 1 and ${MAX_USES} times, or any number.`);
  }
  const connect = toFlag(body.connect);
  if (connect && body.kind !== "profile") throw new BadInput("Only a profile invite can offer to connect accounts.");
  // Anyone else holding a code for many could connect too (threat-model.md, T39).
  if (connect && maxUses !== 1) throw new BadInput("An invite that connects accounts is for one person only.");
  const files = body.files ?? 0;
  if (!(Number.isInteger(files) && files >= 0 && files <= MAX_SHARE_FILES)) {
    throw new BadInput(`A share can have at most ${MAX_SHARE_FILES} photos and videos.`);
  }
  if (files > 0 && body.kind === "profile") throw new BadInput("A profile invite can't have photos.");
  return {
    id, kind: body.kind, label: parseLabel(body.label), linkKey: parseLinkKey(body.link_key),
    expires: EXPIRY[/** @type {keyof typeof EXPIRY} */ (body.expires)], maxUses, snapshot: parseSnapshot(body.snapshot), connect, files,
  };
}

/**
 * The sender's name for a share: sealed in the browser, or empty.
 * @param {unknown} value
 * @returns {string | null}
 */
function parseLabel(value) {
  let label;
  try {
    label = encryptedText(value);
  } catch {
    throw new BadInput("Couldn't share: its name wasn't encrypted. Reload the page and try again.");
  }
  if (label !== null && label.length > MAX_SEALED_LABEL) throw new BadInput("That name is too long.");
  return label;
}

/**
 * The link's key, sealed in the browser so its owner can show the code
 * again. Required: every share keeps one.
 * @param {unknown} value
 * @returns {string}
 */
function parseLinkKey(value) {
  let key;
  try {
    key = encryptedText(value);
  } catch {
    key = null;
  }
  if (key === null || key.length > MAX_SEALED_LABEL) {
    throw new BadInput("Couldn't share: its key wasn't encrypted. Reload the page and try again.");
  }
  return key;
}

/**
 * @param {unknown} value base64url
 * @returns {Uint8Array}
 */
function parseSnapshot(value) {
  // Checked before decoding, so nothing too big is decoded.
  if (typeof value !== "string" || !BASE64URL.test(value) || value.length > Math.ceil(MAX_SNAPSHOT_BYTES * 4 / 3)) {
    throw new BadInput("Couldn't share: it's too big, or didn't arrive whole.");
  }
  let bytes;
  try {
    bytes = Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  } catch {
    throw new BadInput("Couldn't share: it's too big, or didn't arrive whole.");
  }
  if (bytes.length < MIN_SNAPSHOT_BYTES || bytes.length > MAX_SNAPSHOT_BYTES) {
    throw new BadInput("Couldn't share: it's too big, or didn't arrive whole.");
  }
  return bytes;
}

/**
 * @typedef {{ id: string, kind: typeof KINDS[number], thumbBytes: number, bytes: number }} ShareFile
 */

/**
 * A photo or video for a share: PUT /api/shares/:id/files/:fileId?kind=…&thumb_bytes=…
 * with the object (sealed with the link's key) as the body. Sized as my
 * own photos and videos are, as it's one of them sealed again.
 * @param {string} fileId from the path
 * @param {URLSearchParams} params
 * @param {string | null} contentLength the request's Content-Length
 * @returns {ShareFile}
 */
export function parseShareFile(fileId, params, contentLength) {
  const kind = params.get("kind");
  if (!KINDS.includes(/** @type {any} */ (kind))) throw new BadInput("Only photos and videos can be shared.");
  const bytes = Number(contentLength);
  if (contentLength === null || !Number.isInteger(bytes) || bytes <= 0) {
    throw new BadInput(`Couldn't upload: the ${kind}'s size wasn't sent.`);
  }
  if (bytes > (kind === "video" ? MAX_VIDEO_BYTES : MAX_OBJECT_BYTES)) throw new BadInput(`That ${kind} is too big to share.`);
  const thumbBytes = Number(params.get("thumb_bytes"));
  if (!Number.isInteger(thumbBytes) || thumbBytes <= 0 || thumbBytes >= bytes) {
    throw new BadInput("Couldn't upload: the thumbnail's size is wrong.");
  }
  return { id: parseMediaId(fileId), kind: /** @type {ShareFile["kind"]} */ (kind), thumbBytes, bytes };
}

/**
 * Why a file can't be added to a share, or null if it can.
 * @param {{ files: number, stored: number, videos: number }} share the files it said it has, and has so far
 * @param {ShareFile["kind"]} kind
 * @returns {string | null}
 */
export function shareFileProblem({ files, stored, videos }, kind) {
  if (stored >= files) return "That share has all its photos already.";
  if (kind === "video" && videos >= MAX_VIDEOS_PER_ITEM) return `A share can have at most ${MAX_VIDEOS_PER_ITEM} videos.`;
  return null;
}

/**
 * Which part of a share's file to fetch: POST /api/shares/files with
 * { id, file, part }.
 * @param {Record<string, any>} body
 * @returns {{ id: string, file: string, part: "thumb" | "full" }}
 */
export function parseFileRequest(body) {
  if (body.part !== "thumb" && body.part !== "full") throw new BadInput("Say which part: thumb or full.");
  return { id: parseShareId(body.id), file: parseMediaId(body.file), part: body.part };
}

/**
 * Why a new share can't be kept, or null if it can.
 * @param {{ live: number, accountBytes: number }} used the account's live shares, and its bytes in R2
 * @param {number} bytes the new share's
 * @returns {string | null}
 */
export function shareProblem({ live, accountBytes }, bytes) {
  if (live >= MAX_LIVE_SHARES) return `You can have at most ${MAX_LIVE_SHARES} shares at once. Revoke some to share more.`;
  if (accountBytes + bytes > MAX_ACCOUNT_BYTES) return "Your photos, videos and shares have filled your 1 GB. Delete some to make room.";
  return null;
}

/**
 * Bytes as base64url, as the page sends and reads them.
 * @param {ArrayBuffer | Uint8Array} data
 * @returns {string}
 */
export function toBase64url(data) {
  const bytes = new Uint8Array(data);
  let binary = "";
  // In pieces: a 2 MB spread into fromCharCode would overflow the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// R2 keys. A share's files sit in its owner's folder, beside their photos
// ("<owner id>/<photo id>"), so deleting an account's files takes its
// shares' too.

/**
 * @param {string} ownerId
 * @param {string} shareId
 */
export const sharePrefix = (ownerId, shareId) => `${ownerId}/shares/${shareId}/`;

/**
 * @param {string} ownerId
 * @param {string} shareId
 */
export const snapshotKey = (ownerId, shareId) => `${sharePrefix(ownerId, shareId)}snapshot`;

/**
 * One of a share's photos or videos.
 * @param {string} ownerId
 * @param {string} shareId
 * @param {string} fileId
 */
export const fileKey = (ownerId, shareId, fileId) => `${sharePrefix(ownerId, shareId)}${fileId}`;

/**
 * Which share an R2 key belongs to, or null if it isn't a share's.
 * @param {string} key
 * @returns {{ ownerId: string, shareId: string } | null}
 */
export function shareOfKey(key) {
  const match = key.match(/^([^/]+)\/shares\/([^/]+)\/[^/]+$/);
  return match ? { ownerId: match[1], shareId: match[2] } : null;
}
