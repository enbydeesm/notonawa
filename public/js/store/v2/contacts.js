// Contacts over the journal in memory (format 2): connecting accounts, as
// contact records (contacts/rules.js) and mailboxes the server holds
// sealed messages in (src/mailboxes/). What a contact sends is read
// strictly (contacts/messages.js): it comes from another account.
//
// - An invite that offers to connect makes an intro mailbox, lasting as
//   long as the invite, and puts my public key and its address and token in
//   the invite's sealed snapshot; a contact record "invited" remembers it.
// - Accepting one makes my mailbox for the inviter and a pair key, and
//   leaves the acceptance in the intro mailbox, sealed to the inviter's key
//   and bound to the link's.
// - My devices check my mailboxes (watchMailboxes): an acceptance becomes a
//   contact (the inviter's banner then asks who it is) and is answered
//   "accepted" with my mailbox for them; a message from a contact is applied
//   to its record. A message is acknowledged (deleted from the server)
//   only once what it says is saved, so a crash loses nothing.
// - Saving my "Me" sends each contact my profile again, the fields I shared
//   with them, when it differs from the last they got (sendProfileUpdates;
//   also at each check, so one that couldn't go goes later). Theirs waits
//   on my contact for me to review (pendingProfile): nothing changes on my
//   card of them until I do.
// - Removing one tells them ("removed"), quietly: their device ends the
//   contact without saying so.
// - A tie, plan or workshop sent to a contact is a share, as a link's is
//   (sealed, its photos and videos with it, one use, 30 days), whose id
//   and key go to them in a "share" message, not in a link; it waits on
//   their contact record for them to open (receivedShares).
// - The safety number (crypto/safety-number.js) over both keys and account
//   ids, the same on both phones: compared in person, or one scans the
//   other's QR code (/verify#<number>), it marks the contact verified. A key
//   that changes after clears that, with a warning, until it's checked again.

import { api } from "../../api.js";
import * as vault from "../../vault.js";
import { records, record, save } from "./journal.js";
import { newId } from "../../records/ids.js";
import { stamp } from "../../records/parse.js";
import { newPairKey } from "../../crypto/pair.js";
import { toBase64url, fromBase64url } from "../../crypto/keys.js";
import { acceptanceBody, readAcceptance, messageBody, readMessage, offerBody } from "../../contacts/messages.js";
import { invitedContact, acceptingContact, contactFromAcceptance, applyMessage, reserveCounter, isNewCounter, isActive, asConnection, updateChoices, needsProfile, verified, waitingShares, inCounterOrder, isProven, needsChallenge, withChallenge } from "../../contacts/rules.js";
import { buildProfile } from "../../profile-share.js";
import { safetyNumber } from "../../crypto/safety-number.js";
import { webLock } from "../../cache/sync.js";

/** @typedef {import("../../contacts/messages.js").MailboxAddress} MailboxAddress */
/** @typedef {import("../../contacts/messages.js").InviteOffer} InviteOffer */

/** Sent on window when contacts change, as connections.js's CONNECTIONS_CHANGED (the same name). */
const CHANGED = "notonawa:connections-changed";
/** How often an open page checks my mailboxes. */
const CHECK_MS = 2 * 60 * 1000;

/** A mailbox that's gone (removed, or never there): its sender is told so. */
class Gone extends Error {}

/** @type {{ public_key: string, sealed_seed: string, user_id: string, opened: boolean } | null} what I know of my own key, until lock */
let me = null;
vault.onWipe(() => { me = null; });

/** My public key and account id, and my seed opened in the crypto Worker. */
async function myIdentity() {
  if (!me) {
    const [identity, keys] = await Promise.all([api("/api/identity"), api("/api/keys")]);
    me = { public_key: identity.public_key, sealed_seed: identity.sealed_seed, user_id: keys.user_id, opened: false };
  }
  if (!me.opened) {
    await vault.openIdentity({ publicKey: me.public_key, sealedSeed: me.sealed_seed });
    me.opened = true;
  }
  return me;
}

/** A new mailbox's address and token, made here. */
function newAddress() {
  return { id: toBase64url(crypto.getRandomValues(new Uint8Array(16))), token: toBase64url(crypto.getRandomValues(new Uint8Array(32))) };
}

/**
 * Leaves a sealed message in someone's mailbox: its token, and no cookie,
 * so it isn't tied to my account.
 * @param {MailboxAddress} to
 * @param {string} body
 * @param {"profile"} [slot]
 */
async function send(to, body, slot) {
  const res = await fetch(`/api/mailboxes/${encodeURIComponent(to.id)}/messages`, {
    method: "POST", credentials: "omit", headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: to.token, body, ...(slot ? { slot } : {}) }),
  });
  if (res.status === 404) throw new Gone();
  if (!res.ok) throw new Error("Couldn't reach them. Check your connection and try again.");
}

/** @param {string} id */
const deleteMailbox = (id) => api(`/api/mailboxes/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});

/**
 * Makes a profile invite that offers to connect: its intro mailbox, the
 * offer in its snapshot, the share (saveShare, passed in), and the record
 * remembering it. If a step fails, the mailbox goes too.
 * @param {{ kind: "profile", data: Record<string, any>, label: string, expires: string, uses: string,
 *   fields: Record<string, any>, saveShare: (share: any) => Promise<{ id: string, key: string }> }} invite
 * @returns {Promise<{ id: string, key: string }>}
 */
export async function connectingInvite({ fields, saveShare, ...share }) {
  // Only one person may connect through an invite: anyone holding a code for many could otherwise make contacts of mine.
  if (share.uses !== "one") throw new Error("An invite that connects accounts is for one person only.");
  const { public_key: publicKey } = await myIdentity();
  const intro = newAddress();
  await api("/api/mailboxes", { method: "POST", body: { ...intro, kind: "intro", expires: share.expires } });
  try {
    const saved = await saveShare({ ...share, data: { ...share.data, connect: offerBody({ public_key: publicKey, mailbox: intro }) } });
    const body = invitedContact({ shareId: saved.id, linkKey: saved.key, label: share.label, once: true,
      introMailbox: intro.id, fields, sentProfile: /** @type {any} */ (share.data), now: stamp() });
    await save({ writes: [{ kind: "contact", id: newId(), body }] });
    return saved;
  } catch (err) {
    await deleteMailbox(intro.id);
    throw err;
  }
}

/**
 * Accepts an invite's offer to connect, on one of my people: my mailbox for
 * them, a pair key, and the acceptance left in their intro mailbox, with
 * my profile in it if I share it back (its fields kept, for later updates).
 * @param {{ offer: any, personId: string, name: string, shareId: string, linkKey: string,
 *   shareBack?: import("../../share-back-dialog.js").ShareBack | null }} accept offer: an InviteOffer (offerIn)
 */
export async function acceptConnection({ offer: anyOffer, personId, name, shareId, linkKey, shareBack = null }) {
  const offer = /** @type {InviteOffer} */ (anyOffer);
  const mine = await myIdentity();
  const box = newAddress();
  await api("/api/mailboxes", { method: "POST", body: { ...box, kind: "contact" } });
  const pairKey = newPairKey();
  try {
    const sealed = await vault.sealAcceptance({
      inviterPublicKey: offer.public_key, shareId, linkKey,
      payload: acceptanceBody({ public_key: mine.public_key, user_id: mine.user_id, mailbox: box, pair_key: pairKey,
        profile: shareBack?.profile ?? null }),
    });
    await send(offer.mailbox, toBase64url(new Uint8Array(sealed)));
  } catch (err) {
    await deleteMailbox(box.id);
    throw err instanceof Gone ? new Error("This invite no longer offers to connect. Ask them for a new one.") : err;
  }
  const now = stamp();
  await save({ writes: [
    ...offOtherContacts(personId, null, now),
    { kind: "contact", id: newId(), body: acceptingContact({ theirKey: offer.public_key, personId, name, myMailbox: box.id, pairKey,
      fields: shareBack?.fields ?? {}, sentProfile: shareBack?.profile ?? null, now }) },
  ] });
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * The writes that take a person off any other contact: a person is on one.
 * @param {string} personId
 * @param {string | null} except
 * @param {string} now
 */
function offOtherContacts(personId, except, now) {
  return records("contact").filter((c) => c.id !== except && c.body?.person_id === personId).map((c) => {
    const { person_id: _gone, ...rest } = /** @type {Record<string, any>} */ (c.body);
    return { kind: /** @type {const} */ ("contact"), id: c.id, from: c.body ?? undefined, body: { ...rest, updated_at: now } };
  });
}

/**
 * My contacts, as the connection screens have them (newest first).
 * @returns {Promise<import("../../connection-text.js").Connection[]>}
 */
export async function listConnections() {
  return records("contact").filter((c) => isActive(c.body)).map((c) => asConnection(/** @type {any} */ (c)))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
}

/** @param {string} id */
function contactOf(id) {
  const c = record(id);
  if (!c || c.kind !== "contact") throw new Error("Not found");
  return c;
}

/**
 * Puts a contact on one of my people, taking it off any other; answered.
 * @param {string} id
 * @param {string} personId
 */
export async function setConnectionPerson(id, personId) {
  const c = contactOf(id);
  const now = stamp();
  await save({ writes: [
    ...offOtherContacts(personId, id, now),
    { kind: "contact", id, from: c.body ?? undefined, body: { ...c.body, person_id: personId, answered: true, updated_at: now } },
  ] });
}

/**
 * The inviter's Not now: answered, on no one.
 * @param {string} id
 */
export async function markConnectionAnswered(id) {
  const c = contactOf(id);
  await save({ writes: [{ kind: "contact", id, from: c.body ?? undefined, body: { ...c.body, answered: true, updated_at: stamp() } }] });
}

/**
 * Removes a contact: tells them ("removed", clearing my About from their
 * card of me if I ask), and deletes my mailbox for them.
 * @param {string} id
 * @param {"remove" | "keep"} about
 */
export async function deleteConnection(id, about) {
  const { body, counter } = await reserve(id, (b) => ({ ...b, state: "removed" }));
  if (body.their_mailbox) {
    const sealed = await vault.sealMessage({ pairKey: body.pair_key, mailboxId: body.their_mailbox.id, counter,
      payload: messageBody({ type: "removed", clear_about: about === "remove" }) });
    await send(body.their_mailbox, sealed).catch(() => {});
  }
  if (body.my_mailbox) await deleteMailbox(body.my_mailbox);
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * Reserves the next counter to send a contact a message with, saving it
 * (and change's edits) first. A save another of my devices beat is tried
 * again on the newer record, so no two messages share a counter. Saved
 * bodies are kept as given, so the record holding mine says it won.
 * @param {string} id
 * @param {(body: Record<string, any>) => Record<string, any>} [change]
 * @returns {Promise<{ body: Record<string, any>, counter: number }>}
 */
async function reserve(id, change = (b) => b) {
  for (let i = 0; i < 3; i++) {
    const reserved = reserveCounter(change(/** @type {Record<string, any>} */ (contactOf(id).body)));
    const next = { ...reserved.body, updated_at: stamp() };
    await save({ writes: [{ kind: "contact", id, body: next }] });
    if (record(id)?.body === next) return { body: next, counter: reserved.counter };
  }
  throw new Error("Another device is changing this at the same time. Try again in a moment.");
}

/**
 * The shares that are invites offering to connect (Shared by me says so).
 * @returns {Set<string>}
 */
export function connectingShares() {
  return new Set(records("contact").filter((c) => c.body?.state === "invited").map((c) => /** @type {string} */ (c.body?.share_id)));
}

/**
 * An invite revoked: its intro mailbox and its record go too.
 * @param {string} shareId
 */
export async function inviteRevoked(shareId) {
  const invites = records("contact").filter((c) => c.body?.state === "invited" && c.body.share_id === shareId);
  for (const invite of invites) await deleteMailbox(/** @type {string} */ (invite.body?.intro_mailbox));
  if (invites.length) await save({ deletes: invites.map((c) => ({ kind: /** @type {const} */ ("contact"), id: c.id })) });
}

/**
 * Checks my mailboxes and applies what's there, then acknowledges it.
 * One tab at a time per account.
 * @returns {Promise<number>} how many were applied
 */
export async function checkMailboxes() {
  const { user_id: userId } = me ?? (await api("/api/keys"));
  return webLock(`notonawa-mail-${userId}`)(async () => {
    /** @type {{ id: string, mailbox_id: string, body: string }[]} */
    const messages = await api("/api/mailboxes/messages");
    if (!messages.length) {
      await sendChallenges();
      return 0;
    }
    await myIdentity();
    /** @type {string[]} */
    const done = [];
    let applied = 0;
    // One that won't open, or isn't anything we know: dropped. Anything
    // else (offline): kept, for the next check.
    const dropped = (/** @type {unknown} */ err) => err instanceof vault.CantOpen || err instanceof Gone;
    // Acceptances first: each makes the contact later messages are for.
    /** @type {typeof messages} */
    const rest = [];
    for (const m of messages) {
      const invite = records("contact").find((c) => c.body?.state === "invited" && c.body.intro_mailbox === m.mailbox_id);
      if (!invite) {
        rest.push(m);
        continue;
      }
      try {
        if (await fromIntro(invite, m)) applied++;
        done.push(m.id);
      } catch (err) {
        if (dropped(err)) done.push(m.id);
      }
    }
    // Then each contact's messages, opened and applied in counter order: two
    // sent in the same second, or by two of their devices, can arrive in
    // either order, and one applied after a later one would be refused.
    /** @type {{ id: string, mailbox: string, counter: number, contactId: string, message: typeof messages[number], opened: { counter: number, payload: unknown } }[]} */
    const opened = [];
    for (const m of rest) {
      const contact = records("contact").find((c) => c.body?.my_mailbox === m.mailbox_id);
      if (!contact || !isActive(contact.body)) {
        done.push(m.id);
        continue;
      }
      try {
        const o = await vault.openMessage({ pairKey: contact.body?.pair_key, mailboxId: m.mailbox_id, sealed: m.body });
        opened.push({ id: m.id, mailbox: m.mailbox_id, counter: o.counter, contactId: contact.id, message: m, opened: o });
      } catch (err) {
        if (dropped(err)) done.push(m.id);
      }
    }
    for (const o of inCounterOrder(opened)) {
      const contact = records("contact").find((c) => c.id === o.contactId);
      try {
        if (contact && isActive(contact.body) && await fromContact(contact, o.message, o.opened)) applied++;
        done.push(o.id);
      } catch (err) {
        if (dropped(err)) done.push(o.id);
      }
    }
    if (done.length) await api("/api/mailboxes/messages/ack", { method: "POST", body: { ids: done } });
    await sendChallenges();
    if (applied) window.dispatchEvent(new Event(CHANGED));
    return applied;
  });
}

/** How long a challenge waits for its proof before another is sent (their device may have missed it). */
const CHALLENGE_AGAIN_MS = 24 * 60 * 60 * 1000;

/**
 * Sends a challenge to each contact that hasn't proved its key yet
 * (contacts/rules.js), or whose last one went unanswered for a day.
 * Errors are left for the next check, but a contact whose mailbox has gone
 * has removed me.
 */
async function sendChallenges() {
  const due = records("contact").filter((c) => c.body && (needsChallenge(c.body) || (c.body.state === "active" && !c.body.proven
    && Date.parse(c.body.challenged_at ?? "") < Date.now() - CHALLENGE_AGAIN_MS)));
  for (const c of due) {
    try {
      const { sealed, nonce } = await vault.sealChallenge({ theirKey: c.body?.their_key, theirUser: c.body?.their_user });
      const { body, counter } = await reserve(c.id, (b) => ({ ...withChallenge(b, nonce), challenged_at: stamp() }));
      const message = await vault.sealMessage({ pairKey: body.pair_key, mailboxId: body.their_mailbox.id, counter,
        payload: messageBody({ type: "challenge", sealed }) });
      await send(body.their_mailbox, message);
    } catch (err) {
      if (!(err instanceof Gone)) continue;
      const now = record(c.id)?.body;
      if (now) await save({ writes: [{ kind: "contact", id: c.id, from: now, body: { ...now, state: "removed", updated_at: stamp() } }] });
      if (c.body?.my_mailbox) await deleteMailbox(c.body.my_mailbox);
    }
  }
}

/**
 * Answers a contact's challenge: opened with my identity key, the bytes
 * sent back, which proves I hold the key they pinned. One that won't open
 * (not sealed to my key, or not from them) is ignored.
 * @param {string} id the contact's
 * @param {string} sealed
 */
async function answerChallenge(id, sealed) {
  const first = /** @type {Record<string, any>} */ (contactOf(id).body);
  if (!first.their_user || !first.their_mailbox) return;
  /** @type {string} */
  let nonce;
  try {
    nonce = await vault.openChallenge({ sealed, fromUser: first.their_user });
  } catch (err) {
    if (err instanceof vault.CantOpen) return;
    throw err;
  }
  const { body, counter } = await reserve(id);
  const message = await vault.sealMessage({ pairKey: body.pair_key, mailboxId: body.their_mailbox.id, counter,
    payload: messageBody({ type: "proof", nonce }) });
  await send(body.their_mailbox, message);
}

/**
 * An acceptance of my invite: a new contact, answered "accepted".
 * @param {{ id: string, body: Record<string, any> | null }} invite
 * @param {{ body: string }} message
 * @returns {Promise<boolean>} whether it made a contact
 */
async function fromIntro(invite, message) {
  const inviteBody = /** @type {Record<string, any>} */ (invite.body);
  // An invite for anyone, made before only one-person invites could connect: it stops connecting.
  if (!inviteBody.once) {
    await deleteMailbox(inviteBody.intro_mailbox);
    await save({ deletes: [{ kind: "contact", id: invite.id }] });
    return false;
  }
  const acceptance = readAcceptance(await vault.openAcceptance({
    shareId: inviteBody.share_id, linkKey: inviteBody.link_key, sealed: fromBase64url(message.body).slice().buffer,
  }));
  if (!acceptance) return false;
  // The same id on every device, so two applying it at once make one contact.
  const [contactId] = (await vault.recordIds({ converted: [{ table: "contacts", oldId: `${inviteBody.share_id}|${acceptance.pair_key}` }] })).converted;
  if (record(contactId)) return false;
  const box = newAddress();
  await api("/api/mailboxes", { method: "POST", body: { ...box, kind: "contact" } });
  const now = stamp();
  const reserved = reserveCounter(contactFromAcceptance({ invite: inviteBody, acceptance, myMailbox: box.id, now }));
  // A one-person invite is done once accepted: its intro and record go.
  const once = !!inviteBody.once;
  await save({
    writes: [{ kind: "contact", id: contactId, body: reserved.body }],
    deletes: once ? [{ kind: "contact", id: invite.id }] : [],
  });
  // Saved bodies are kept as given: another one there means another device's.
  if (record(contactId)?.body !== reserved.body) {
    // Another device made it first: mine isn't needed.
    await deleteMailbox(box.id);
    return false;
  }
  const mine = await myIdentity();
  const sealed = await vault.sealMessage({ pairKey: acceptance.pair_key, mailboxId: acceptance.mailbox.id, counter: reserved.counter,
    payload: messageBody({ type: "accepted", public_key: mine.public_key, user_id: mine.user_id, mailbox: box }) });
  await send(acceptance.mailbox, sealed);
  if (once) await deleteMailbox(inviteBody.intro_mailbox);
  return true;
}

/**
 * A message from a contact, applied to its record: accepted, a profile
 * update (kept for them to choose), or removed (quietly, their About taken
 * off my card of them if they asked).
 * @param {{ id: string, body: Record<string, any> | null }} contact
 * @param {{ mailbox_id: string, body: string }} message
 * @param {{ counter: number, payload: unknown }} [opened] the message, opened already
 * @returns {Promise<boolean>} whether anything changed
 */
async function fromContact(contact, message, opened) {
  const body = /** @type {Record<string, any>} */ (contact.body);
  const { counter, payload } = opened ?? await vault.openMessage({ pairKey: body.pair_key, mailboxId: message.mailbox_id, sealed: message.body });
  if (!isNewCounter(body, counter)) return false;
  const read = readMessage(payload);
  const now = stamp();
  if (!read) {
    await save({ writes: [{ kind: "contact", id: contact.id, from: body, body: { ...body, received: counter, updated_at: now } }] });
    return false;
  }
  const { body: next, clearAbout } = applyMessage(body, read, now);
  /** @type {import("./journal.js").Write[]} */
  const writes = [{ kind: "contact", id: contact.id, from: body, body: { ...next, received: counter } }];
  const person = clearAbout && body.person_id ? record(body.person_id) : null;
  if (person?.body) {
    const { about: _a, about_shared_on: _s, ...rest } = person.body;
    writes.push({ kind: "person", id: person.id, from: person.body, body: { ...rest, updated_at: now } });
  }
  await save({ writes });
  if (read.type === "removed" && body.my_mailbox) await deleteMailbox(body.my_mailbox);
  if (read.type === "challenge") await answerChallenge(contact.id, read.sealed);
  return true;
}

/**
 * Sends my profile to each contact it's changed for, the fields I shared
 * with them. One that can't be reached now is tried at the next check;
 * one whose mailbox is gone has removed me, so it ends, quietly.
 * @returns {Promise<number>} how many were sent
 */
export async function sendProfileUpdates() {
  const { user_id: userId } = me ?? (await api("/api/keys"));
  return webLock(`notonawa-profile-${userId}`)(sendUpdates);
}

/** @returns {Promise<number>} */
async function sendUpdates() {
  const self = records("person").find((p) => p.body?.is_self);
  if (!self?.body) return 0;
  const meBody = self.body;
  const aliases = Array.isArray(meBody.aliases) ? meBody.aliases : [];
  let sent = 0;
  for (const c of records("contact")) {
    // Not until they've proved their key: it goes then, as it differs from sent_profile.
    if (!c.body?.fields?.name || !isProven(c.body)) continue;
    let profile;
    try {
      profile = buildProfile(/** @type {any} */ (meBody), aliases, updateChoices(c.body.fields, aliases));
    } catch {
      continue;
    }
    if (!needsProfile(c.body, profile)) continue;
    const mine = await myIdentity();
    const { body, counter } = await reserve(c.id);
    const sealed = await vault.sealMessage({ pairKey: body.pair_key, mailboxId: body.their_mailbox.id, counter,
      payload: messageBody({ type: "profile", public_key: mine.public_key, profile }) });
    try {
      await send(body.their_mailbox, sealed, "profile");
    } catch (err) {
      if (!(err instanceof Gone)) continue;
      await save({ writes: [{ kind: "contact", id: c.id, from: body, body: { ...body, state: "removed", updated_at: stamp() } }] });
      if (body.my_mailbox) await deleteMailbox(body.my_mailbox);
      continue;
    }
    const now = /** @type {Record<string, any>} */ (record(c.id)?.body ?? body);
    await save({ writes: [{ kind: "contact", id: c.id, from: now, body: { ...now, sent_profile: profile, updated_at: stamp() } }] });
    sent++;
  }
  return sent;
}

/**
 * Shares my profile with the contact on this person, through our
 * connection: these fields from now on, sent now (or once their account
 * has answered, if it hasn't yet), and again whenever they change.
 * @param {string} personId
 * @param {import("../../share-back-dialog.js").ShareBack} share
 */
export async function shareProfileWith(personId, share) {
  const c = records("contact").find((r) => isActive(r.body) && r.body?.person_id === personId);
  if (!c?.body) throw new Error("Not found");
  await save({ writes: [{ kind: "contact", id: c.id, from: c.body, body: { ...c.body, fields: share.fields, updated_at: stamp() } }] });
  await sendProfileUpdates();
}

/**
 * Sends a tie, plan or workshop to the contact on this person: a share for
 * one use, lasting 30 days, made by saveShare (passed in: it uses the
 * store), then its id and key sent to them through our connection. If it
 * can't be sent, the share is revoked.
 * @param {string} personId
 * @param {{ kind: import("../../contacts/messages.js").SentKind, data: any, label: string, files?: any[],
 *   progress?: (done: number, total: number) => void, saveShare: (share: any) => Promise<{ id: string, key: string }> }} item
 */
export async function sendToConnection(personId, { saveShare, ...item }) {
  const c = records("contact").find((r) => isActive(r.body) && r.body?.person_id === personId);
  if (!c?.body) throw new Error("You're not connected to them any more.");
  if (!c.body.their_mailbox) throw new Error("Their account hasn't answered your connection yet. Try again later.");
  if (!isProven(c.body)) throw new Error("They haven't confirmed the connection yet. Try again once their device has checked in.");
  const share = await saveShare({ ...item, expires: "30d", uses: "one" });
  try {
    const { body, counter } = await reserve(c.id);
    const sealed = await vault.sealMessage({ pairKey: body.pair_key, mailboxId: body.their_mailbox.id, counter,
      payload: messageBody({ type: "share", kind: item.kind, share_id: share.id, link_key: share.key }) });
    await send(body.their_mailbox, sealed);
  } catch (err) {
    await api(`/api/shares/${encodeURIComponent(share.id)}`, { method: "DELETE" }).catch(() => {});
    if (err instanceof Gone) {
      const now = record(c.id)?.body;
      if (now) await save({ writes: [{ kind: "contact", id: c.id, from: now, body: { ...now, state: "removed", updated_at: stamp() } }] });
      throw new Error("You're not connected to them any more.", { cause: err });
    }
    throw err;
  }
}

/**
 * The ties, plans and workshops my contacts sent me, still to open, oldest first.
 * @returns {{ contactId: string, from: string | null, kind: string, share_id: string, link_key: string, received_at: string }[]}
 */
export function receivedShares() {
  const now = new Date();
  return records("contact").filter((c) => isProven(c.body)).flatMap((c) => {
    const body = /** @type {Record<string, any>} */ (c.body);
    const from = (body.person_id && record(body.person_id)?.body?.name) || body.name || null;
    return waitingShares(body, now).map((s) => ({ contactId: c.id, from, ...s }));
  }).sort((a, b) => (a.received_at < b.received_at ? -1 : a.received_at > b.received_at ? 1 : 0));
}

/**
 * One sent to me, opened (or gone): it stops waiting.
 * @param {string} contactId
 * @param {string} shareId
 */
export async function receivedShareDone(contactId, shareId) {
  const c = contactOf(contactId);
  const body = /** @type {Record<string, any>} */ (c.body);
  const inbox = (Array.isArray(body.inbox) ? body.inbox : []).filter((/** @type {any} */ s) => s.share_id !== shareId);
  const { inbox: _old, ...rest } = body;
  await save({ writes: [{ kind: "contact", id: contactId, from: body, body: { ...rest, ...(inbox.length ? { inbox } : {}), updated_at: stamp() } }] });
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * The profile a contact on this person sent that I haven't reviewed yet.
 * @param {string} personId
 * @returns {{ contactId: string, profile: import("../../profile-share.js").SharedProfile } | null}
 */
export function pendingProfile(personId) {
  const c = records("contact").find((r) => isProven(r.body) && r.body?.person_id === personId && r.body.pending_profile);
  return c ? { contactId: c.id, profile: /** @type {any} */ (c.body?.pending_profile) } : null;
}

/**
 * The people with an update from their contact waiting (People marks them).
 * @returns {Set<string>}
 */
export function peopleWithUpdates() {
  return new Set(records("contact").filter((r) => isProven(r.body) && r.body?.person_id && r.body.pending_profile)
    .map((r) => /** @type {string} */ (r.body?.person_id)));
}

/**
 * Their update reviewed (taken or ignored): it stops waiting.
 * @param {string} contactId
 */
export async function profileUpdateDone(contactId) {
  const c = contactOf(contactId);
  const { pending_profile: _done, ...rest } = /** @type {Record<string, any>} */ (c.body);
  await save({ writes: [{ kind: "contact", id: contactId, from: c.body ?? undefined, body: { ...rest, updated_at: stamp() } }] });
  window.dispatchEvent(new Event(CHANGED));
}

/** @type {Map<string, string>} each contact's safety number, by their key and id, until lock */
const numbers = new Map();
vault.onWipe(() => numbers.clear());

/**
 * A contact's safety number, or null until their account has answered (I
 * need their account id).
 * @param {Record<string, any>} body
 * @returns {Promise<string | null>}
 */
async function numberOf(body) {
  if (!body.their_key || !body.their_user) return null;
  const mine = await myIdentity();
  const key = `${body.their_key}|${body.their_user}`;
  if (!numbers.has(key)) {
    numbers.set(key, await safetyNumber({ publicKey: fromBase64url(mine.public_key), id: mine.user_id },
      { publicKey: fromBase64url(body.their_key), id: body.their_user }));
  }
  return /** @type {string} */ (numbers.get(key));
}

/**
 * The contact on this person, as its details show it: whether it's
 * verified, or its key changed since, and whether they've proved their key.
 * @param {string} personId
 * @returns {{ contactId: string, verified: boolean, keyChanged: boolean, shared: boolean, proven: boolean } | null}
 */
export function contactStatus(personId) {
  const c = records("contact").find((r) => isActive(r.body) && r.body?.person_id === personId);
  // shared: whether I've shared my profile with them (the fields I sent).
  return c ? { contactId: c.id, verified: !!c.body?.verified, keyChanged: !!c.body?.key_changed, shared: !!c.body?.fields?.name, proven: isProven(c.body) } : null;
}

/**
 * The people whose contact's key changed (People warns on their cards).
 * @returns {Set<string>}
 */
export function peopleWithChangedKeys() {
  return new Set(records("contact").filter((r) => isActive(r.body) && r.body?.person_id && r.body.key_changed)
    .map((r) => /** @type {string} */ (r.body?.person_id)));
}

/**
 * A contact's safety number, to compare.
 * @param {string} contactId
 * @returns {Promise<string | null>}
 */
export async function contactSafetyNumber(contactId) {
  const body = /** @type {Record<string, any>} */ (contactOf(contactId).body);
  // None until they've proved the key it's made from.
  return isProven(body) ? numberOf(body) : null;
}

/**
 * Marks a contact verified: its number checked in person, for the key it has now.
 * @param {string} contactId
 */
export async function markVerified(contactId) {
  const c = contactOf(contactId);
  await save({ writes: [{ kind: "contact", id: contactId, from: c.body ?? undefined, body: verified(/** @type {any} */ (c.body), stamp()) }] });
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * A safety number scanned from someone's phone: the contact it's ours
 * with (not marked yet: the page asks first, as a /verify link can come
 * from anyone who knows the number), or null if it's none of them.
 * @param {string} number 60 digits
 * @returns {Promise<{ contactId: string, personId: string | null, name: string | null } | null>}
 */
export async function findScanned(number) {
  for (const c of records("contact")) {
    if (!isProven(c.body) || (await numberOf(/** @type {Record<string, any>} */ (c.body))) !== number) continue;
    const personId = c.body?.person_id ?? null;
    return { contactId: c.id, personId, name: (personId && record(personId)?.body?.name) || c.body?.name || null };
  }
  return null;
}

/**
 * Checks my mailboxes now, every couple of minutes while the page is in
 * view, and on coming back to it, until signal aborts (the journal locks).
 * @param {AbortSignal} signal
 */
export function watchMailboxes(signal) {
  const check = () => {
    if (signal.aborted || document.hidden) return;
    checkMailboxes().catch(() => {}).then(() => (signal.aborted ? 0 : sendProfileUpdates())).catch(() => {});
  };
  check();
  const timer = setInterval(check, CHECK_MS);
  signal.addEventListener("abort", () => clearInterval(timer));
  document.addEventListener("visibilitychange", check, { signal });
}
