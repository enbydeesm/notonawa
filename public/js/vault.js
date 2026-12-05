// The page's side of the crypto Worker (crypto-worker.js), which holds the
// unlocked encryption key. The page never has the key: it asks the Worker
// to unlock, to wrap the key for a new secret (with proof), and later (step
// 5) for the results it displays. Locking ends the Worker, which drops the
// key and everything it decrypted.
//
// PRF output is transferred to the Worker, not copied, so the page's buffer
// is emptied as it goes.

const WORKER_URL = "/js/crypto-worker.js";

// The CSP's Trusted Types rules only let a script URL through a named
// policy (trusted-types crypto-worker in public/_headers); this one allows
// just the crypto Worker. Browsers without Trusted Types take the plain URL.
/** @type {any} */
const trustedTypes = /** @type {any} */ (globalThis).trustedTypes;
const policy = trustedTypes?.createPolicy("crypto-worker", {
  createScriptURL: (/** @type {string} */ url) => {
    if (url !== WORKER_URL) throw new TypeError(`Not the crypto Worker: ${url}`);
    return url;
  },
});

/** @typedef {import("./crypto/keys.js").Wrap} Wrap */
/** @typedef {import("./crypto/vault-core.js").Secret} Secret */

/** @type {Worker | null} */
let worker = null;
let unlocked = false;
let nextId = 0;
/** @type {Map<number, { resolve: (value: any) => void, reject: (err: Error) => void, onProgress?: (fraction: number) => void }>} */
const waiting = new Map();
/** @type {Set<() => void>} */
const lockListeners = new Set();
/** @type {Set<() => void>} */
const wipers = new Set();

/** A secret didn't unlock (the Worker said "wrong-secret"). */
export class WrongSecret extends Error {
  constructor() {
    super("That doesn't unlock your journal.");
    this.name = "WrongSecret";
  }
}

/** Something of mine that won't decrypt (the Worker said "cant-open"). */
export class CantOpen extends Error {
  constructor() {
    super("This can't be decrypted.");
    this.name = "CantOpen";
  }
}

function start() {
  if (worker) return worker;
  const url = policy ? policy.createScriptURL(WORKER_URL) : WORKER_URL;
  const started = new Worker(url, { type: "module" });
  started.addEventListener("message", (event) => {
    const { id, result, error, progress } = event.data;
    const call = waiting.get(id);
    if (!call) return;
    if (progress !== undefined) return call.onProgress?.(progress);
    waiting.delete(id);
    if (error === undefined) call.resolve(result);
    else call.reject(error === "wrong-secret" ? new WrongSecret()
      : error === "too-long" ? new Error("That's too long to save. Shorten the notes, please.")
      : error === "cant-open" ? new CantOpen() : new Error(error));
  });
  started.addEventListener("error", () => fail(new Error("The encryption part of the app stopped. Reload the page.")));
  worker = started;
  return started;
}

/** @param {Error} err */
function fail(err) {
  for (const call of waiting.values()) call.reject(err);
  waiting.clear();
}

/**
 * @param {string} op
 * @param {unknown} args
 * @param {Transferable[]} transfer buffers to hand over (PRF output)
 * @param {(fraction: number) => void} [onProgress] how far a long operation is
 * @returns {Promise<any>}
 */
function call(op, args, transfer = [], onProgress = undefined) {
  const target = start();
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject, onProgress });
    target.postMessage({ id, op, args }, transfer);
  });
}

/** @param {Secret} secret */
const buffersIn = (secret) => ("prf" in secret ? [secret.prf] : []);

/** Whether the journal is unlocked in this tab. */
export function isUnlocked() {
  return unlocked;
}

/**
 * Makes the account's first key (or a new one), wrapped for the recovery
 * code and, if given, the passkey's PRF output. Unlocked afterwards. With
 * escrow, also the key sealed to this site's escrow key, if it has one.
 * @param {{ userId: string, code: string, prf: ArrayBuffer | null, escrow?: boolean }} args code canonical
 * @returns {Promise<{ recovery: Wrap, passkey: Wrap | null, escrow: string | null }>}
 */
export async function setup(args) {
  const wraps = await call("setup", args, args.prf ? [args.prf] : []);
  unlocked = true;
  return wraps;
}

/**
 * @param {{ userId: string, wrap: Wrap, secret: Secret }} args
 * @throws {WrongSecret}
 */
export async function unlock(args) {
  await call("unlock", args, buffersIn(args.secret));
  unlocked = true;
}

/**
 * Wraps the key for a new secret, given proof (an existing wrap and its
 * secret, given just now). Unlocks too, if it wasn't.
 * @param {{ userId: string, proof: { wrap: Wrap, secret: Secret }, add: { kind: "passkey" | "recovery", secret: Secret } }} args
 * @returns {Promise<Wrap>}
 * @throws {WrongSecret}
 */
export async function addWrap(args) {
  const wrap = await call("addWrap", args, [...buffersIn(args.proof.secret), ...buffersIn(args.add.secret)]);
  unlocked = true;
  return wrap;
}

/**
 * The key sealed to this site's operator escrow key, given proof (as
 * addWrap).
 * @param {{ userId: string, proof: { wrap: Wrap, secret: Secret } }} args
 * @returns {Promise<string>}
 * @throws {WrongSecret}
 */
export function escrow(args) {
  return call("escrow", args, buffersIn(args.proof.secret));
}

/**
 * Signing in on a new device (src/link/), on the new device: a throwaway
 * key pair, its private half kept in the Worker.
 * @returns {Promise<{ publicKey: string, keyHash: string }>}
 */
export function linkStart() {
  return call("linkStart", {});
}

/**
 * On the device approving it: the data key sealed to the new device's
 * public key, given proof (as addWrap).
 * @param {{ userId: string, requestId: string, publicKey: string, keyHash: string, proof: { wrap: Wrap, secret: Secret } }} args
 * @returns {Promise<{ sealed: string, code: string }>} the sealed key, and
 *   the code to type on the new device
 * @throws {WrongSecret}
 */
export function linkSeal(args) {
  return call("linkSeal", args, buffersIn(args.proof.secret));
}

/**
 * On the new device, once approved: opens the key it was sent.
 * @param {{ userId: string, requestId: string, sealed: string }} args
 * @throws {CantOpen}
 */
export async function linkOpen(args) {
  await call("linkOpen", args);
}

/**
 * The code the approving device shows, typed on the new device: the key it
 * opened is trusted only if it matches. Three wrong tries forget it.
 * @param {{ code: string }} args
 * @returns {Promise<{ ok: boolean, triesLeft: number }>}
 */
export function linkConfirm(args) {
  return call("linkConfirm", args);
}

/**
 * Then wraps it for the new passkey (if it gave PRF output) and unlocks.
 * @param {{ prf: ArrayBuffer | null }} args
 * @returns {Promise<{ wrap: Wrap | null }>}
 */
export async function linkTake(args) {
  const result = await call("linkTake", args, args.prf ? [args.prf] : []);
  unlocked = true;
  return result;
}

/** @typedef {import("./crypto/fields.js").RecordKind} RecordKind */

/**
 * Records with their kind's notes sealed, for saving. Text is trimmed, and
 * empty text becomes null.
 * @template {Record<string, any>} T
 * @param {RecordKind} kind
 * @param {T[]} records
 * @returns {Promise<T[]>}
 */
export function seal(kind, records) {
  return call("seal", { kind, records });
}

/**
 * One record with its kind's notes sealed.
 * @template {Record<string, any>} T
 * @param {RecordKind} kind
 * @param {T} record
 * @returns {Promise<T>}
 */
export async function sealOne(kind, record) {
  return (await seal(kind, [record]))[0];
}

/**
 * Records with their kind's notes opened, for showing. A field that won't
 * open is null and listed in `unreadable`.
 * @template {Record<string, any>} T
 * @param {RecordKind} kind
 * @param {T[]} records
 * @returns {Promise<(T & { unreadable?: string[] })[]>}
 */
export function open(kind, records) {
  return call("open", { kind, records });
}

/**
 * The ids of the ties a keyword matches. Searched in the Worker, which
 * fetches and opens the ties' notes itself.
 * @param {string} q
 * @returns {Promise<string[]>}
 */
export function searchTies(q) {
  return call("searchTies", { q });
}

/** A tie was saved or deleted: the next search starts afresh. */
export function forgetSearch() {
  if (worker) call("forgetSearch", {}).catch(() => {});
}

/**
 * A prepared photo (metadata already stripped) sealed for upload, bound to
 * its id. The two buffers are handed to the Worker, so they're emptied here.
 * @param {string} mediaId made with crypto.randomUUID()
 * @param {ArrayBuffer} thumb
 * @param {ArrayBuffer} full
 * @returns {Promise<{ body: ArrayBuffer, thumbBytes: number }>}
 */
export function sealPhoto(mediaId, thumb, full) {
  return call("sealPhoto", { mediaId, thumb, full }, [thumb, full]);
}

/**
 * A prepared video (re-encoded without its metadata) sealed for upload,
 * bound to its id. The two buffers are handed to the Worker, so they're
 * emptied here.
 * @param {string} mediaId made with crypto.randomUUID()
 * @param {ArrayBuffer} thumb
 * @param {ArrayBuffer} full
 * @returns {Promise<{ body: ArrayBuffer, thumbBytes: number }>}
 */
export function sealVideo(mediaId, thumb, full) {
  return call("sealVideo", { mediaId, thumb, full }, [thumb, full]);
}

/**
 * One of my photos' or videos' thumbnail or full size, decrypted. The
 * Worker fetches it itself. Throws CantOpen if it won't decrypt.
 * @param {string} mediaId
 * @param {"thumb" | "full"} part
 * @param {"photo" | "video"} [kind] a video's full size is sealed in pieces
 * @returns {Promise<ArrayBuffer>}
 */
export function openPhoto(mediaId, part, kind = "photo") {
  return call("openPhoto", { mediaId, part, kind });
}

/**
 * A caption sealed for its photo (null if empty).
 * @param {string} mediaId
 * @param {string} caption
 * @returns {Promise<string | null>}
 */
export function sealCaption(mediaId, caption) {
  return call("sealCaption", { mediaId, caption });
}

/**
 * Photos as GET /api/media lists them, with captions opened (null, and
 * unreadable: ["caption"], if one won't).
 * @template {{ id: string, caption: string | null }} T
 * @param {T[]} records
 * @returns {Promise<(T & { unreadable?: string[] })[]>}
 */
export function openMedia(records) {
  return call("openMedia", { records });
}

/**
 * A share's snapshot sealed with a new key of its own (crypto/share.js),
 * bound to its id and kind. The key goes in the link, and only there.
 * @param {string} id from newShareId()
 * @param {import("./crypto/share.js").ShareKind} kind
 * @param {unknown} data the copy, as JSON
 * @returns {Promise<{ key: string, body: ArrayBuffer }>} the key (base64url) and the sealed snapshot
 */
export function sealShare(id, kind, data) {
  return call("sealShare", { id, kind, data });
}

/**
 * A share's snapshot opened with the key from its link. The sealed bytes
 * are handed to the Worker, so they're emptied here. Throws CantOpen if it
 * won't open.
 * @param {string} id
 * @param {import("./crypto/share.js").ShareKind} kind
 * @param {string} key base64url, from the link
 * @param {ArrayBuffer} sealed
 * @returns {Promise<unknown>}
 */
export function openShare(id, kind, key, sealed) {
  return call("openShare", { id, kind, key, sealed }, [sealed]);
}

/**
 * One of my photos or videos sealed again for a share with its link's key,
 * as the object to upload (the Worker fetches and opens it itself).
 * @param {{ shareId: string, key: string, fileId: string, mediaId: string, kind: "photo" | "video" }} args
 *   key: base64url, the link's
 * @returns {Promise<{ body: ArrayBuffer, thumbBytes: number }>}
 */
export function reshareMedia(args) {
  return call("reshareMedia", args);
}

/**
 * A share's photo's or video's thumbnail, opened with its link's key (the
 * Worker fetches it). Throws CantOpen if it won't open.
 * @param {{ shareId: string, key: string, fileId: string, kind: "photo" | "video" }} args
 * @returns {Promise<ArrayBuffer>}
 */
export function openShareThumb(args) {
  return call("openShareThumb", args);
}

/**
 * A share's photo or video sealed as one of mine, bound to mediaId, as the
 * object to upload (the Worker fetches and opens it). Throws CantOpen if it
 * won't open. Its mime is what the bytes are: the mark makes a photo JPEG.
 * @param {{ shareId: string, key: string, fileId: string, kind: "photo" | "video", mediaId: string }} args
 * @param {(fraction: number) => void} [onProgress] how far a video is
 * @returns {Promise<{ body: ArrayBuffer, thumbBytes: number, mime: string }>}
 */
export function adoptShareFile(args, onProgress) {
  return call("adoptShareFile", args, [], onProgress);
}

/**
 * One of my photos or videos sealed again bound to newId, as the object to
 * upload: a copy of it (Copy to…). The Worker fetches and opens it. Throws
 * CantOpen if it won't open.
 * @param {{ mediaId: string, newId: string, kind: "photo" | "video" }} args
 * @returns {Promise<{ body: ArrayBuffer, thumbBytes: number }>}
 */
export function copyMedia(args) {
  return call("copyMedia", args);
}

// Format 2: records and the cache (crypto/vault-core.js). The Worker
// syncs and saves them itself; the page gets them opened, whole.

/** @typedef {import("./crypto/vault-core.js").Opened} Opened */

/**
 * Ids worked out rather than random: converted rows', "this is me"'s, the settings record's.
 * @param {{ converted?: { table: string, oldId: string | number }[], self?: boolean, settings?: boolean }} args
 * @returns {Promise<{ converted: string[], self: string | null, settings: string | null }>}
 */
export function recordIds(args) {
  return call("recordIds", args);
}

/** Opens the account's cache on this device. */
export function openCache() {
  return call("openCache", {});
}

/**
 * Syncs the cache with the server.
 * @returns {Promise<{ records: Opened[], removed: string[], refused: string[] }>} what changed, opened
 */
export function syncCache() {
  return call("syncCache", {});
}

/**
 * Records from the cache, opened: all of them, or those asked for.
 * @param {string[]} [ids]
 * @returns {Promise<Opened[]>}
 */
export function readCache(ids) {
  return call("readCache", { ids });
}

/**
 * Saves records and deletes others, all or none.
 * @param {{ writes?: { kind: string, id: string, base_version: number, body: Record<string, unknown> }[],
 *   deletes?: { kind: string, id: string, base_version: number, files?: string[] }[] }} batch
 * @returns {Promise<{ saved: { kind: string, id: string, version: number | null }[] } | { stale: string[] }>}
 */
export function saveRecords(batch) {
  return call("saveRecords", batch);
}

/**
 * A prepared photo or video sealed as a format v3 file under a new key of
 * its own, for its item's record. The buffers are handed to the Worker.
 * @param {string} fileId
 * @param {ArrayBuffer} thumb
 * @param {ArrayBuffer} full
 * @returns {Promise<{ key: string, body: ArrayBuffer, thumbBytes: number }>}
 */
export function sealFile(fileId, thumb, full) {
  return call("sealFile", { fileId, thumb, full }, [thumb, full]);
}

/**
 * One part of a format v3 file, fetched and opened in the Worker with the
 * key from its record. Throws CantOpen if it won't open.
 * @param {{ fileId: string, key: string, part: "thumb" | "full" }} args
 * @returns {Promise<ArrayBuffer>}
 */
export function openFile(args) {
  return call("openFile", args);
}

/**
 * A copy of a file under a new id and key, sealed for upload.
 * @param {{ fileId: string, key: string, newFileId: string }} args
 * @returns {Promise<{ key: string, body: ArrayBuffer, thumbBytes: number }>}
 */
export function copyFile(args) {
  return call("copyFile", args);
}

/**
 * Converting: one of my format 1 photos or videos sealed as a v3 file under
 * a new key, in the Worker. Throws CantOpen if it won't open.
 * @param {{ mediaId: string, kind: "photo" | "video", newFileId: string }} args
 * @returns {Promise<{ key: string, body: ArrayBuffer, thumbBytes: number }>}
 */
export function convertMedia(args) {
  return call("convertMedia", args);
}

/**
 * One of my v3 files sealed again for a share (format 2): opened in the
 * Worker with its key, sealed with the link's.
 * @param {{ shareId: string, key: string, fileId: string, sourceId: string, sourceKey: string, kind: "photo" | "video" }} args
 * @returns {Promise<{ body: ArrayBuffer, thumbBytes: number }>}
 */
export function reshareFile(args) {
  return call("reshareFile", args);
}

/**
 * A share's photo or video sealed as one of my v3 files (format 2), under
 * a new key, with its mime as adoptShareFile's. Throws CantOpen if it
 * won't open.
 * @param {{ shareId: string, key: string, fileId: string, kind: "photo" | "video", newFileId: string }} args
 * @param {(fraction: number) => void} [onProgress] how far a video is
 * @returns {Promise<{ key: string, body: ArrayBuffer, thumbBytes: number, mime: string }>}
 */
export function adoptShareAsFile(args, onProgress) {
  return call("adoptShareAsFile", args, [], onProgress);
}

/**
 * Opens my identity key's seed in the Worker, kept there (for opening
 * acceptances of my invites). Throws CantOpen if it isn't mine.
 * @param {{ publicKey: string, sealedSeed: string }} args
 */
export function openIdentity(args) {
  return call("openIdentity", args);
}

/**
 * Accepting an invite: the acceptance sealed to the inviter's key, bound to
 * the invite's share and its link's key (crypto/pair.js).
 * @param {{ inviterPublicKey: string, shareId: string, linkKey: string, payload: unknown }} args
 * @returns {Promise<ArrayBuffer>}
 */
export function sealAcceptance(args) {
  return call("sealAcceptance", args);
}

/**
 * An acceptance of my invite, opened with my identity key (openIdentity
 * first). Throws CantOpen unless it's for that share, from someone with
 * its link.
 * @param {{ shareId: string, linkKey: string, sealed: ArrayBuffer }} args
 * @returns {Promise<unknown>}
 */
export function openAcceptance(args) {
  return call("openAcceptance", args, [args.sealed]);
}

/**
 * A challenge to a contact, sealed to their pinned key: they prove they
 * hold it by sending the nonce back (crypto/pair.js).
 * @param {{ theirKey: string, theirUser: string }} args
 * @returns {Promise<{ sealed: string, nonce: string }>}
 */
export function sealChallenge(args) {
  return call("sealChallenge", args);
}

/**
 * A contact's challenge to me, opened with my identity key (openIdentity
 * first): the nonce to send back. Throws CantOpen unless it's from them.
 * @param {{ sealed: string, fromUser: string }} args
 * @returns {Promise<string>}
 */
export function openChallenge(args) {
  return call("openChallenge", args);
}

/**
 * A message to a contact's mailbox, sealed with our pair key.
 * @param {{ pairKey: string, mailboxId: string, counter: number, payload: unknown }} args
 * @returns {Promise<string>}
 */
export function sealMessage(args) {
  return call("sealMessage", args);
}

/**
 * A message from my mailbox, opened with our pair key. Throws CantOpen if
 * it isn't from that contact.
 * @param {{ pairKey: string, mailboxId: string, sealed: string }} args
 * @returns {Promise<{ counter: number, payload: unknown }>}
 */
export function openMessage(args) {
  return call("openMessage", args);
}

/**
 * A new identity key pair, kept in the Worker; the seed comes out sealed.
 * @returns {Promise<{ publicKey: string, sealedSeed: string }>}
 */
export function makeIdentity() {
  return call("makeIdentity", {});
}

/**
 * Locks: ends the Worker, dropping the key and all it held.
 * @param {{ quiet?: boolean }} [options] quiet: don't tell the lock
 *   listeners (the page is showing something else, e.g. "Account deleted")
 */
export function lock({ quiet = false } = {}) {
  if (worker) {
    worker.terminate();
    worker = null;
    fail(new Error("Locked."));
  }
  for (const wipe of wipers) wipe();
  if (!unlocked) return;
  unlocked = false;
  if (!quiet) for (const listener of lockListeners) listener();
}

/** @param {() => void} listener called after the journal locks */
export function onLock(listener) {
  lockListeners.add(listener);
}

/**
 * @param {() => void} wipe called on every lock, quiet ones too, to drop
 *   decrypted things the page holds outside the Worker (photos' blob: URLs)
 */
export function onWipe(wipe) {
  wipers.add(wipe);
}
