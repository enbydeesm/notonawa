# nōtonawa: threat model

Built with Adam Shostack's four-question framework (*Threat Modeling:
Designing for Security*):

1. What are we working on?
2. What can go wrong?
3. What are we going to do about it?
4. Did we do a good job?

We find threats with **STRIDE per element**. We check each element of the
data flow diagram in [architecture.md](architecture.md) against the six
STRIDE categories (threats **T**n). The six: Spoofing, Tampering,
Repudiation, Information disclosure, Denial of service, and Elevation of
privilege. We find privacy threats the same way with **LINDDUN per
element**, the method the book uses for privacy. Its seven categories
(threats **P**n): Linking, Identifying, Non-repudiation, Detecting, Data
disclosure, Unawareness and unintervenability, and Non-compliance.

Components are **C**n and data elements **DE**n, as numbered in
[architecture.md](architecture.md).

First written 2026-11-20, alongside a crypto audit whose fixes this file marks as
"Fixed (2026-11-20)" below. Keep this file current when a flow, a piece of
data or a trust boundary changes.

Refreshed 2026-11-30 for the upstream changes:
- the hpke-js library, 256-bit recovery codes and the AAC encoder Worker
- migrations 0036 and 0037: locations' aliases and street, people's City,
  State and Country, default people, and the name settings
- the links that open other sites (C21, UC40), and `npm run dev:local`

Updated 2026-12-02 for operator recovery (key escrow, migration 0038):
the data key sealed to an offline operator key, so the operator can
restore a journal whose owner lost every secret (T40). It is on by
default and the user can turn it off. It changes security goal 1, and
adds C22, DE53, DE54, UC41, S17, T47–T54 and P27–P29.

Updated 2026-12-03 for the mark on shared photos (migration 0039). Each
shared photo that a device opens carries an invisible, random mark id.
Its record, sealed to an offline mark key, says which account opened it.
A screenshot that someone passes on can then be traced (P30). It adds
C23, DE55, DE56, UC42, S18, T55–T57 and P30–P31.

Updated 2026-12-04 for the backups sealed with X-Wing in place of
RSA-OAEP, so a quantum computer cannot open a backup copied today (T31).
It changes DE21 and adds DE57, the old RSA key for the older backups.

## 1. What are we working on?

A private, end-to-end encrypted rope journal. [Architecture.md](architecture.md) has the
diagram, the trust boundaries (TB1 to TB6), every component and every data
element. The security goals, most important first:

1. **Confidentiality of the journal from the server.** Nobody who controls
   Cloudflare, the Worker or the database (TB3), including the operator
   (TB6), can read journal content. Format 2 also hides its structure, which
   format 1 leaves in plain text. **The exception:** an account with
   operator recovery on (the default, UC41). The operator, holding the
   offline escrow private key (C22), can open its journal. The server
   alone still cannot.
2. **Integrity of the journal.** The server cannot change, swap, roll back or
   bring back content without the device noticing.
3. **Authenticity between accounts.** A connection is with the person it
   claims to be, and the server cannot get in between.
4. **Account security.** Only the owner signs in, and losing a device
   does not mean losing the journal. With operator recovery on, losing
   every passkey and the recovery code does not mean losing it either.
5. **Minimal metadata and retention.** No request logs or trackers, and
   the service keeps only what it needs, for as long as it needs it.

**Assumptions:**
- The user's device and browser are not compromised (TB1).
- The platform's WebCrypto, WebAuthn and TLS work as specified.
- The code the browser runs is the code in this repository. This cannot be
  enforced for a web app. See T18.

**Data subjects**, whose privacy the privacy threats are about (the
actors below are who threatens it):

| Id | Data subject | What of theirs the app holds |
|---|---|---|
| DS1 | **The account holder** | Their journal, account, devices, settings, and everything they share or send |
| DS2 | **Their connections** | Their identity key, profile and messages, kept as a contact. That they are connected |
| DS3 | **People written about** (partners, educators, others on a tie. Most are not users) | Their names, roles, notes, photos and the ties they were on, in someone else's journal, including their sex lives |
| DS4 | **Share recipients and link holders** | That they opened a share, while it is open. What they add from it |

**Out of scope:** physical attacks on Cloudflare, breaking AES-256-GCM,
SHA-256, HKDF, X-Wing or ECDSA, and the user being forced to unlock.

## 2. What can go wrong?

### Threat actors

| Id | Actor | Controls | Wants |
|---|---|---|---|
| A1 | **Outside attacker** | The internet. No account, or an account of their own | Into an account. To read or disrupt the journal. To abuse the service |
| A2 | **Malicious or compromised server** (Cloudflare, the Worker, the database, or anyone who gets into them) | Everything in TB3: stored data, responses, the code served, timing | To read the journal. To change it quietly. To get in between connected accounts |
| A3 | **Operator acting outside policy** (curious, mistaken or coerced) | TB6: scripts, deploys, the backup private key, the escrow private key (C22), the mark private key (C23), recovery codes on request | The same as A2, plus handing out recovery codes, opening an escrowed journal, and opening mark records |
| A4 | **Malicious connected account** | Their own device and keys. What they send to my mailbox and in shares | To read more than was shared. To mislead. To flood. To pose as someone else |
| A5 | **Link holder** (a share or invite link forwarded, posted or seen) | One share link (id and key) | To read the share. To connect as someone else |
| A6 | **Someone with the device** (a thief, a partner, someone at a party) | The browser, locked or left unlocked | To read the journal. To take over the account |
| A7 | **Malicious script in the page** (a compromised dependency or injection) | JavaScript running as the page | Plain text, PRF output, the crypto Worker's operations |
| A8 | **Network observer** | Traffic between the device, Cloudflare and outside services | Content and metadata |
| A9 | **Phisher** | Messages to the user: QR codes, links, "verify your account" | The user approving the phisher's device, or verifying the phisher's key |
| A10 | **Outside services** (push services, Google Maps, the sites the user opens from a link) | What reaches them | Metadata about users |

### Attack surfaces

| Id | Surface | Reached by |
|---|---|---|
| S1 | **API routes without a session**: `/api/auth/*`, `/api/version`, `POST /api/link`, `/api/link/status`, `POST /api/mailboxes/:id/messages` | A1, A4, A9 |
| S2 | **API routes with a session**: journal (format 1), `/api/sync`, `/api/records`, `/api/files`, media, shares, connections, mailboxes, identity, keys, account, push, feedback, export and import, consent, conversion | A1 (own account), A2 (answers them), A6 |
| S3 | **Delivery of the app's code and headers** (`public/`, `_headers`) | A2, A3, A7 (via dependencies) |
| S4 | **Link fragments**: `/open#id.key`, `/link#id.hash`, `/verify#number` | A5, A9 |
| S5 | **WebAuthn ceremonies** and the authenticator | A1, A6, A7 |
| S6 | **The crypto Worker's operations** (page to Worker messages) | A7 |
| S7 | **Device storage and memory**: IndexedDB, localStorage, memory, clipboard, history | A6, A7 |
| S8 | **Data from other accounts**: share snapshots and files, acceptances, mailbox messages, profiles | A4, A5, A2 |
| S9 | **The push channel** (push services to the service worker) | A2, A10 |
| S10 | **Outbound fetches**: following Google Maps short links | A1 (through the links they get followed) |
| S11 | **Operator access**: scripts, wrangler, the Cloudflare account, secrets | A3, and A2 through it |
| S12 | **Backups**: the R2 backups bucket, `backups/` on the operator's computer | A2, A3 |
| S13 | **Email**: feedback notifications | A2, A10 |
| S14 | **Exports** saved on the device | A6 |
| S15 | **The privacy policy and the consent given at sign-up** ([PRIVACY.md](PRIVACY.md), `privacy.html`) | Everyone it is written for: what it promises is what the privacy threats are checked against |
| S16 | **Links the user opens** (C21): album, event and maps links, Open link on saved aliases, a shared item's link, the Discord invite | A4 (aliases and links in a shared profile or item), A9, A10 |
| S17 | **Operator recovery**: the escrows in D1 (DE53), the offline escrow private key (C22), the escrow public keys in the app's code, and the operator's recovery requests | A1 and A9 (through the operator), A2, A3, A7 |
| S18 | **The mark log**: `POST /api/marks`, the records in D1 (DE56), the offline mark private key (C23), the mark public keys in the app's code, and the marks in passed-on photos (DE55) | A1 (own account), A2, A3, A4, A5, A7 |

### Sequence diagrams of the sensitive use cases

Every use case, with the components and data elements it involves, is in
[architecture.md](architecture.md)'s Use cases. These are the sensitive ones,
as the threats below see them.

#### 1. Signing up

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant A as Authenticator (C7)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: invite code
  P->>S: POST /api/auth/register/options (invite code)
  S->>D: check invite hash, store challenge (5 min)
  D-->>S: invite valid, challenge stored
  S-->>P: options (RP notonawa.app, UV required)
  P->>A: create passkey with PRF
  A-->>P: attestation and PRF output
  P->>W: new data key, wrap for PRF and a new recovery code (transferred), escrow ticked or not
  W-->>P: passkey wrap and recovery wrap (sealed), escrow sealed to this site's C22 key (if ticked)
  P->>S: verify (attestation, prf true, wraps, escrow, SHA-256 of login secret)
  S->>D: use invite once, user, passkey, wraps, escrow, session hash
  D-->>S: saved
  S-->>P: __Host-session cookie
  P-->>U: recovery code shown once
```

#### 2. Signing in with a passkey and unlocking

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant A as Authenticator (C7)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant W as Crypto Worker (C2)
  U->>P: Sign in
  P->>S: POST /api/auth/login/options
  S->>D: store challenge (used once, 5 min)
  D-->>S: stored
  S-->>P: challenge
  P->>A: get assertion with PRF salt SHA-256 of notonawa prf v1
  A-->>P: assertion and PRF output
  P->>S: verify (assertion without PRF results, prf true)
  S->>D: challenge and passkey, then new session (old one deleted)
  D-->>S: checked, saved
  S-->>P: new session
  P->>S: GET /api/keys
  S->>D: wraps and format
  D-->>S: wraps and format
  S-->>P: passkey wrap, recovery wrap, format
  P->>W: unlock (wrap, PRF output transferred)
  W->>W: HKDF wrapping key, unwrap data key non-extractable, zero PRF
  W-->>P: unlocked
  P-->>U: the journal
```

#### 3. Recovering with the recovery code

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant W as Crypto Worker (C2)
  U->>P: recovery code (256 bits, older ones 160)
  P->>P: login secret = HKDF(code, notonawa recovery, login)
  P->>S: POST /api/auth/recover (login secret only)
  S->>D: find account by SHA-256(login secret), rate limited per IP
  D-->>S: the account
  S-->>P: recovery session (15 min, auth routes and 3 reads)
  P->>S: GET /api/keys
  S->>D: wraps
  D-->>S: wraps
  S-->>P: recovery wrap
  P->>W: unlock with the recovery wrap and the code
  W-->>P: unlocked
  P->>S: register a new passkey (wrap for its PRF), a new code's hash
  S->>D: passkey, wraps, recovery hash, full session
  D-->>S: saved
  S-->>P: full session
  P-->>U: new recovery code (the old one replaced)
```

#### 4. Adding a passkey or replacing the recovery code

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant A as Authenticator (C7)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: Add a passkey, or Make a new recovery code
  P->>A: sign in again (proof, freshens the session)
  A-->>P: PRF output
  P->>W: addWrap (existing wrap and its secret, new secret)
  W->>W: unwrap with the proof, wrap for the new secret, check it opens
  W-->>P: new wrap
  P->>S: PUT wrap or replace recovery (needs a session under 10 min old)
  S->>D: saved in one batch
  D-->>S: saved
  S-->>P: saved
  P-->>U: done (a new code shown once)
```

#### 5. Setting a recovery email, and operator recovery

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant CP as Control plane (C20)
  participant O as Operator (C19)
  participant K as Escrow private key (C22)
  U->>P: email address
  P->>P: PBKDF2-SHA256 600k with a random salt
  P->>S: PUT /api/account/recovery-email (hash and salt only)
  S->>D: store hash and salt
  D-->>S: stored
  S-->>P: saved
  P-->>U: saved
  Note over U,K: Later, the user has lost every passkey and the code
  U->>O: asks by email for a new code
  O->>CP: recovery-code.mjs --email finds the account by hash
  CP->>D: query
  D-->>CP: the account
  CP-->>O: the account
  O->>U: a one-time code to the address
  U-->>O: the code back (proof)
  O->>CP: read the escrow
  CP->>D: query
  D-->>CP: the escrow, or none
  CP-->>O: the escrow, or none
  O->>K: seed and passphrase, on the offline computer
  K-->>O: the seed
  O->>O: open the escrow, a new code, its wrap and hash, the key zeroed
  O->>CP: hash, wrap, log row, notice with a push
  CP->>D: write them
  D-->>CP: written
  CP-->>O: done
  O-->>U: a new recovery code
  Note over U,S: With an escrow the code opens the journal, and the app replaces it at once. Without one it only signs in (a key reset loses the data)
```

#### 6. Linking a device

```mermaid
sequenceDiagram
  actor U as User
  participant N as New device (C1, C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant E as Signed-in device (C1, C2)
  N->>N: throwaway X-Wing key pair in the Worker
  N->>S: POST /api/link (public key)
  S->>D: link request, poll token hash
  D-->>S: stored
  S-->>N: request id, poll token (5 min)
  N-->>U: QR of /link with id and SHA-256 of the public key, a 2-digit number
  U->>E: scans the QR
  E->>S: GET /api/link/id
  S->>D: the request
  D-->>S: the request
  S-->>E: public key
  E->>E: check the public key's hash against the QR
  U->>E: types the 2-digit number, uses the passkey (proof)
  E->>E: seal the data key to the public key (HPKE base mode, bound to user and request), code = HMAC(data key)
  E->>S: POST approve (sealed key)
  S->>D: approved, sealed key stored
  D-->>S: saved
  S-->>E: approved
  E-->>U: shows the 6-digit code
  N->>S: POST /api/link/status (poll token)
  S->>D: the request, a recovery-kind session, the request deleted
  D-->>S: sealed key, saved
  S-->>N: sealed key, user id, recovery-kind session
  N->>N: open the key, keep it untrusted
  U->>N: types the 6-digit code
  N->>N: matches HMAC of the key it opened, else 3 tries then forget
  N->>S: register a passkey with its PRF wrap
  S->>D: passkey and wrap
  D-->>S: saved
  S-->>N: full session
  N-->>U: signed in and unlocked
```

#### 7. Format 2: syncing and saving

```mermaid
sequenceDiagram
  participant W as Crypto Worker (C2)
  participant C as IndexedDB cache (C5)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  W->>C: since, highest version seen, rows held
  C-->>W: cache state
  W->>S: GET /api/sync since n
  S->>D: changes after seq n
  D-->>S: rows and deletions
  S-->>W: id, kind, version, k2 key, e2 body, deletions
  W->>W: refuse non-integer, older, same version with another body, deleted ids
  W->>C: store sealed rows and seen versions
  C-->>W: stored
  W->>W: open item keys and bodies (AAD user, kind, id, version)
  Note over W,S: Saving
  W->>W: seal body under its item key, version + 1, pad to 256 bytes
  W->>S: POST /api/records (ops with base versions)
  S->>D: one batch, version check and 1 GB quota check per op
  D-->>S: saved, or the batch refused
  S-->>W: saved, or 409 with the stale ids
  W->>C: store what was saved
  C-->>W: stored
```

#### 8. Uploading and downloading a photo or video (format 2)

```mermaid
sequenceDiagram
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  P->>P: redraw the photo (strips metadata) or re-encode the video (C3 for sound)
  P->>W: sealFile (prepared bytes)
  W->>W: new file key, seal thumbnail and full size in 1 MB pieces (AAD file, part, piece, last)
  W-->>P: sealed parts, file key
  P->>S: PUT /api/files/id (sealed)
  S->>D: sizes, quota checked in the insert
  D-->>S: saved, or over quota
  S->>R: store at owner/files/id
  R-->>S: stored
  S-->>P: uploaded
  P->>W: save the item's record listing the file and its key
  W-->>P: saved
  Note over P,R: Viewing
  P->>W: open the thumbnail
  W->>S: GET /api/files/id/thumb
  S->>R: the object
  R-->>S: sealed bytes
  S-->>W: sealed bytes
  W-->>P: opened bytes, shown from a blob URL revoked on lock
```

#### 9. Making a share

```mermaid
sequenceDiagram
  actor U as Owner
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  U->>P: chooses fields, expiry, uses
  P->>W: new share id and link key, seal the snapshot (bound to id and kind)
  W-->>P: id, link key, sealed snapshot
  P->>W: seal the label and link key under the data key (e1)
  W-->>P: sealed
  P->>S: POST /api/shares (sealed snapshot, sealed label and link key, file count)
  S->>D: the share's row
  D-->>S: saved
  S->>R: snapshot at owner/shares/id/snapshot
  R-->>S: stored
  S-->>P: created
  P->>W: reshare each photo (opened, sealed again with the link key)
  W-->>P: sealed again
  P->>S: PUT each file, then POST ready (expiry starts)
  S->>R: files
  R-->>S: stored
  S->>D: ready
  D-->>S: saved
  S-->>P: ready
  P-->>U: link /open with id and key in the fragment, QR code
```

#### 10. Opening a share

```mermaid
sequenceDiagram
  actor R as Recipient
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant B as R2 photos (C11)
  R->>P: opens /open with id and key
  P->>P: take the key out of the address, keep it in memory (through sign-in)
  P->>S: POST /api/shares/open (id only), rate limited per account
  S->>D: the share, a use counted (the last one ends it)
  D-->>S: the share, or nothing (404)
  S->>B: the snapshot
  B-->>S: sealed snapshot
  S-->>P: sealed snapshot
  P->>W: open the snapshot with the link key
  W-->>P: contents, read strictly (allow-lists, lengths)
  P->>W: each photo's thumbnail
  W->>S: POST /api/marks: a random mark id, its record sealed to C23
  S->>D: the row, with no owner
  D-->>S: saved
  S-->>W: 201 (anything else: the photo does not open)
  W-->>P: the thumbnail, with the mark in its pixels
  R->>P: Add to my journal (Who is this?, choices)
  P->>W: adopt files (opened with the link key, marked, sealed as mine)
  W-->>P: adopted
  P-->>R: added
```

#### 11. Connecting accounts (format 2)

```mermaid
sequenceDiagram
  actor I as Inviter
  participant ID as Inviter device
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant AD as Acceptor device
  actor A as Acceptor
  ID->>S: POST /api/mailboxes (intro mailbox, token hash)
  S->>D: store
  D-->>S: stored
  S-->>ID: created
  ID->>ID: invite snapshot holds my identity public key and the intro mailbox
  I->>A: share link (id and key)
  A->>AD: opens it, chooses Connect
  AD->>AD: new pair key
  AD->>S: POST /api/mailboxes (my mailbox for them)
  S->>D: store
  D-->>S: stored
  S-->>AD: created
  AD->>AD: acceptance sealed with HPKE to the inviter's key, bound to the share, MAC under the link key
  AD->>S: POST intro mailbox message (token, no cookie)
  S->>D: store, if the token matches
  D-->>S: stored
  S-->>AD: delivered
  ID->>S: GET /api/mailboxes/messages
  S->>D: my messages
  D-->>S: the acceptance
  S-->>ID: the acceptance
  ID->>ID: open, check the MAC, make the contact, pin their claimed key and account id
  ID->>S: accepted message to their mailbox (m1, pair key, counter)
  S->>D: store
  D-->>S: stored
  S-->>ID: delivered
  AD->>AD: contact active, their key and account id pinned
  ID->>ID: challenge: 32 random bytes HPKE-sealed to the acceptor's claimed key, bound to both accounts
  ID->>S: challenge message (m1, pair key)
  S->>D: store
  D-->>S: stored
  S-->>ID: delivered
  AD->>S: GET /api/mailboxes/messages
  S->>D: my messages
  D-->>S: accepted, challenge
  S-->>AD: accepted, challenge
  AD->>AD: open the challenge with my identity key (only the key's holder can)
  AD->>S: proof message (the bytes back, m1), and a challenge of its own
  S->>D: store
  D-->>S: stored
  S-->>AD: delivered
  ID->>S: GET /api/mailboxes/messages
  S->>D: my messages
  D-->>S: proof, challenge
  S-->>ID: proof, challenge
  ID->>ID: the bytes match: proven, the safety number shown, and their challenge answered the same way
  AD-->>A: connected (proven once the inviter's proof comes back)
```

#### 12. Contact messages and profile updates

```mermaid
sequenceDiagram
  participant X as Sender device
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant Y as Recipient device
  X->>X: reserve the next counter (saved before sending)
  X->>X: m1 = AES-GCM under the pair key, AAD mailbox and counter
  X->>S: POST /api/mailboxes/id/messages (token, slot profile replaces one waiting)
  S->>S: rate limit per IP, 100 waiting, 200,000 characters
  S->>D: store, if the token matches
  D-->>S: stored
  S-->>X: delivered
  Y->>S: GET /api/mailboxes/messages (insertion order)
  S->>D: my messages
  D-->>S: messages
  S-->>Y: messages
  Y->>Y: acceptances first, then each contact's messages opened and sorted by counter
  Y->>Y: apply if the counter is new, a key or account id change clears verified
  Y->>S: POST ack
  S->>D: delete them
  D-->>S: deleted
  S-->>Y: done
```

#### 13. Sending to a connection

```mermaid
sequenceDiagram
  participant X as Sender device
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant Y as Recipient device
  X->>S: make a share for one use, 30 days (as in 9)
  S-->>X: ready
  X->>X: share message with the share id and link key, sealed under the pair key
  X->>S: POST to the recipient's mailbox
  S->>D: store
  D-->>S: stored
  S-->>X: delivered (if not, the share is revoked)
  Y->>S: GET /api/mailboxes/messages
  S->>D: my messages
  D-->>S: the share message
  S-->>Y: the share message
  Y->>Y: open, show the banner (Alex sent you a tie)
  Y->>S: Open, as a link would (10)
  S-->>Y: sealed snapshot
```

#### 14. Verifying a safety number

```mermaid
sequenceDiagram
  actor U as User
  participant M as My device
  participant T as Their phone
  M->>M: safety number from both identity keys and account ids
  T-->>U: shows 12 blocks and a QR of /verify with the number
  U->>M: scans it
  M->>M: take the number out of the address, find the contact it matches
  M-->>U: Verify Alex? (only if scanned in person)
  U->>M: Mark as verified
  M->>M: contact verified, until their key or account id changes
  M-->>U: verified
```

#### 15. Converting format 1 to format 2

```mermaid
sequenceDiagram
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  P->>S: POST /api/convert/start (format 1 routes now refuse changes)
  S->>D: converting
  D-->>S: saved
  S-->>P: started
  P->>S: read the whole format 1 journal
  S->>D: rows
  D-->>S: rows
  S-->>P: the journal, sealed fields sealed
  P->>W: open it, plan one record per item (ids by HMAC under the id key)
  W-->>P: the plan
  P->>S: identity key (set once)
  S->>D: store
  D-->>S: stored, or one exists (409, the stored one opened)
  S-->>P: saved
  W->>S: each photo opened and sealed as a v3 file, uploaded, read back
  S->>R: get and put the objects
  R-->>S: done
  S-->>W: uploaded
  W->>S: records in batches, read back
  S->>D: one batch each
  D-->>S: saved
  S-->>W: saved
  P->>S: POST /api/convert/finish
  S->>D: format 2, format 1 rows deleted in one batch
  D-->>S: done, the old photos' ids
  S->>R: delete the old photos
  R-->>S: deleted
  S-->>P: finished
```

#### 16. Export and import

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: Export
  P->>S: GET /api/data/export (format 1) or records (format 2)
  S->>D: the account's rows
  D-->>S: rows
  S-->>P: the export, still sealed
  P->>W: open everything, captions and photos too
  W-->>P: opened
  P-->>U: JSON or zip, in plain text, saved on the device
  U->>P: Import a file
  P->>P: read it strictly, match names, find duplicates on the device
  P->>W: seal fields (format 1) or records (format 2)
  W-->>P: sealed
  P->>S: import requests, or POST /api/records
  S->>D: one batch each
  D-->>S: saved
  S-->>P: the new ids
  P-->>U: what was imported
```

#### 17. Deleting the account

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  U->>P: Delete account (confirm, passkey again)
  P->>S: DELETE /api/account (session under 10 min old)
  S->>D: the object keys, then one cascading delete of the user
  D-->>S: deleted
  S->>R: delete the owner's objects
  R-->>S: deleted
  S-->>P: deleted
  P->>P: lock, wipe the IndexedDB cache, forget the push device
  P-->>U: signed out
  Note over D,R: Copies stay in the backups for up to 30 days
```

#### 18. The daily backup and restoring one

```mermaid
sequenceDiagram
  participant C as Cron (C14)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant B as R2 backups (C12)
  participant CP as Control plane (C20)
  participant O as Operator (C19)
  C->>S: daily at 03:17
  S->>D: read every table in one batch
  D-->>S: rows
  S->>S: gzip, sealed to the X-Wing public key (HPKE, public key only)
  S->>B: store, delete ones over 30 days
  B-->>S: stored, deleted
  O->>CP: download one
  CP->>B: get it
  B-->>CP: the backup
  CP-->>O: the backup
  O->>O: restore-backup.mjs: passphrase opens the private key, then the backup (journal content still sealed as stored)
```

#### 19. Push notifications

```mermaid
sequenceDiagram
  participant Y as Device (C1, C4)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant PS as Push service (C16)
  Y->>PS: subscribe with the VAPID public key
  PS-->>Y: endpoint and keys
  Y->>S: POST /api/push/subscription (endpoint on an allowed host, keys, kinds)
  S->>D: store
  D-->>S: stored
  S-->>Y: subscribed
  Note over S: A mailbox message arrives, or the 5-minute cron finds a notice
  S->>S: fixed text (no sender, no content), RFC 8291 encrypt, VAPID JWT (12 h)
  S->>PS: push to the endpoint
  PS-->>S: accepted, or 404 or 410 (the subscription deleted)
  PS->>Y: service worker shows it, tap opens a path on this site
```

### Threats (STRIDE per element)

Each threat names the actor, the data threatened, the attack surface and
the components affected. Then it gives what happens and its impact. Last,
it gives what we do about it (question 3) and its status:
- **Mitigated:** controls are in place.
- **Fixed (2026-11-20):** fixed by the crypto audit's changes.
- **Accepted:** a known residual risk, kept deliberately.
- **Open:** work still to do.

#### Spoofing

**T1. Phishing the account's sign-in.**
- **Actor:** A1, A9.
- **Data:** DE14, DE23–DE52.
- **Surface:** S1, S5.
- **Components:** C1, C7, C9.
- **Threat:** a look-alike site collects credentials.
- **Impact:** account takeover.
- **Mitigation:** passkeys only. They are bound to `RP_ID` (notonawa.app)
  with user verification on, so they cannot be used on another
  origin. The user enters the recovery code only into the app.
- **Status:** Mitigated.
- **Tests:** `api/auth.test.js`, `unit/release-config.test.js`.

**T2. Stealing a session token.**
- **Actor:** A1, A7, A8.
- **Data:** DE14.
- **Surface:** S2, S7.
- **Components:** C1, C9.
- **Threat:** a script, an interceptor or a cross-site request uses the
  session.
- **Impact:** acting as the user on the API. Journal content stays sealed
  without an unlock.
- **Mitigation:**
  - `__Host-` cookie, HttpOnly, Secure, SameSite=Strict.
  - An exact Origin check on every non-GET request.
  - A strict CSP with Trusted Types.
  - The server stores only the token's hash.
  - Sessions last 30 days at most and 7 days idle.
  - Sensitive changes need a session under 10 minutes old.
- **Status:** Mitigated.
- **Tests:** `walkthrough basics.mjs`, `api/auth.test.js`,
  `api/escrow.test.js`, `api/identity-mailboxes.test.js`,
  `api/link.test.js`, `unit/auth.test.js`. Manual: CF4 in
  [security-testing.md](security-testing.md).

**T3. Guessing an invite, a recovery code or a token.**
- **Actor:** A1.
- **Data:** DE3, DE15, DE16, DE17.
- **Surface:** S1.
- **Components:** C9, C13.
- **Threat:** brute force.
- **Impact:** an unauthorised account, account takeover, or messages
  slipped into a mailbox.
- **Mitigation:**
  - 80-bit invites, 256-bit recovery codes (160 for older ones), 256-bit tokens, all stored as
    hashes.
  - Per-IP rate limits on the auth, link and mailbox routes.
  - A wrong mailbox token and an unknown mailbox give the same 404.
- **Status:** Mitigated.
- **Tests:** `api/auth.test.js`, `api/identity-mailboxes.test.js`,
  `api/link.test.js`, `api/rate-limits.test.js`, `unit/auth.test.js`,
  `unit/release-config.test.js`. Manual: CF1 in
  [security-testing.md](security-testing.md).

**T4. The server plants its own data key when a device is linked.**
- **Actor:** A2.
- **Data:** DE1, DE12, DE13, DE37, DE39.
- **Surface:** S1 (`/api/link/status`).
- **Components:** C2, C9, C10.
- **Threat:** HPKE base mode does not say who sealed, and the server holds
  the new device's public key. It seals a key of its own, which the new
  device would wrap for its passkey and use.
- **Impact:** the server reads everything the new device writes.
- **Mitigation:** the approving device shows a 6-digit code, an HMAC
  under the real data key bound to the account and the request. The new
  device trusts the key only once the typed code matches. Three wrong
  tries forget it.
- **Status:** Fixed (2026-11-20).
- **Tests:** `unit/crypto-link.test.js`, `unit/vault-core-link.test.js`.

**T5. Another account approves someone's link request.**
- **Actor:** A1, A4.
- **Data:** DE1, DE12, DE13.
- **Surface:** S2 (`/api/link/:id/approve`), S4.
- **Components:** C1, C2, C9.
- **Threat:** someone who learns the request id (the link was copied over
  chat) approves it with their own account.
- **Impact:** the victim's new device signs into the attacker's account,
  and what the victim then writes is the attacker's to read.
- **Mitigation:** only the approving device shows the 6-digit code
  (T4). The victim never sees the attacker's code, so the link cannot
  finish.
- **Status:** Fixed (2026-11-20).
- **Tests:** `walkthrough link.mjs`, `unit/vault-core-link.test.js`.

**T6. Phishing with a linking QR code** ("scan this to verify your
account").
- **Actor:** A9.
- **Data:** DE1, the whole journal.
- **Surface:** S4 (`/link`), S5.
- **Components:** C1, C2.
- **Threat:** the victim scans the phisher's QR code and approves the
  phisher's device.
- **Impact:** the phisher's device gets the data key and a session.
- **Mitigation:**
  - A warning in words.
  - The user must type the new device's 2-digit number (a blind guess passes 1
    time in 100, where picking from three passed 1 in 3).
  - The approval needs a fresh passkey proof.
  - The new device then needs the code back (T4).
- **Residual:** a phisher who tells the victim the number and then asks
  for the code can still succeed.
- **Status:** Mitigated. Social engineering accepted.
- **Tests:** `walkthrough link.mjs`, `api/link.test.js`,
  `unit/crypto-link.test.js`, `unit/vault-core-link.test.js`.

**T7. Posing as someone else when accepting an invite** (audit finding 6).
- **Actor:** A5.
- **Data:** DE9, DE45, DE48.
- **Surface:** S8 (acceptances).
- **Components:** C2, C9.
- **Threat:** the acceptance's public key and account id are protected
  only by the invite link's key. Whoever holds a forwarded or posted
  invite can claim another person's real key and id. The inviter's safety
  number then matches the real pair's, so comparing it in person
  "verifies" the impostor.
- **Impact:** the inviter treats the impostor as that person and sends
  them profile updates and shares.
- **Mitigation:** proof of possession. Each side of a contact sends the
  other a challenge: 32 random bytes HPKE-sealed to the key it pinned,
  bound to both account ids (`notonawa|challenge|v1|<from>|<to>`). The
  contact is "proven" only once the bytes come back in a `proof` message.
  A changed key needs proving again. Until then, the contact has no safety
  number and the user cannot verify it. It gets no profile updates or
  sends, and the device keeps what it sends but does not show it. An impostor holding someone else's key
  cannot open the challenge, so it never gets further than the invite it
  already had.
- **Status:** Fixed (2026-11-25).
- **Tests:** `unit/contacts.test.js`, `unit/crypto-contacts.test.js`,
  `unit/store-contacts.test.js`.

**T8. The server swaps an identity key between connecting accounts.**
- **Actor:** A2.
- **Data:** DE9, DE10.
- **Surface:** S2, S8.
- **Components:** C2, C9, C10.
- **Threat:** the server gets in between the two accounts by giving each
  side its own key.
- **Impact:** it reads and changes their messages and shares.
- **Mitigation:**
  - Keys travel only inside invites, sealed with the link key. No route
    gives out anyone else's key.
  - The acceptance has a MAC under the link key.
  - Safety numbers come from both keys and both account ids.
  - A key or account id change clears "verified" and warns.
- **Status:** Mitigated, apart from T7.
- **Tests:** `walkthrough contacts.mjs`, `api/identity-mailboxes.test.js`,
  `unit/contacts.test.js`, `unit/crypto-contacts.test.js`,
  `unit/store-contacts.test.js`.

**T9. A `/verify` link marks a swapped key verified.**
- **Actor:** A2, A9.
- **Data:** DE45, DE48.
- **Surface:** S4 (`/verify`).
- **Components:** C1, C2.
- **Threat:** safety numbers are not secret. Someone who swapped a key
  knows the victim's number and sends a link to it.
- **Impact:** the impostor shows as verified, and "Key changed" is
  cleared.
- **Mitigation:** opening `/verify` finds the contact and asks "Verify
  …?" before marking it. Comparing on the card in person stays the main
  way.
- **Status:** Fixed (2026-11-20).
- **Tests:** `walkthrough contacts.mjs`, `unit/store-contacts.test.js`.

**T10. A contact's account id changes without a warning.**
- **Actor:** A4.
- **Data:** DE45, DE48.
- **Surface:** S8.
- **Components:** C2.
- **Threat:** an "accepted" message from the pair-key holder changes
  `their_user`, and with it the safety number, while the contact stays
  verified.
- **Impact:** verification stops meaning what it says.
- **Mitigation:** a changed account id clears "verified" and sets "Key
  changed", as a key change does.
- **Status:** Fixed (2026-11-20).
- **Tests:** `unit/contacts.test.js`.

**T11. Talking the operator into issuing a recovery code.**
- **Actor:** A1, A3.
- **Data:** DE3, DE4, DE22.
- **Surface:** S11.
- **Components:** C19, C20, C10.
- **Threat:** the operator issues a recovery code to an attacker.
- **Impact:** sign-in to the account, but not the journal: the data key
  is not wrapped for the new code. The attacker could reset the key,
  destroying the data.
- **Mitigation:** done only on the owner's request, with a recovery email
  set and proven to be theirs. The script documents this, and refuses an
  account with no recovery email (fixed 2026-12-02: before, it refused
  only an account with operator recovery on).
- **Status:** Accepted.
- **Tests:** `walkthrough lock.mjs`. Manual: M4 in
  [security-testing.md](security-testing.md).

**T46. A link from another account opens a look-alike site.**
- **Actor:** A4, A9.
- **Data:** DE31, DE37, DE40, DE45.
- **Surface:** S8, S16.
- **Components:** C1, C21.
- **Threat:** a shared profile's aliases, or a shared item's album or
  event link, come into my journal. Open link then opens what they wrote.
  The app uses a FetLife, Instagram, X or Bluesky alias pasted as a whole
  link as it is. Other, Website, Shibari Study and Shibari Atlas can be
  any http(s) link. So a link labelled as one site can open another one, for
  example a page that asks for a password.
- **Impact:** phishing for another site's account, or a page that records
  the visit (P25).
- **Mitigation:**
  - The page makes only http(s) links clickable (`links.js`), so no
    `javascript:` or `data:` links.
  - Only from a saved value, checked again when the page shows it.
  - A new tab with `noopener noreferrer`: the site cannot reach the app's
    window and does not get its address.
  - The user sees the alias text in the form before tapping Open link.
    The link itself is not shown beside it.
  - Merging a shared profile is the user's choice, field by field
    (`contact-merge.js`).
- **Status:** Accepted: an outside site's content is out of the app's
  control.
- **Tests:** `walkthrough contacts.mjs`, `walkthrough people.mjs`,
  `walkthrough plans.mjs`, `walkthrough ties.mjs`, `unit/aliases.test.js`,
  `unit/contact-merge.test.js`, `unit/links.test.js`.

**T49. A phisher gets the journal through the operator.**
- **Actor:** A9 (posing as the user), A1.
- **Data:** DE1, and through it the whole journal.
- **Surface:** S17 (the operator's recovery requests), S13.
- **Components:** C19, C22.
- **Threat:** someone writes to the operator as the user, from the
  recovery email or one like it, and asks for a new code. Before operator
  recovery, a code from the operator only signed in to a locked journal.
  Now it opens the journal.
- **Impact:** the whole journal of an account with operator recovery on.
- **Mitigation:**
  - The operator helps only an account with a recovery email (the script
    refuses an escrowed account without one). The operator sends a
    one-time code to the address and asks for it back. A message that
    only says it is "from" the address proves nothing.
  - The script posts a notice, with a push, to the account, and a row in
    its recovery log (DE54), which Account shows. The real user hears of
    a recovery that they did not ask for.
  - The app replaces the operator's code at its first use.
- **Status:** Accepted. A waiting period before the code works, which the
  user could cancel from a signed-in device, would narrow it. We chose not
  to build one yet ([considerations.md](considerations.md), "Operator
  recovery as built").
- **Tests:** `walkthrough account.mjs`, `walkthrough lock.mjs`,
  `api/escrow.test.js`. Manual: M4 in
  [security-testing.md](security-testing.md).

**T54. A recovered data key lets someone pose as the user to contacts.**
- **Actor:** A3, or whoever has C22 (T47).
- **Data:** DE1, DE9, DE10, DE45.
- **Surface:** S17.
- **Components:** C2, C18, C22.
- **Threat:** the data key opens the identity seed (DE9) and the pair keys
  (DE10) in contact records. With them, someone can send messages,
  profile updates and shares as the user, and read what contacts send.
- **Impact:** security goal 3 fails for that account's connections. The
  proof of possession (T7) and safety numbers do not help: the key is
  the real one.
- **Mitigation:** the same custody as T47 and T48. The account hears of
  an operator recovery (T49).
- **Status:** Accepted.
- **Tests:** `walkthrough account.mjs`, `walkthrough lock.mjs`. Manual: M3
  in [security-testing.md](security-testing.md).

#### Tampering

**T12. The server rolls a format 2 record back.**
- **Actor:** A2.
- **Data:** DE37, DE38, DE45.
- **Surface:** S2 (`/api/sync`).
- **Components:** C2, C5, C9.
- **Threat:** a version that is not a number (`"x"`) compares false both
  ways, which let an older sealed version back. An older body still opens,
  as its AAD names its own version.
- **Impact:** a removed contact comes back to life and is sent share
  keys. An edit is undone, and no one sees it.
- **Mitigation:** `planPage` refuses any version that is not a whole number
  from 1, any older version, and any deleted id.
- **Status:** Fixed (2026-11-20).
- **Tests:** `unit/sync-rules.test.js`.

**T13. The server serves a version the device already holds, with
another body.**
- **Actor:** A2.
- **Data:** DE37.
- **Surface:** S2.
- **Components:** C2, C5.
- **Threat:** a write the server refused (409) is still validly sealed, and
  the server can serve it in place of the one it accepted.
- **Impact:** a lost update, or one swapped for another.
- **Mitigation:** the same version with a different key or body is
  refused. A device caches its own write only once the server took
  it.
- **Status:** Fixed (2026-11-20).
- **Tests:** `unit/cache-sync.test.js`, `unit/sync-rules.test.js`.

**T14. Rolling back a device with no cache.**
- **Actor:** A2.
- **Data:** DE37, DE38.
- **Surface:** S2.
- **Components:** C2, C5.
- **Threat:** the highest-version list lives only in IndexedDB. After
  signing out, on a new device, or once site data is cleared, the server
  can serve old versions or bring deleted records back.
- **Impact:** stale or resurrected records.
- **Mitigation:** every device that synced before keeps its own
  high-water mark and refuses older versions and deleted ids (T12, T13).
  A device with no cache has nothing trusted to compare with. A
  high-water mark kept in a record goes back with the rest. So that
  device cannot find a server that rolls the whole journal back in step. A sealed "head" record was weighed: it would catch only partial
  rollbacks, at the cost of every two devices' saves clashing on it.
- **Status:** Accepted (2026-11-25). Revisit if passkeys' large-blob
  storage is widely supported: it could hold a high-water mark the server
  cannot roll back.
- **Tests:** `unit/cache-sync.test.js`.

**T15. Swapping format 1 sealed fields between rows.**
- **Actor:** A2.
- **Data:** DE31.
- **Surface:** S2.
- **Components:** C2, C10.
- **Threat:** the AAD binds only the user, table and field,
  not the row.
- **Impact:** one tie's notes shown on another tie.
- **Mitigation:** none in format 1, by design (documented). Format 2
  binds each record's id and version, and format 1 accounts convert at
  their next unlock.
- **Status:** Accepted.
- **Tests:** `api/convert.test.js`, `unit/convert-offer.test.js`,
  `unit/crypto-records.test.js`, `unit/release-config.test.js`,
  `unit/vault-core-records.test.js`.

**T16. The server forges a share link** (plain text in an encrypted
field).
- **Actor:** A2.
- **Data:** DE11, DE31, DE40, DE41, DE42.
- **Surface:** S2 (`/api/shares`).
- **Components:** C1, C2, C9, C11.
- **Threat:** fields fell back to plain text. The server could put a link
  key of its own in a share's row, plus a snapshot sealed under it.
- **Impact:** "Show the code" hands out the server's content as the
  owner's.
- **Mitigation:** a share's label and link key never take plain text.
  Other fields still do: older notes hold it, and pages pass opened values
  through again. There, the server could show false text, which it can do
  with format 1's plain columns anyway.
- **Status:** Fixed (2026-11-20) for shares. Accepted for other format 1
  fields.
- **Tests:** `unit/crypto-fields.test.js`.

**T17. Contact messages lost or reordered.**
- **Actor:** A2, and ordinary use.
- **Data:** DE47.
- **Surface:** S2 (`/api/mailboxes/messages`).
- **Components:** C2, C9.
- **Threat:** the server listed messages in the same second in random
  order. The device applied one after it refused and deleted a later one. The server
  can also hold back or drop messages.
- **Impact:** a lost share, removal or profile update.
- **Mitigation:**
  - The server lists messages in insertion order.
  - The device applies each contact's messages in counter order.
  - The device reserves counters before sending, and refuses replays.
  - Holding messages back is a denial of service the server can always
    commit (T38).
- **Status:** Fixed (2026-11-20). Withholding accepted.
- **Tests:** `api/identity-mailboxes.test.js`, `unit/contacts.test.js`,
  `unit/crypto-contacts.test.js`, `unit/store-contacts.test.js`.

**T18. Tampered app code is served.**
- **Actor:** A2, A3.
- **Data:** all of them.
- **Surface:** S3, S11.
- **Components:** C1, C2, C8, C9, C20.
- **Threat:** a compromised Cloudflare account or deploy serves
  JavaScript that sends keys or plain text away.
- **Impact:** everything, for every user who loads it.
- **Mitigation:**
  - Deploys only through `scripts/deploy.mjs`.
  - Strict CSP and Trusted Types (which limit where data can go, but not
    a tampered CSP).
  - No third-party code at run time.
  - This is inherent to end-to-end encryption on the web. Nothing like
    pinned releases exists.
- **Status:** Accepted.
- **Tests:** `walkthrough basics.mjs`, `unit/security-headers.test.js`.
  Manual: CF4, M1 in [security-testing.md](security-testing.md).

**T19. A malicious dependency or vendored library.**
- **Actor:** A7.
- **Data:** all of them.
- **Surface:** S3, S6.
- **Components:** C1, C2, C3.
- **Threat:** a compromised npm release of mediabunny, three.js, uqr,
  hpke-js or the AAC encoder ships malicious code.
- **Impact:** script running as the page or the Worker.
- **Mitigation:**
  - Exact version pins, vendored copies checked by `vendor.mjs --check`.
  - Libraries bundled only from named entries.
  - The AAC encoder sandboxed in its own Worker, with WebAssembly allowed
    only there.
  - A person must review an update.
- **Status:** Accepted.
- **Tests:** `unit/dependency-pins.test.js`,
  `unit/security-headers.test.js`. Manual: M2 in
  [security-testing.md](security-testing.md).

**T20. Hostile content in a share or message.**
- **Actor:** A4, A5.
- **Data:** DE40, DE41, DE47.
- **Surface:** S8.
- **Components:** C1, C2.
- **Threat:** crafted snapshots, profiles or messages.
- **Impact:** script injection, or the page hanging.
- **Mitigation:**
  - Strict readers: allow-lists, lengths, `fatal` UTF-8.
  - `textContent` only, with Trusted Types.
  - Links limited to http(s).
  - The reader drops a shared drawing or pose that is bigger than the
    server lets one be (`share-item.js`: the server's limits on lines,
    points and their totals, kept in step by unit tests). The save checks
    its shape again.
- **Status:** Mitigated. The size check fixed (2026-11-25). The share
  snapshot's reader made strict about UTF-8 (2026-12-02): it accepted bad
  text before.
- **Tests:** `walkthrough shares.mjs`, `unit/aliases.test.js`,
  `unit/contacts.test.js`, `unit/crypto-contacts.test.js`,
  `unit/crypto-share.test.js`, `unit/drawings.test.js`,
  `unit/links.test.js`, `unit/poses.test.js`, `unit/profile-share.test.js`,
  `unit/share-item.test.js`.

**T21. A push notification opens another site.**
- **Actor:** A2.
- **Data:** DE52.
- **Surface:** S9.
- **Components:** C4.
- **Threat:** `//evil.example` passed the "starts with /" check.
- **Impact:** a phishing page opened from a trusted notification.
- **Mitigation:** the service worker opens only a path on this site.
- **Status:** Fixed (2026-11-20).
- **Tests:** `unit/service-worker.test.js`.

**T50. The data key is sealed to someone else's escrow key.**
- **Actor:** A7, A2.
- **Data:** DE1, DE53.
- **Surface:** S6, S3.
- **Components:** C2, C8.
- **Threat:** a script in the page asks the crypto Worker to seal the
  data key to a key that it chose, or to the localhost test key, whose
  seed is in the repo. Or the server sends a different escrow public key.
- **Impact:** the data key, and so the journal, to whoever has that key.
- **Mitigation:**
  - The escrow public keys are in the app's code
    (`public/js/crypto/escrow-key.js`), never fetched from the API.
  - The crypto Worker picks its key by its own hostname when it starts.
    Its `escrow` operation takes no key, so a message cannot choose one.
  - The operation needs proof (a wrap and its secret, given just now), as
    every other wrap does.
  - A2 serving other code is T18.
- **Status:** Mitigated for A7. Accepted for A2 (T18).
- **Tests:** `unit/crypto-worker.test.js`, `unit/escrow.test.js`.

**T51. The server swaps or drops an escrow.**
- **Actor:** A2.
- **Data:** DE53.
- **Surface:** S2, S17.
- **Components:** C9, C10.
- **Threat:** the server gives the operator another account's escrow, or
  changes the key id in one, or deletes it.
- **Impact:** a swap: the operator opens the wrong account's key for the
  wrong person. A drop: the recovery fails.
- **Mitigation:** an escrow is bound to the user id and the key id
  (HPKE AAD), so a swapped or changed one does not open. A dropped one
  leaves the user where they were without operator recovery.
- **Status:** Mitigated (swap). Accepted (drop).
- **Tests:** `unit/escrow.test.js`.

**T55. The server moves or swaps a mark's record.**
- **Actor:** A2.
- **Data:** DE55, DE56.
- **Surface:** S18.
- **Components:** C9, C10.
- **Threat:** the server stores a record under another mark id, or
  answers a mark id with another account's record, so that a passed-on
  photo points to the wrong person. Or it says a new mark id is in use
  and keeps the device's record for another photo.
- **Impact:** the operator blames someone who did not pass the photo on.
- **Mitigation:** a record is sealed bound to its mark id and key id
  (HPKE AAD), so a moved one does not open. A used id makes the device
  pick a new one, and the device logs a mark before it shows the photo.
  The operator treats a record as a lead, never as proof (UC42).
- **Status:** Mitigated (a moved record). Accepted (a server that holds
  back records: the photo then does not open).
- **Tests:** `unit/mark.test.js`, `api/marks.test.js`, the walkthrough's
  share-items chunk.

#### Repudiation

**T22. No request logs to investigate abuse.**
- **Actor:** A1.
- **Data:** DE29.
- **Surface:** S1, S2.
- **Components:** C9.
- **Threat:** no one can trace abuse (flooding, misuse of shares)
  afterwards.
- **Impact:** weaker incident response.
- **Mitigation:** live `wrangler tail` during the abuse, rate limits,
  and per-account limits. No stored logs, by choice (privacy).
- **Status:** Accepted.
- **Tests:** `api/auth.test.js`, `api/feedback.test.js`,
  `api/media.test.js`, `api/rate-limits.test.js`, `api/shares.test.js`,
  `unit/release-config.test.js`. Manual: CF1, CF2, M6 in
  [security-testing.md](security-testing.md).

**T23. A contact denies having sent a message.**
- **Actor:** A4.
- **Data:** DE48.
- **Surface:** S8.
- **Components:** C2.
- **Threat:** messages are authenticated with a symmetric pair key, not
  signed.
- **Impact:** no proof of who sent a message.
- **Mitigation:** none, and none wanted: deniability suits a private
  journal.
- **Status:** Accepted.
- **Tests:** none: there is no mitigation (deniability is the design).

#### Information disclosure

**T24. The server reads format 1's plain metadata.**
- **Actor:** A2, A3.
- **Data:** DE30, DE34, DE35, DE36, DE43, DE44.
- **Surface:** S2, S12.
- **Components:** C9, C10, C12.
- **Threat:** titles, names, dates, ratings, places, streets, coordinates, the link
  graph, drawings' lines and poses' numbers are plain text in format 1.
- **Impact:** a detailed picture of someone's practice and partners.
- **Mitigation:** format 2 seals all of it, and format 1 accounts convert
  at their next unlock (`CONVERT_ON_UNLOCK`). Unconverted accounts stay
  exposed until they unlock.
- **Status:** Accepted, until conversion.
- **Tests:** `api/records.test.js`, `unit/convert-offer.test.js`,
  `unit/crypto-records.test.js`, `unit/release-config.test.js`.

**T25. The server learns format 2's metadata.**
- **Actor:** A2, A3.
- **Data:** DE38, DE39, DE29.
- **Surface:** S2.
- **Components:** C9, C10.
- **Threat:** what is left visible: record counts, kinds, versions, sizes
  (padded to 256 bytes), file sizes and timing.
- **Impact:** guesses about activity (how many ties, when).
- **Mitigation:** padding, and no request logs. Kinds and sizes are
  needed for quotas and sync.
- **Status:** Accepted.
- **Tests:** `unit/crypto-records.test.js`.

**T26. Who is connected to whom.**
- **Actor:** A2.
- **Data:** DE43, DE44, DE46, DE47.
- **Surface:** S1, S2.
- **Components:** C9, C10.
- **Threat:** format 1 connections record the pairing. Format 2 mailbox
  sends carry no session or sender, but arrive from an IP address.
- **Impact:** parts of the social graph.
- **Mitigation:**
  - Format 2 keeps no pairing on the server, and the release clean-up
    deleted format 1's.
  - Sends use `credentials: "omit"`, and the sender is not recorded.
  - IP addresses are not logged, though Cloudflare's edge sees them.
- **Status:** Mitigated. IP-level metadata accepted.
- **Tests:** `api/identity-mailboxes.test.js`,
  `api/release-cleanup.test.js`, `unit/release-config.test.js`,
  `unit/store-contacts.test.js`. Manual: CF2 in
  [security-testing.md](security-testing.md).

**T27. A share link leaks.**
- **Actor:** A5, A8.
- **Data:** DE11, DE40, DE41.
- **Surface:** S4, S7.
- **Components:** C1.
- **Threat:** the link is forwarded, kept in the browser's history, sent as
  a referrer, or seen over a shoulder.
- **Impact:** someone else reads the share.
- **Mitigation:**
  - The key is in the fragment, so it is never sent to the server.
  - The page removes it from the address on load, and `Referrer-Policy:
    no-referrer` is set.
  - Expiries and use limits, and one use by default for one person.
  - Revoking deletes the share at once.
- **Residual:** the browser's saved history from the first visit.
- **Status:** Mitigated. History accepted.
- **Tests:** `walkthrough share-items.mjs`, `walkthrough shares.mjs`,
  `api/shares.test.js`, `unit/crypto-share.test.js`,
  `unit/privacy-text.test.js`, `unit/security-headers.test.js`,
  `unit/shares-parse.test.js`. Manual: CF4 in
  [security-testing.md](security-testing.md).

**T28. Someone with the device reads the journal.**
- **Actor:** A6.
- **Data:** DE1, DE37, all of the journal.
- **Surface:** S7.
- **Components:** C1, C2, C5.
- **Threat:** the device is used or taken while unlocked or locked.
- **Impact:** journal disclosure.
- **Mitigation:**
  - It locks after 15 minutes idle, 5 minutes hidden, and on `pagehide`.
  - Locking ends the crypto Worker and revokes photo URLs.
  - The cache holds only sealed rows, and the key is non-extractable.
  - Unlocking needs user verification.
- **Residual:** an unlocked device in someone else's hands.
- **Status:** Mitigated.
- **Tests:** `walkthrough lock.mjs`, `walkthrough photos.mjs`,
  `api/auth.test.js`, `unit/cache-sync.test.js`, `unit/crypto-keys.test.js`,
  `unit/lock-rules.test.js`, `unit/lock.test.js`.

**T29. A malicious script in the page.**
- **Actor:** A7.
- **Data:** DE2, the journal in plain text.
- **Surface:** S6, S7, S5.
- **Components:** C1, C2.
- **Threat:** a script reads what is shown, calls the Worker's operations,
  or asks the authenticator for PRF output (the salt is public).
- **Impact:** journal disclosure, but not the key itself.
- **Mitigation:**
  - A strict CSP with Trusted Types, and no third-party code.
  - The Worker never returns a key.
  - Wrapping needs fresh proof.
  - PRF output needs a user-verified passkey prompt.
- **Status:** Accepted. It relies on T19's controls.
- **Tests:** `walkthrough basics.mjs`, `unit/crypto-keys.test.js`,
  `unit/crypto-worker.test.js`, `unit/prf-handling.test.js`,
  `unit/security-headers.test.js`, `unit/vault-core.test.js`.

**T30. PRF output left in page memory.**
- **Actor:** A7.
- **Data:** DE2.
- **Surface:** S7.
- **Components:** C1.
- **Threat:** PRF output held for a later unlock, or dropped without being
  handed over, stayed readable on the page.
- **Impact:** a later memory read gets an unlock secret.
- **Mitigation:** the page zeroes PRF output it will not hand to the Worker:
  replaced, given up on, on lock, after reauthentication, and when
  `proveIt` falls back to the code.
- **Status:** Fixed (2026-11-20).
- **Tests:** `unit/prf-handling.test.js`, `unit/vault-core.test.js`.

**T31. Backups expose data.**
- **Actor:** A2, A3.
- **Data:** DE50, DE21, DE57, and everything in DE23–DE52 as stored.
- **Surface:** S12.
- **Components:** C12, C14, C19.
- **Threat:** backups are stolen, or read by the operator.
- **Impact:** the same as reading D1, for 30 days back, including data
  since deleted.
- **Mitigation:**
  - X-Wing HPKE (ML-KEM-768 and X25519, AES-256-GCM), with only the
    public key on Cloudflare. A future quantum computer does not open a
    backup that someone copies today. The NNB1 backups from before the
    X-Wing release used RSA-OAEP-4096: they are gone after 30 days, but a
    copy taken before then stays open to a quantum computer.
  - The private keys (DE21, and DE57 for the older backups) are
    PBKDF2-600k sealed, off Cloudflare.
  - Journal content inside stays sealed.
  - Kept 30 days, which is documented in [PRIVACY.md](PRIVACY.md).
- **Status:** Accepted.
- **Tests:** `api/backup.test.js`, `unit/backup-cloud.test.js`,
  `unit/backup-lib.test.js`, `unit/privacy-text.test.js`. Manual: CF3, CF5,
  M3 in [security-testing.md](security-testing.md).

**T32. Journal details in feedback.**
- **Actor:** A3.
- **Data:** DE28.
- **Surface:** S2, S13.
- **Components:** C9, C15.
- **Threat:** feedback is plain text by design.
- **Impact:** the user discloses things by mistake.
- **Mitigation:** the form warns, and the email carries only the kind,
  version and time.
- **Status:** Accepted.
- **Tests:** `walkthrough settings.mjs`, `unit/feedback-mail.test.js`.

**T33. Push and outside services learn metadata.**
- **Actor:** A10, A8.
- **Data:** DE25, DE52.
- **Surface:** S9, S10.
- **Components:** C16, C17.
- **Threat:** push services see delivery timing. Google sees short links
  being followed.
- **Impact:** small metadata leaks.
- **Mitigation:**
  - Pushes carry fixed text, and the Worker encrypts them to the device.
  - Endpoints are limited to four hosts.
  - The Worker follows only short maps links. The device reads full ones.
- **Status:** Accepted.
- **Tests:** `api/push.test.js`, `unit/maps.test.js`,
  `unit/push-parse.test.js`, `unit/store-resources.test.js`,
  `unit/webpush.test.js`.

**T34. Guessing a recovery email.**
- **Actor:** A3, A2.
- **Data:** DE22.
- **Surface:** S11.
- **Components:** C10.
- **Threat:** testing a guessed email against the stored hash.
- **Impact:** learning that a known person uses the app.
- **Mitigation:** PBKDF2-SHA256 at 600,000 iterations with a per-account
  salt, so a single guess is affordable but bulk guessing is not.
- **Status:** Accepted.
- **Tests:** `unit/recovery-email.test.js`.

**T35. Exports and the recovery code left on the device.**
- **Actor:** A6.
- **Data:** DE3, DE51.
- **Surface:** S7, S14.
- **Components:** C1.
- **Threat:** plain exports, or a recovery code copied to the clipboard,
  are found.
- **Impact:** journal disclosure, or account takeover.
- **Mitigation:** the user's choice, and the app shows the recovery code once.
- **Status:** Accepted.
- **Tests:** `walkthrough account.mjs`.

**T47. The escrow private key is stolen.**
- **Actor:** A1, A2, A3.
- **Data:** DE1 of every account with operator recovery on, and so their
  journals.
- **Surface:** S11, S12, S17.
- **Components:** C19, C22.
- **Threat:** someone gets the seed file and its passphrase: from the
  operator's offline media, the operator's computer while it is in use,
  or the operator. With a copy of D1 (or a backup, with DE21), they open
  every escrow of that site.
- **Impact:** every escrowed journal at once, and the contacts of each
  (T54).
- **Mitigation:**
  - The seed stays offline, encrypted with a passphrase (PBKDF2-600k),
    apart from the passphrase. It is never on Cloudflare, in wrangler or
    in the repo (`escrow-keys.mjs` refuses a path in the repo).
  - Escrows are useless without D1 or a backup, which A1 does not have.
  - X-Wing, so a future quantum computer does not open escrows that are
    in old backups.
  - A new key pair: the app seals with the new key, and Account offers
    each escrowed account Update (UC41). Escrows still sealed to the old
    key stay openable with the old seed.
- **Status:** Accepted. Split custody (two people, each with a share of
  the seed) would stop one person alone. We chose not to build it yet.
- **Tests:** `walkthrough account.mjs`, `unit/escrow.test.js`,
  `unit/hpke.test.js`. Manual: CF3, M3 in
  [security-testing.md](security-testing.md).

**T48. The operator opens a journal without being asked.**
- **Actor:** A3 (curious, mistaken or coerced).
- **Data:** DE1, and the journal of any account with operator recovery on.
- **Surface:** S11, S17.
- **Components:** C19, C22.
- **Threat:** the operator opens an escrow without a request from its
  owner, with or without the script.
- **Impact:** the journal of an account that did not ask, read in plain
  text.
- **Mitigation:**
  - The user can turn operator recovery off (UC41). Sign-up says what it
    means under its tickbox. The policy says it too.
  - The script logs each recovery (DE54) and tells the account (DE26), but
    an operator acting outside policy can skip the script.
- **Status:** Accepted. Nothing in the design can stop the holder of C22.
- **Tests:** `walkthrough account.mjs`, `walkthrough basics.mjs`,
  `api/escrow.test.js`, `unit/privacy-text.test.js`.

**T53. Escrows stay in the backups.**
- **Actor:** A3, A2 with DE21.
- **Data:** DE53 in DE50.
- **Surface:** S12.
- **Components:** C12, C19.
- **Threat:** after the user turns operator recovery off, or deletes the
  account, the daily backups still hold the escrow for up to 30 days.
- **Impact:** the operator, with both private keys, can still open the
  journal as it was, for 30 days.
- **Mitigation:** each escrow is sealed twice (to C22, and in the backup
  to DE21). The Account dialog and the policy say so.
- **Status:** Accepted.
- **Tests:** `walkthrough account.mjs`, `api/backup.test.js`,
  `unit/privacy-text.test.js`.

**T57. The mark private key is stolen.**
- **Actor:** A1, A2, A3.
- **Data:** DE56, and so who opened which share's photos.
- **Surface:** S11, S12, S18.
- **Components:** C19, C23.
- **Threat:** someone gets the mark seed file and its passphrase. With a
  copy of D1 or a backup, they open every mark record: which accounts
  opened whose shared photos, and when.
- **Impact:** a list of who saw whose photos, for two years. The photos
  themselves stay sealed.
- **Mitigation:**
  - The seed stays offline, encrypted with a passphrase, apart from the
    escrow key (C22) and from the passphrase, as T47's.
  - The records are useless without D1 or a backup.
  - The log keeps a record for 730 days only.
- **Status:** Accepted.
- **Tests:** `unit/mark.test.js`, `api/marks.test.js`. Manual: CF3, M3 in
  [security-testing.md](security-testing.md).

#### Denial of service

**T36. Flooding the public routes.**
- **Actor:** A1.
- **Data:** DE48, DE49.
- **Surface:** S1.
- **Components:** C9, C13.
- **Threat:** floods of sign-in, link or mailbox requests.
- **Impact:** an unusable service or mailbox.
- **Mitigation:**
  - Per-IP rate limits.
  - Mailboxes cap waiting messages at 100, an account at 1,000 mailboxes,
    and a message at 200,000 characters, with messages deleted after 90
    days unfetched.
  - Link requests end after 5 minutes.
- **Status:** Mitigated.
- **Tests:** `api/auth.test.js`, `api/identity-mailboxes.test.js`,
  `api/link.test.js`, `api/rate-limits.test.js`,
  `unit/release-config.test.js`. Manual: CF1 in
  [security-testing.md](security-testing.md).

**T37. Exhausting storage.**
- **Actor:** A1 (own account), A4.
- **Data:** DE37, DE39, DE40, DE41.
- **Surface:** S2.
- **Components:** C10, C11.
- **Threat:** filling storage.
- **Impact:** cost, or other users affected.
- **Mitigation:**
  - A 1 GB quota checked inside each insert.
  - 50 live shares.
  - Format 1: 30 files on an item, 20 drawings or poses on an item. In
    format 2 the server cannot see which item a file or record is on, so
    only the page keeps to these limits. There, the 1 GB quota and the
    size of each record limit storage.
  - Feedback limited to 10 a day.
- **Status:** Mitigated.
- **Tests:** `api/drawings.test.js`, `api/feedback.test.js`,
  `api/files.test.js`, `api/media.test.js`, `api/poses.test.js`,
  `api/records.test.js`, `api/shares.test.js`.

**T38. The server withholds or deletes data.**
- **Actor:** A2.
- **Data:** all of it.
- **Surface:** S2.
- **Components:** C9, C10, C11.
- **Threat:** the server refuses to serve, or deletes, the journal.
- **Impact:** loss of availability or of data.
- **Mitigation:**
  - Exports, which the user keeps.
  - Daily backups, which the same operator controls.
  - The format 2 cache on each device.
- **Status:** Accepted.
- **Tests:** `api/backup.test.js`, `api/data-export.test.js`. Manual: CF5 in
  [security-testing.md](security-testing.md).

**T39. Spam from an open invite.**
- **Actor:** A5.
- **Data:** DE45, DE46, DE47.
- **Surface:** S1, S8.
- **Components:** C2, C9.
- **Threat:** anyone holding an unlimited invite creates contacts and
  mailboxes on the inviter's side.
- **Impact:** a cluttered People list, and up to 1,000 mailboxes.
- **Mitigation:** only a one-person invite can offer to connect. When
  the user ticks Connect, Share my profile sets "Who can use it" to one person.
  The store refuses any other (`connectingInvite`). The format 1 server
  refuses `connect` without `max_uses` 1. An invite for anyone made before
  stops connecting: the inviter's device ignores its acceptances and
  deletes its intro mailbox. A one-person invite ends once accepted, so it
  makes one contact at most. This narrows T7 too: a forwarded invite works
  only for whoever opens it first.
- **Status:** Fixed (2026-11-25).
- **Tests:** `walkthrough shares.mjs`, `api/connections.test.js`,
  `unit/store-contacts.test.js`.

**T40. Losing every secret loses the journal, and a key reset strands
format 2 data.**
- **Actor:** the user, after losing every passkey and the recovery code.
- **Data:** DE1, DE9, DE37, DE39.
- **Surface:** S2 (`/api/keys/setup` with `replace`), S17.
- **Components:** C2, C9, C10, C19, C22.
- **Threat:** with no secret left, nothing can open the data key. The
  only way on is a key reset. That empties format 1's encrypted fields,
  and it left format 2's records and identity key sealed under the old
  key.
- **Impact:** the whole journal lost. Records that cannot be opened, and
  an identity key that cannot be replaced.
- **Mitigation:**
  - **Operator recovery** (2026-12-02, on by default). At sign-up, or
    later from Account with proof, the crypto Worker seals the data key to
    the site's offline escrow key (C22). The operator can then give a new
    code that opens the journal (UC7). This brings new threats: T47–T54
    and P27–P29.
  - **The reset** (2026-11-25): its batch also deletes format 2's records
    (`resetStatements` in `src/records/db.js`). It marks each one deleted
    with the next seq, so other devices' caches drop it at their next
    sync. The batch also deletes the files' rows (their objects already
    go), the identity key, the mailboxes with their messages, and the
    escrow of the old key (T52). The journal then starts again: a new
    "Me", settings record and identity key at the next unlock. Contacts
    sending to the old mailboxes get a 404, as from someone who removed
    them.
- **Status:** Mitigated for accounts with operator recovery on. Accepted
  for accounts that turn it off: their journal is theirs alone, and so is
  the risk of losing it.
- **Tests:** `walkthrough account.mjs`, `api/auth.test.js`,
  `api/escrow.test.js`, `api/identity-mailboxes.test.js`,
  `unit/escrow.test.js`.

**T41. Two devices make an identity key at once.**
- **Actor:** ordinary use, or A2.
- **Data:** DE9.
- **Surface:** S2 (`PUT /api/identity`).
- **Components:** C2, C9.
- **Threat:** the second key quietly replaced the first. Invites already
  holding the old key then failed, and contacts' numbers drifted apart.
- **Impact:** broken connections.
- **Mitigation:** the server sets the key once (409 after that). The device that
  lost opens the stored key.
- **Status:** Fixed (2026-11-20).
- **Tests:** `api/identity-mailboxes.test.js`,
  `unit/store-identity.test.js`.

**T52. A key reset leaves an escrow of the old key.**
- **Actor:** the user (a key reset).
- **Data:** DE53.
- **Surface:** S2 (`/api/keys/setup` with `replace`).
- **Components:** C2, C9, C10.
- **Threat:** after a reset, the escrow still holds the old data key.
- **Impact:** an operator recovery gives a key that opens nothing, and the
  old key stays escrowed for nothing.
- **Mitigation:** the reset's batch always deletes the escrow. When
  operator recovery is on, the device sends a new escrow of the new key
  in the same batch.
- **Status:** Mitigated.
- **Tests:** `walkthrough account.mjs`, `api/escrow.test.js`.

**T56. Someone floods the mark log.**
- **Actor:** A1 (with an account), A7.
- **Data:** DE55, DE56.
- **Surface:** S18.
- **Components:** C9, C10, C13.
- **Threat:** a script posts marks without end, to fill D1 or to bury
  real records. Rows have no owner, so the account cannot be found from
  them afterwards.
- **Impact:** a full database (shared by every account), or a slow
  operator search.
- **Mitigation:** only a signed-in account can post. The server checks
  the shape (16 hex characters, one record length) and allows 120 a
  minute per account (`MARK_RATE_LIMIT`). The clean-up deletes each one
  after 730 days.
- **Status:** Mitigated.
- **Tests:** `api/marks.test.js`, `unit/mark.test.js`,
  `unit/release-config.test.js`.

#### Elevation of privilege

**T42. Reaching another account's data.**
- **Actor:** A1, A4.
- **Data:** everything stored.
- **Surface:** S2.
- **Components:** C9, C10.
- **Threat:** sending another account's ids (IDOR).
- **Impact:** reading or changing other accounts' rows.
- **Mitigation:**
  - Every query scoped with `owner_id = ?`.
  - Database triggers refuse links between different owners, and
    `owner_id` cannot change.
  - API tests for cross-account access.
  - No test scans the SQL for the scope: many statements are built from
    parts, and a scan missed half of them (2026-12-02). The triggers and
    the API tests are the check.
- **Status:** Mitigated.
- **Tests:** `api/auth.test.js`, `api/data-export.test.js`,
  `api/escrow.test.js`, `api/media.test.js`, `db/connections.test.js`,
  `db/records.test.js`, `db/schema.test.js`.

**T43. A recovery session reaches further than it should.**
- **Actor:** A1.
- **Data:** DE14.
- **Surface:** S2.
- **Components:** C9.
- **Threat:** a recovery or link session used beyond its purpose.
- **Impact:** access to the journal without a passkey.
- **Mitigation:** a recovery session lasts 15 minutes and is limited to
  the auth routes and three reads (`guard.js`). It becomes a full session
  only by registering a passkey.
- **Status:** Mitigated.
- **Tests:** `api/auth.test.js`, `api/link.test.js`, `api/media.test.js`,
  `api/push.test.js`, `unit/auth.test.js`.

**T44. The crypto Worker runs an inherited operation.**
- **Actor:** A7.
- **Data:** none directly.
- **Surface:** S6.
- **Components:** C2.
- **Threat:** looking up `"constructor"` and other inherited names as
  operations.
- **Impact:** unexpected code paths in the Worker.
- **Mitigation:** the Worker looks up only its own operations
  (`Object.hasOwn`).
- **Status:** Fixed (2026-11-20).
- **Tests:** `unit/crypto-worker.test.js`.

**T45. Following a short link is abused** (making the Worker fetch for an
attacker).
- **Actor:** A1.
- **Data:** none.
- **Surface:** S10.
- **Components:** C9, C17.
- **Threat:** the Worker fetches a URL the attacker chose.
- **Impact:** requests made from Cloudflare.
- **Mitigation:** the Worker accepts only Google Maps' own link hosts
  (`locations/maps.js`), and reads back only coordinates.
- **Status:** Mitigated.
- **Tests:** `api/resources.test.js`, `unit/maps.test.js`.

### Privacy threats (LINDDUN per element)

The threats above ask what an attacker can do to the system. The threats
below ask what the system, or anyone in it, can learn about people or do
to their privacy. They use LINDDUN, the method Shostack's book uses for
privacy. Its
seven categories, with their names in the book where they differ:

| Category | In the book | Asks whether someone can… |
|---|---|---|
| **Linking** | Linkability | tell that two things (accounts, actions, messages) belong to the same person, without knowing who |
| **Identifying** | Identifiability | tell who a person is |
| **Non-repudiation** | Non-repudiation | hold a person to something they did, against their wish |
| **Detecting** | Detectability | tell that something exists or happened, without reading it |
| **Data disclosure** | Disclosure of information | read personal data they should not |
| **Unawareness and unintervenability** | Content unawareness | leave a person unaware of what is held about them, or unable to act on it |
| **Non-compliance** | Policy and consent non-compliance | make the system do other than its policy, the law or a person's consent says |

We checked each kind of element in [architecture.md](architecture.md)'s
data flow diagram against the categories LINDDUN gives it:

| Element | Elements here | Checked for |
|---|---|---|
| External entities | The user, C16, C17, C18, C19 | Linking, Identifying, Unawareness |
| Processes | C1–C4, C7–C9, C13–C15, C20 | Linking, Identifying, Non-repudiation, Detecting, Data disclosure, Non-compliance |
| Data stores | C5, C6, C10–C12 | the same six |
| Data flows | every flow in the diagram | the same six |

Each threat names its category, the actor and the **data subject** (whose
privacy it is, from the table in question 1). Then it names the data, the
attack surface and the components. Last, it gives what happens, its
impact, what we do about it, and its status. Privacy threats are **P**n.

#### Linking

T24 (format 1's plain link graph) and T26 (who is connected to whom) are
also linking threats. This section does not repeat them.

**P1. The server links a share's opener to its owner.**
- **Category:** Linking.
- **Actor:** A2, A3.
- **Data subject:** DS1, DS4.
- **Data:** DE14, DE24, DE42.
- **Surface:** S2.
- **Components:** C9, C10.
- **Threat:** opening a share needs a session, so while it is open the
  server has both the opener's account and the owner's (and looks up
  whether they are connected, `connectionWith`).
- **Impact:** a server that recorded it would learn who reads whose
  shares, a social graph of the people sharing ties.
- **Mitigation:** nothing records it: the share keeps only its use count,
  there are no request logs, and the policy says opens are not recorded by
  whom.
- **Status:** Accepted. Revisit if opening without an account (view only)
  is ever wanted.
- **Tests:** `api/shares.test.js`, `unit/privacy-text.test.js`,
  `unit/release-config.test.js`. Manual: CF2 in
  [security-testing.md](security-testing.md).

**P2. Mailbox deliveries linked to their sender by IP and timing.**
- **Category:** Linking.
- **Actor:** A2, A8.
- **Data subject:** DS1, DS2.
- **Data:** DE24, DE29, DE46, DE47.
- **Surface:** S1.
- **Components:** C9, C10.
- **Threat:** a message is left without a session or cookie, and the
  mailbox does not record who wrote it, but its IP address and time match
  the sender's own signed-in requests.
- **Impact:** with T26, a server watching traffic could rebuild who is
  connected to whom.
- **Mitigation:** no request logs, `credentials: "omit"`, and nothing
  about the sender stored with the message.
- **Status:** Accepted (as T26).
- **Tests:** `api/identity-mailboxes.test.js`, `db/schema.test.js`,
  `unit/privacy-text.test.js`, `unit/release-config.test.js`,
  `unit/store-contacts.test.js`. Manual: CF2 in
  [security-testing.md](security-testing.md).

**P3. A person written about in two journals is linked by name.**
- **Category:** Linking.
- **Actor:** A2, A3.
- **Data subject:** DS3.
- **Data:** DE30, DE37.
- **Surface:** S2, S12.
- **Components:** C10, C12.
- **Threat:** in format 1 a person's name, and the ties they were on, are
  plain text, so the same "Alex" in two accounts' journals can be matched
  up. In format 2 a person is a sealed record with a random id, and
  cannot be.
- **Impact:** a profile of a person who never signed up, built from other
  people's journals.
- **Mitigation:** format 2. Format 1 accounts convert at their next unlock.
- **Status:** Accepted, until conversion (as T24).
- **Tests:** `api/convert-switch.test.js`, `api/records.test.js`,
  `unit/convert-offer.test.js`, `unit/release-config.test.js`.

**P4. A person's devices are linked to each other.**
- **Category:** Linking.
- **Actor:** A2, A10.
- **Data subject:** DS1.
- **Data:** DE19, DE24, DE25.
- **Surface:** S2, S9.
- **Components:** C9, C10, C16.
- **Threat:** every passkey, session and push subscription belongs to one
  account, so the server can tell which devices one person uses. Each
  push service sees only its own device.
- **Impact:** small: it is what an account is.
- **Mitigation:** sessions store no IP address or device description.
  Each push service sees only its own endpoint.
- **Status:** Accepted (needed to run the service).
- **Tests:** `api/push.test.js`, `db/schema.test.js`.

**P31. The mark log links a passed-on photo to an account.**
- **Category:** Linking.
- **Actor:** A3 (with C23), A2.
- **Data subject:** DS1, DS4.
- **Data:** DE55, DE56.
- **Surface:** S2, S18.
- **Components:** C2, C9, C10, C23.
- **Threat:** this is the mark's purpose, and its cost. The operator, with
  the offline key, can tell which account opened a share's photo. The
  server, at the moment of each post, sees which session logs a mark.
  The records outlive the account, because nothing ties them to it.
- **Impact:** an account named as the source of a passed-on photo. If the
  operator opened records without cause, a list of who saw whose photos.
- **Mitigation:**
  - Each record is sealed to the offline key, and its row has no owner,
    so a copy of D1 says nothing without the key.
  - No request logs, so the server keeps no note of who posted.
  - The clean-up deletes records after 730 days.
  - The policy says what the mark is, that the operator opens a record
    only for a photo passed on, and how long records last.
- **Status:** Accepted.
- **Tests:** `api/marks.test.js`, `unit/mark.test.js`,
  `unit/privacy-text.test.js`.

#### Identifying

T32 (journal details in feedback), T33 (push and outside services) and
T34 (guessing a recovery email) are also identifying threats.

**P5. Passkey names identify the account holder.**
- **Category:** Identifying.
- **Actor:** A2, A3.
- **Data subject:** DS1.
- **Data:** DE19.
- **Surface:** S2, S12.
- **Components:** C9, C10, C12.
- **Threat:** the user types a passkey's name at sign-up and when adding
  one, and the server stores it in plain text. People often write "Sam's iPhone".
- **Impact:** an otherwise anonymous account tied to a first name.
- **Mitigation:** the name is optional and the placeholder suggests "My
  phone". Nothing else asks for a name.
- **Status:** Open: seal the names, or ask in the hint not to use a real
  name.
- **Tests:** `walkthrough basics.mjs`, `unit/auth.test.js`.

**P6. Photos and videos identify the people in them.**
- **Category:** Identifying.
- **Actor:** A4, A5.
- **Data subject:** DS3.
- **Data:** DE32, DE39, DE40, DE41.
- **Surface:** S4, S8.
- **Components:** C1, C2.
- **Threat:** a photo shared, or sent to a connection, shows faces,
  tattoos and places, and the recipient can keep it.
- **Impact:** someone on a tie identified to people they did not choose.
- **Mitigation:**
  - The device redraws each photo, so it keeps no location, date or camera.
  - Photos and videos have their own tickbox when sharing.
  - The policy asks for only photos of people who agreed.
  - A photo passed on can be traced to the account that opened it (P30).
- **Status:** Accepted.
- **Tests:** `walkthrough photos.mjs`, `unit/privacy-text.test.js`,
  `unit/share-item.test.js`.

**P7. IP addresses identify users to Cloudflare.**
- **Category:** Identifying.
- **Actor:** A2, A8.
- **Data subject:** DS1, DS2.
- **Data:** DE29.
- **Surface:** S1, S2.
- **Components:** C9, C13.
- **Threat:** every request carries the device's IP address, which can
  point to a person or a household.
- **Impact:** an account tied to a place or a subscriber.
- **Mitigation:** not stored: no request logs, and the rate limiters count
  IPs in memory for a minute.
- **Status:** Accepted (inherent to serving the app).
- **Tests:** `unit/privacy-text.test.js`, `unit/release-config.test.js`.
  Manual: CF1, CF2 in [security-testing.md](security-testing.md).

#### Non-repudiation

T35 (plain exports on the device) is also a non-repudiation threat.

**P8. Deleting leaves evidence.**
- **Category:** Non-repudiation.
- **Actor:** A2, A3, or a legal demand.
- **Data subject:** DS1.
- **Data:** DE38, DE50.
- **Surface:** S2, S12.
- **Components:** C10, C12.
- **Threat:** a deleted format 2 record leaves a marker for good (its
  random id, kind and when). Backups and D1's own history keep deleted
  data for 30 days.
- **Impact:** proof that an account held, say, records of the kind
  "person" and deleted them, though not what they said.
- **Mitigation:** markers say nothing of the content. What is in a backup
  stays sealed as it was. The policy says all of this.
- **Status:** Accepted.
- **Tests:** `api/backup.test.js`, `api/records.test.js`,
  `db/records.test.js`, `db/schema.test.js`, `unit/privacy-text.test.js`.
  Manual: CF6 in [security-testing.md](security-testing.md).

**P9. The server can show an account shared something.**
- **Category:** Non-repudiation.
- **Actor:** A2, A3, or a legal demand.
- **Data subject:** DS1.
- **Data:** DE42, DE46.
- **Surface:** S2.
- **Components:** C10.
- **Threat:** a share's row names its owner, with when it was made and how
  often it was opened. A mailbox names its owner.
- **Impact:** evidence that an account shared a tie, plan, workshop or
  profile, and when.
- **Mitigation:** what was shared stays sealed. The server deletes a
  share's row when it ends. Mailboxes record no senders.
- **Status:** Accepted.
- **Tests:** `api/identity-mailboxes.test.js`, `api/shares.test.js`,
  `db/schema.test.js`, `unit/privacy-text.test.js`.

Contact messages are deniable by design. They are sealed under a key that
both contacts hold (DE10), so either can make one. Neither can prove to
anyone else that the other sent it. That is good for privacy, and
is why T23 (a contact denying a message) is accepted.

#### Detecting

T25 (format 2's metadata: kinds, sizes, sequence and times) is also a
detecting threat.

**P10. Unpadded sizes show how much was written.**
- **Category:** Detecting.
- **Actor:** A2, A3.
- **Data subject:** DS1, DS3.
- **Data:** DE31, DE33, DE40.
- **Surface:** S2, S12.
- **Components:** C10, C11.
- **Threat:** format 1's sealed fields, captions and share snapshots
  are not padded, so their length shows, for example whether a tie has
  notes and roughly how long they are.
- **Impact:** small, but it shows where there is more to read.
- **Mitigation:** the crypto Worker pads format 2's records to 256 bytes. Format 1
  accounts convert.
- **Status:** Accepted (a known limit from the audit).
- **Tests:** `api/convert-switch.test.js`, `unit/crypto-records.test.js`,
  `unit/release-config.test.js`.

**P11. Notifications show when something happens.**
- **Category:** Detecting.
- **Actor:** A10.
- **Data subject:** DS1, DS2.
- **Data:** DE25, DE52.
- **Surface:** S9.
- **Components:** C16.
- **Threat:** a push service sees when a device gets a notification, so
  when a connection sent something.
- **Impact:** a pattern of contact between people, without who or what.
- **Mitigation:** off unless turned on, per device and kind. Fixed text
  with no sender, encrypted to the device.
- **Status:** Accepted.
- **Tests:** `walkthrough push.mjs`, `api/push.test.js`,
  `unit/push-parse.test.js`, `unit/push-rules.test.js`,
  `unit/webpush.test.js`.

**P12. Telling whether a share, mailbox or account exists.**
- **Category:** Detecting.
- **Actor:** A1, A5.
- **Data subject:** DS1.
- **Data:** DE16, DE42, DE46.
- **Surface:** S1, S2.
- **Components:** C9.
- **Threat:** answers that differ could show that a share id, a mailbox or
  an account exists.
- **Mitigation:**
  - An ended share and an unknown one give the same 404.
  - A wrong mailbox token and an unknown mailbox give the same 404.
  - A recovery code that does not work gives one message for all reasons.
- **Status:** Mitigated.
- **Tests:** `api/auth.test.js`, `api/identity-mailboxes.test.js`,
  `api/shares.test.js`, `unit/privacy-text.test.js`.

**P13. Usage statistics show who is active.**
- **Category:** Detecting.
- **Actor:** A3.
- **Data subject:** DS1.
- **Data:** DE19, DE24, DE38.
- **Surface:** S11.
- **Components:** C19, C20, C10.
- **Threat:** the policy's usage statistics come from when passkeys and
  sessions were last used, and how many records of each kind accounts
  have. Run per account, they would show one person's activity.
- **Impact:** when someone uses the app, and how much.
- **Mitigation:** the policy limits them to totals and spreads, never
  combined with anything outside the app.
- **Status:** Accepted (it rests on the operator keeping to the policy, as
  A3 is assumed to).
- **Tests:** `unit/privacy-text.test.js`.

**P25. Opening a link tells the site.**
- **Category:** Detecting.
- **Actor:** A10.
- **Data subject:** DS1, DS3.
- **Data:** DE31, DE37.
- **Surface:** S16.
- **Components:** C1, C21.
- **Threat:** Open link on a person's alias, or an album, event or maps
  link, opens the site in the user's browser. The site sees the user's IP
  address, browser and the time, and so that someone looked at that
  profile or page. A tracking link from another account (T46) can also
  tell its sender when it was opened.
- **Impact:** an outside site can see interest in a person or a place,
  and can link it to the user's own account on that site.
- **Mitigation:** nothing opens until the user taps it. The browser sends
  no referrer, so the site does not learn that the visit came from
  nōtonawa. The app fetches nothing for a preview. Cards show the platform's logo, not a link.
- **Status:** Accepted: it is what opening a link does.
- **Tests:** `walkthrough people.mjs`, `unit/security-headers.test.js`.
  Manual: CF4 in [security-testing.md](security-testing.md).

#### Data disclosure

T24–T35 cover disclosure to the server, the operator, a link holder,
someone with the device, a script, backups, feedback, outside services
and exports. One more:

**P14. Other people's details travel in shares.**
- **Category:** Data disclosure.
- **Actor:** A4, A5.
- **Data subject:** DS3.
- **Data:** DE40, DE47.
- **Surface:** S4, S8.
- **Components:** C1, C18.
- **Threat:** a shared tie or workshop lists the people on it by name and
  role, and a shared profile what its owner ticked. The people named
  were not asked.
- **Impact:** someone's part in a tie, a sex-life detail, told to a
  stranger.
- **Mitigation:**
  - The owner ticks each field to share.
  - People go as names only, never their cards or notes.
  - The policy asks people to share only what the others would be
    comfortable with.
- **Status:** Accepted.
- **Tests:** `unit/privacy-text.test.js`, `unit/profile-share.test.js`,
  `unit/share-item.test.js`.

**P28. The operator can be made to open a journal.**
- **Category:** Data disclosure.
- **Actor:** A3 (coerced), and whoever compels them: a court order, or
  someone with power over the operator.
- **Data subject:** DS1, DS2, DS3.
- **Data:** DE1, and the journal of an account with operator recovery on.
- **Surface:** S17.
- **Components:** C19, C22.
- **Threat:** before operator recovery, the operator could truthfully say
  that they cannot open any journal. With an escrow, they can, so they
  can be ordered to.
- **Impact:** a journal about people's sex lives disclosed, without its
  owner's knowledge if the order forbids telling them.
- **Mitigation:** the policy says that we can open an escrowed journal,
  and when. Turning operator recovery off removes the escrow (and, after
  30 days, the backups' copies).
- **Status:** Accepted.
- **Tests:** `walkthrough account.mjs`, `api/backup.test.js`,
  `api/escrow.test.js`, `unit/privacy-text.test.js`.

**P30. A recipient screenshots a shared photo or video and passes it on.**
- **Category:** Data disclosure.
- **Actor:** A4, A5.
- **Data subject:** DS1, DS3.
- **Data:** DE41, and DE32 or DE39 for the copy added.
- **Surface:** S4, S8.
- **Components:** C1, C2, C18.
- **Threat:** whatever a screen shows can be kept: a screenshot, a screen
  recording or another phone. The recipient posts it, or sends it on,
  far beyond the person it was shared with.
- **Impact:** the people in the photo identified to strangers, with no
  way to tell who leaked it.
- **Mitigation:** the crypto Worker puts an invisible mark (DE55) into
  each shared photo it opens, and logs its record (DE56) first. The mark
  survives a screenshot, scaling to between about 0.4 and 1.3 times,
  cropping and JPEG at quality 60. A video added to a journal gets the
  same mark in every frame, stronger and on larger chips. The reader adds
  the frames together, so the mark survives H.264 at 1.2 Mbps in a copy
  of the file or a screen recording.
  With UC42 the operator learns which account opened the photo or video.
  This deters, and it traces. It does not stop a leak:
  - A changed client can skip the mark, and strong edits (blur, rotation,
    a photo of a screen) can break it.
  - A thumbnail screenshot at half size or smaller rarely reads.
  - A video copy encoded again at a low bitrate (below about 0.6 Mbps)
    loses the mark. The `/open` preview shows only a video's thumbnail.
  - A screenshot of one video frame holds the mark only by chance. The
    H.264 encode removes most of it from each frame, most where the
    picture moves. Two real phone videos read from the mean of 30 frames
    (z = 8.4 and 13.2), but only 2 of 12 single frames read.
  - Production and dev have no mark key yet, so they mark nothing.
- **Status:** Partly mitigated.
- **Tests:** `walkthrough share-items.mjs`, `unit/mark-embed.test.js`,
  `unit/mark.test.js`.

#### Unawareness and unintervenability

**P15. People written about do not know, and cannot act.**
- **Category:** Unawareness and unintervenability.
- **Actor:** none: it is the design.
- **Data subject:** DS3.
- **Data:** DE30, DE31, DE37.
- **Surface:** S2.
- **Components:** C1, C10.
- **Threat:** a journal holds notes about partners and others, including
  their sex lives, who are not told and cannot see, correct or delete it.
  If they are users too, nothing tells them, by design.
- **Impact:** special-category data about people outside the service, out
  of their control.
- **Mitigation:** sealed, so neither the server nor the operator can read
  it or use it. The policy asks users to record only what the others
  would be comfortable with, and to remove it if asked.
- **Status:** Accepted (inherent to a private journal).
- **Tests:** `walkthrough contacts.mjs`, `walkthrough people.mjs`,
  `walkthrough photos.mjs`, `api/encryption.test.js`,
  `unit/privacy-text.test.js`.

**P16. Profile updates keep reaching connections.**
- **Category:** Unawareness and unintervenability.
- **Actor:** none: it is the design.
- **Data subject:** DS1.
- **Data:** DE45, DE47.
- **Surface:** S8.
- **Components:** C1, C2, C18.
- **Threat:** once the user shares a profile with a connection, the device
  sends a later change to "Me" to them again, with the same fields.
- **Impact:** a change meant for oneself (a new alias, a city) reaches
  every connection who got the profile.
- **Mitigation:** the share-back dialog says so ("When you change your
  profile later, they get the same fields again"), and so does the
  policy. The user chooses the fields for each connection, and removing a
  connection stops it.
- **Status:** Mitigated.
- **Tests:** `walkthrough contacts.mjs`, `unit/contacts.test.js`,
  `unit/privacy-text.test.js`, `unit/store-contacts.test.js`.

**P17. Revoking or removing does not take back copies.**
- **Category:** Unawareness and unintervenability.
- **Actor:** A4, A5.
- **Data subject:** DS1, DS3.
- **Data:** DE40, DE41, DE45.
- **Surface:** S4, S8.
- **Components:** C1, C18.
- **Threat:** what someone added from a share stays in their journal after
  it is revoked, and a removed connection keeps the card made from my
  profile.
- **Impact:** a person cannot take back what they shared.
- **Mitigation:** the policy says so. Removing a connection can clear the
  About I shared from their card. A photo kept and passed on carries its
  mark (P30).
- **Status:** Accepted (anything shown to someone can be kept).
- **Tests:** `api/connections.test.js`, `unit/privacy-text.test.js`,
  `unit/store-contacts.test.js`.

**P18. Not everything held about an account can be seen.**
- **Category:** Unawareness and unintervenability.
- **Actor:** none: it is the design.
- **Data subject:** DS1.
- **Data:** DE24, DE25, DE38, DE46.
- **Surface:** S2.
- **Components:** C1, C9.
- **Threat:** the export holds the journal, passkeys, notices, feedback,
  shares and settings, but not sessions, push subscriptions, mailboxes or
  record metadata. Account shows the sessions, and Settings this device's
  notifications.
- **Impact:** the account holder cannot see all the metadata the server
  keeps on them in one place.
- **Mitigation:** what is missing is described in the policy, and is
  metadata the server needs to run the account.
- **Status:** Open: add sessions and push subscriptions to the export's
  account part.
- **Tests:** none yet: open. The fix comes with a test in
  `test/api/data-export.test.js`.

**P19. A converted account's older copy lingers.**
- **Category:** Unawareness and unintervenability.
- **Actor:** A2, A3.
- **Data subject:** DS1, DS3.
- **Data:** DE30, DE50.
- **Surface:** S12.
- **Components:** C10, C12.
- **Threat:** after converting, backups and D1's history still hold the
  format 1 journal, with its plain metadata (T24), for 30 days.
- **Impact:** a month in which the older, partly readable copy still
  exists.
- **Mitigation:** the policy says so. The Worker seals backups, and deletes
  them after 30 days.
- **Status:** Accepted.
- **Tests:** `api/backup.test.js`, `unit/privacy-text.test.js`. Manual: CF5,
  CF6 in [security-testing.md](security-testing.md).

**P27. Users may not know that the operator can open their journal.**
- **Category:** Unawareness and unintervenability.
- **Actor:** none: a default.
- **Data subject:** DS1, and through their journal DS2 and DS3.
- **Data:** DE53.
- **Surface:** S15, S17.
- **Components:** C1, C8.
- **Threat:** operator recovery is on unless the user unticks it at
  sign-up. Someone who signs up quickly may not notice it.
- **Impact:** a user who thinks only they can open the journal, while the
  operator can.
- **Mitigation:**
  - The tickbox says what it does, and the text under it says "we can
    open your journal". Account shows it, and turning it off is one
    click.
  - Existing accounts start with it off. A notice tells them that it
    exists.
  - The policy says it, and everyone agrees to the policy again.
- **Status:** Mitigated.
- **Tests:** `walkthrough account.mjs`, `walkthrough basics.mjs`,
  `api/auth.test.js`, `api/escrow.test.js`, `unit/consent.test.js`. Manual:
  M5 in [security-testing.md](security-testing.md).

#### Non-compliance

Checked against [PRIVACY.md](PRIVACY.md), and the consent people give at
sign-up. Whether something is lawful is for the operator and their
advisers. These threats are where the app and its policy do not agree,
or maybe do not agree.

**P20. The policy has a placeholder.**
- **Category:** Non-compliance.
- **Actor:** none: an editing slip.
- **Data subject:** DS1.
- **Data:** all of them.
- **Surface:** S15.
- **Components:** C8.
- **Threat:** "Where your data is stored" reads "in North America [and the
  database in enam]", a note left in the published policy.
- **Impact:** the policy does not clearly say where the database is.
- **Mitigation:** none yet.
- **Status:** Open: say where the database is (D1's location hint), and
  rebuild `privacy.html`.
- **Tests:** `unit/privacy-text.test.js`.

**P21. Format 1 can record who is connected to whom.**
- **Category:** Non-compliance.
- **Actor:** A2, A3.
- **Data subject:** DS1, DS2.
- **Data:** DE43, DE44.
- **Surface:** S2.
- **Components:** C9, C10.
- **Threat:** the policy says the server keeps no record of who is
  connected to whom. Format 1's `connections` and `connection_offers`
  tables do record it, and their routes still serve format 1 accounts.
- **Impact:** the policy's promise would break if a format 1 account
  connected.
- **Mitigation:** the release clean-up deleted format 1's connections and
  offers, and with `CONVERT_ON_UNLOCK` on, a format 1 account sees only
  the Convert view after unlocking, so it cannot make one.
- **Status:** Mitigated by configuration. Removing format 1's connection
  routes would make it hold by construction.
- **Tests:** `api/convert-switch.test.js`, `api/release-cleanup.test.js`,
  `unit/release-config.test.js`.

**P22. Explicit consent is part of agreeing to the policy.**
- **Category:** Non-compliance.
- **Actor:** none: it is the design.
- **Data subject:** DS1, DS3.
- **Data:** DE23, DE37.
- **Surface:** S1, S15.
- **Components:** C1, C9.
- **Threat:** the policy relies on explicit consent for special-category
  data (sex lives), given at sign-up. That consent is the one tick "I
  agree to the privacy policy", and is withdrawn only by deleting data or
  the account.
- **Impact:** a consent bundled with a policy agreement may not count as
  explicit consent under the GDPR.
- **Mitigation:** the policy states the basis and how to withdraw.
- **Status:** Open: a separate tick for the sensitive data, for the
  operator to decide.
- **Tests:** none yet: open. The fix comes with tests of `parseSignUp` and
  of sign-up.

**P23. People written about have nowhere to go.**
- **Category:** Non-compliance.
- **Actor:** none: it is the design.
- **Data subject:** DS3.
- **Data:** DE30, DE31, DE37.
- **Surface:** S15.
- **Components:** C19.
- **Threat:** someone who learns they are in a user's journal cannot have the
  operator find, correct or delete it: it is sealed, and the operator cannot
  tell whose journal it is in. The policy does not say what happens to such
  a request.
- **Impact:** a data subject request that cannot be met, without saying
  why.
- **Mitigation:** none in the policy yet. The design means that the operator
  holds nothing readable about them.
- **Status:** Open: say in the policy that such requests go to the
  journal's owner, and why.
- **Tests:** none yet: open, and only policy text.

**P24. The policy does not say the service is for adults.**
- **Category:** Non-compliance.
- **Actor:** none: an omission.
- **Data subject:** DS1.
- **Data:** DE23.
- **Surface:** S15.
- **Components:** C9.
- **Threat:** sign-up needs a tick on "I'm 18 or older" (refused
  otherwise, `src/auth/parse.js`), but the policy does not say the service
  is for adults only.
- **Impact:** the policy is silent on who it collects data from.
- **Mitigation:** the sign-up check itself.
- **Status:** Open: one sentence in the policy.
- **Tests:** `walkthrough basics.mjs`, `api/auth.test.js`,
  `unit/auth.test.js`.

**P26. The policy does not name the name settings.**
- **Category:** Non-compliance.
- **Actor:** none: an omission.
- **Data subject:** DS1.
- **Data:** DE23, DE37.
- **Surface:** S15.
- **Components:** C9, C10.
- **Threat:** migration 0037 added two settings: how a person's scene name
  shows (first, last or only), and whether cards show a location's name
  or nickname. A format 2 account keeps them in its sealed settings
  record. But the policy lists only "role names and the poser's body" in
  that record. A format 1 account keeps them on the account
  row (DE23), readable by the server until it converts. The policy's "A
  few settings" readable by the server names only the mode, the release
  notes seen and the welcome.
- **Impact:** small: the settings say nothing about the journal. But the
  policy's list of what is stored is incomplete, and the threats are
  checked against it.
- **Mitigation:** format 1 accounts convert at their next unlock, and
  their settings then move into the sealed record.
- **Status:** Open: name both settings in the policy's settings record.
- **Tests:** `unit/convert-plan.test.js`.

**P29. The policy promised that we can never read a journal.**
- **Category:** Non-compliance.
- **Actor:** none: a change of design.
- **Data subject:** DS1, DS3.
- **Data:** DE1, DE53.
- **Surface:** S15.
- **Components:** C8.
- **Threat:** the policy said "we can't read your journal under any
  circumstances", and that we cannot restore a lost journal. Operator
  recovery makes both untrue for escrowed accounts. It also lets the
  controller open special-category data (sex lives).
- **Impact:** a policy that is no longer true, and consent given to a
  different promise.
- **Mitigation:** the policy rewritten for operator recovery, and a new
  version that everyone must agree to again before they can change their
  journal. A user who has not agreed can turn operator recovery off, but
  not on.
- **Status:** Mitigated once the new policy is released.
- **Tests:** `walkthrough account.mjs`, `api/escrow.test.js`,
  `api/notices-consent.test.js`, `unit/consent.test.js`. Manual: M5 in
  [security-testing.md](security-testing.md).

## 3. What are we going to do about it?

Each threat above has its mitigation and status. In summary, for the
security threats:

- **Fixed in the 2026-11-20 audit:** T4, T5, T9, T10, T12, T13, T16 (for
  shares), T17, T21, T30, T41, T44. Each has a test that would have
  caught it (unit, API or walkthrough).
- **Fixed since:** T7 (proof of possession), T39 (only one-person
  invites connect), T20's size check and T40 (a reset clears format 2),
  2026-11-25.
- **Fixed while we added a test for each mitigation (2026-12-02):** T20
  (the share snapshot's reader accepted text that is not UTF-8) and T11
  (the recovery script refused an account with no recovery email only
  when operator recovery was on).
- **Changed by operator recovery (2026-12-02):** T40 is Mitigated for
  accounts with it on. It adds T47–T54: T50 and T52 Mitigated (T50 for
  A7), the rest Accepted. The holder of the escrow private key can open
  every escrowed journal (goal 1's exception).
- **Open:** none.
- **Added by the mark on shared photos (2026-12-03):** T55 and T56
  Mitigated (T55 for a moved record), T57 Accepted.
- **Worth doing next for operator recovery:** a waiting period that a
  signed-in device can cancel (T49), and split custody of the escrow
  private key (T47, T48).
- **Accepted:**
  - T11, T14, T15, T18, T19, T22–T25, T29, T31–T35, T38, T46, T47–T49,
    T51 (a drop), T53 and T54, for the reasons given.
  - Mostly because they are inherent to a web app, needed to run the
    service, or temporary until format 1 accounts convert.

And for the privacy threats:
- **Open, worth doing next:**
  - **P20.** The placeholder in the policy's "Where your data is stored".
  - **P22.** A separate tick at sign-up for consent to the sensitive data.
  - **P23** and **P24.** A sentence each in the policy: what happens to a
    request from someone written about, and that the service is for
    adults.
  - **P26.** The two name settings in the policy's list of what the
    settings record holds.
  - **P5.** Sealing passkey names, or a hint not to use a real name.
  - **P18.** Sessions and push subscriptions in the export.
  - P20, P22, P23, P24 and P26 change [PRIVACY.md](PRIVACY.md), so a new policy
    version (`scripts/privacy-html.mjs`), with consent asked again where
    the change needs it.
- **Mitigated:** P12, P16, P21 (by configuration, until format 1's
  connection routes go), P27, and P29 once the new policy is released.
- **Accepted:** P28: an escrowed journal can be ordered open. The user
  can turn operator recovery off.
- **Partly mitigated:** P30: the mark deters and traces a passed-on photo
  or video, but cannot stop one. Worth doing next: the mark keys for
  production and dev.
- **Accepted:** P31: the mark log's records, sealed to the offline key,
  link a passed-on photo to an account for 730 days.
- **Accepted:** P1–P4, P6–P11, P13–P15, P17, P19 and P25: inherent to sharing or
  to a private journal about other people, needed to run the service,
  disclosed in the policy, or until format 1 accounts convert.

## 4. Did we do a good job?

- **Tests:** each threat has a **Tests** line. It names the automated
  tests whose titles start with the threat's id (`it("T20: …")` and
  walkthrough checks), and the manual checks in
  [security-testing.md](security-testing.md). Local tests come first. A
  check needs Cloudflare or a person only when no local test can do it.
  `test/unit/privacy-text.test.js` checks that [PRIVACY.md](PRIVACY.md)
  still makes the promises that the privacy threats rely on.
- **How we checked this:**
  - A read-only audit of every crypto flow in three passes: keys and
    sign-in, encryption at rest, and flows between accounts and devices.
  - We checked each finding against the code before we listed it.
  - We checked the fixes with `npm run check` and the walkthrough on
    format 1 and format 2 accounts (`npm run test:ui`).
  - The privacy threats (2026-11-25): each claim checked against the code
    (for example `src/shares/routes.js` for who opens a share,
    `src/data/shape.js` for what the export holds, `src/auth/parse.js` for
    the age check) and against [PRIVACY.md](PRIVACY.md).
  - The refresh (2026-11-30): each upstream commit since the first
    version checked for new data, flows, links and trust boundaries.
    Migrations 0036 and 0037 add only sealed fields, with three
    exceptions. A location's street and a person's default flag are plain
    in format 1 (as DE30). The two name settings are on the account row in
    format 1, and the policy does not name them (P26). The new outside
    flow is the links the user opens (T46, P25).
  - Operator recovery (2026-12-02): every new element (C22, DE53, DE54,
    UC41, S17) checked against STRIDE and LINDDUN. The claims checked
    against the code: `public/js/crypto/escrow.js`, `vault-core.js`'s
    `escrow`, `src/keys/routes.js`, `src/consent/parse.js` and
    `scripts/recovery-code.mjs`. A walkthrough runs a whole operator
    recovery with the localhost key.
- **Coverage:** we checked every element in [architecture.md](architecture.md)'s
  diagram against all six STRIDE categories, and against the LINDDUN
  categories for its kind of element. We also checked the privacy threats against
  each promise in [PRIVACY.md](PRIVACY.md) and the sign-up consent. Every
  sensitive use case has a sequence diagram above.
- **Not covered:**
  - The internals of vendored libraries (hpke-js, mediabunny, the AAC
    encoder) and of `@simplewebauthn/server`.
  - Browser and authenticator bugs.
  - Cloudflare's own security.
  - No one did an independent review, and no one audited the
    cryptographic libraries.
- **Revisit when:**
  - a change adds a flow, data element, route, outside service or trust
    boundary
  - a crypto format or dependency changes
  - [PRIVACY.md](PRIVACY.md) changes, or what the app collects, stores or
    can read changes
  - someone fixes an open threat (update its status)

  And at least once a year.
