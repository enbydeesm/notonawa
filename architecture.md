# nōtonawa: architecture

How we built the app, where each part runs, every piece of data it
handles, and every use case. This file is the "What are we working on?"
half of the threat model ([threat-model.md](threat-model.md), security
and privacy threats). The threat model uses the ids in this file for the
components (**C**n), data elements (**DE**n) and use cases (**UC**n).
[CLAUDE.md](CLAUDE.md) has the code layout file by file.
[considerations.md](considerations.md) gives the reasons for the design.

## Overview

nōtonawa is a private rope journal, a single-page web app. The server is a
Cloudflare Worker over a D1 (SQLite) database and two R2 buckets. The
journal is end-to-end encrypted: the browser seals it before it sends it,
and only the browser opens it. There is one exception, on by default and
the user's to turn off: operator recovery. The data key is also sealed to
an offline operator key, so the operator can restore a journal whose owner
lost every passkey and the recovery code (UC7, UC41). The encryption key lives, non-extractable,
in a dedicated Web Worker (the crypto Worker). The server stores only
ciphertext, and the metadata it needs to route and limit requests.

There are two journal formats. **Format 1** (the original) keeps each item
as rows in D1. It seals the notes, descriptions and links field by field,
and keeps the titles, names, dates and ratings in plain text. **Format 2**
keeps each item as one sealed record, and photos and videos as sealed
files whose keys are only inside records. Every new account since the
encrypt-everything release uses format 2, and format 1 accounts change to
it when they convert. In format 2 the server can see an item's kind, size
and version, but not what it says.

Accounts sign in with passkeys (WebAuthn). A passkey's PRF output unlocks
the journal. A recovery code, shown once, both signs in and unlocks.
Accounts can connect to each other (format 2: through post-quantum X-Wing
identity keys and sealed mailboxes). They can share items through links
whose key is in the URL fragment. They can sign in on a new device from
one that is signed in.

### Trust boundaries

| Boundary | Inside | Trusted for |
|---|---|---|
| **TB1, the user's device** | The page, the crypto Worker, the AAC encoder Worker, the service worker, IndexedDB, localStorage, the passkey authenticator | Everything: it holds the keys and sees the journal in plain text |
| **TB2, the crypto Worker** (inside TB1) | The data key, item and file keys, the identity seed, pair keys | Keys never leave it unsealed. The page asks it to seal and open whole records |
| **TB3, Cloudflare** | Static assets, the API Worker, D1, R2, rate limiters, cron, Email Routing, the control plane | Availability, ordering, and enforcing access rules. **Not trusted** with the journal: the design assumes it may be malicious or compromised, and only ciphertext and metadata cross into it |
| **TB4, outside services** | Push services, Google Maps' short-link hosts, the sites the user opens from a link (C21) | Nothing beyond delivery: they see only what is needed to deliver, or what the user's browser sends when the user opens a link |
| **TB5, other accounts** | Connected accounts' devices, anyone holding a share link | Only what was deliberately sent to them |
| **TB6, the operator** | The operator's computer and scripts, the Cloudflare account, the backup private key, the offline escrow private key (C22), the offline mark private key (C23) | Running the service. The operator can read what the server can (metadata). With C22, also the journal of an account with operator recovery on: trusted to open one only when its owner asks. With C23, which account opened a shared photo that someone passed on |

## Data flow diagram

```mermaid
flowchart LR
  subgraph TB1["TB1: the user's device (browser)"]
    direction TB
    Page["C1 Page (single-page app)"]
    subgraph TB2["TB2: crypto Worker"]
      Vault["C2 Crypto Worker<br/>data key, item keys,<br/>identity seed, pair keys"]
    end
    AAC["C3 AAC encoder Worker<br/>(WebAssembly)"]
    SW["C4 Service worker<br/>(push only)"]
    IDB[("C5 IndexedDB cache<br/>sealed records")]
    LS[("C6 localStorage<br/>theme, banner flags")]
    Auth["C7 Passkey authenticator<br/>(PRF)"]
  end

  subgraph TB3["TB3: Cloudflare"]
    direction TB
    Assets["C8 Static assets<br/>+ _headers CSP"]
    API["C9 API Worker"]
    D1[("C10 D1 database")]
    R2P[("C11 R2 photos bucket")]
    R2B[("C12 R2 backups bucket")]
    RL["C13 Rate limiters"]
    Cron["C14 Cron triggers"]
    Mail["C15 Email Routing"]
    CP["C20 Cloudflare control plane<br/>(account API, dashboard)"]
  end

  subgraph TB4["TB4: outside services"]
    Push["C16 Push services"]
    Maps["C17 Google Maps<br/>short links"]
    Sites["C21 Linked sites<br/>(opened by the user)"]
  end

  subgraph TB5["TB5: other accounts"]
    Other["C18 Connected accounts'<br/>devices / link holders"]
  end

  subgraph TB6["TB6: operator"]
    Ops["C19 Operator scripts<br/>+ backup private key"]
    Escrow[("C22 Escrow private key<br/>(offline media)")]
    MarkKey[("C23 Mark private key<br/>(offline media)")]
  end

  Page -- "HTML, JS, CSS" --- Assets
  Page <-- "seal / open requests<br/>(plain text in, ciphertext out)" --> Vault
  Page <-- "PCM audio / AAC" --> AAC
  Page <-- "WebAuthn: assertion,<br/>PRF output" --> Auth
  Page --- LS
  Vault <-- "sealed rows" --> IDB
  Page <-- "HTTPS JSON:<br/>sessions, sealed fields,<br/>shares, mailboxes,<br/>escrow (sealed to C22)" --> API
  Vault <-- "HTTPS: /api/sync, /api/records,<br/>files, photos, share files,<br/>marks (sealed to C23)" --> API
  API --- RL
  API <-- "SQL" --> D1
  API <-- "objects" --> R2P
  Cron --> API
  API -- "sealed daily backup" --> R2B
  API -- "kind/version/time only" --> Mail
  API -- "RFC 8291 encrypted push<br/>(fixed text)" --> Push
  Push --> SW
  API -- "follow short link" --> Maps
  Page -- "the user opens a link<br/>(new tab, no referrer)" --> Sites
  Other -- "sealed mailbox messages<br/>(no session)" --> API
  Other -- "share links, the key<br/>in the fragment" --> Page
  Ops -- "wrangler: deploys,<br/>D1 SQL, secrets" --> CP
  CP -- "Worker code,<br/>secrets, vars" --> API
  CP -- "static files" --> Assets
  CP -- "D1 queries,<br/>migrations" --> D1
  R2B -- "download" --> Ops
  Escrow -- "seed, with its passphrase<br/>(operator recovery only)" --> Ops
  MarkKey -- "seed, with its passphrase<br/>(a passed-on photo only)" --> Ops
```

## Components

### On the user's device (TB1)

**C1. Page (single-page app).** `public/index.html`, `public/js/app.js`,
`views/*.js` and everything they import.
- **Role:** shows the journal, runs the forms, and talks to the API through
  `api.js`. Every journal read and write goes through `store/index.js`
  (`v1/` for format 1, `v2/` for format 2).
- **What it holds:** plain text while unlocked, but never the keys. For a
  moment it also holds PRF output and a typed recovery code, until it hands
  them to the crypto Worker.
- **Protections:** a strict CSP (`public/_headers`: no inline scripts or
  styles, nothing from other sites, Trusted Types), every field with
  `autocomplete="off" spellcheck="false"`, and user text put on the page
  only through `textContent`. It locks after 15 minutes idle, 5 minutes
  hidden, and on `pagehide` (`lock.js`).

**C2. Crypto Worker.** `public/js/crypto-worker.js`,
`public/js/crypto/vault-core.js`, `crypto/*.js`.
- **Role:** holds the data key (AES-256-GCM, non-extractable after unlock),
  the id key, item and file keys, the identity seed and pair keys. It seals
  and opens whole records, fields, photos, files, shares and messages. It
  fetches photos, sync pages and records itself, so they never pass
  through the page unopened.
- **Boundary:** nothing it offers returns a key, and nothing wraps one
  without fresh proof. Locking ends the Worker, so its keys go with it.

**C3. AAC encoder Worker.** `public/js/vendor/aac-encoder-worker.js`.
- **Role:** FFmpeg's AAC encoder as WebAssembly, started only where the
  browser cannot encode a video's sound itself (`aac-support.js`).
- **Boundary:** the only script the CSP lets compile WebAssembly. It sees
  a clip's audio samples, never keys.

**C4. Service worker.** `public/sw.js`.
- **Role:** shows push notifications and opens the app when the user taps one.
- **Boundary:** it caches nothing and handles no requests. It opens only
  paths on this site.

**C5. IndexedDB cache** (format 2), `notonawa-<user id>`, `cache/db.js`.
- **Role:** keeps the account's records sealed, as the server does, plus
  the highest version seen of each id, the deleted ids, and the sync
  position.
- **Boundary:** opened only in the crypto Worker, and wiped on sign-out
  and when the user deletes the account.

**C6. localStorage.** Only the last light or dark mode shown, and whether
the user dismissed the install and push banners. Never journal data.

**C7. Passkey authenticator.** The platform's or a security key's
WebAuthn authenticator.
- **Role:** signs sign-in challenges, and gives PRF output for the
  app-wide salt `SHA-256("notonawa prf v1")`, which unlocks the journal.
- **Boundary:** passkeys are bound to `RP_ID` (notonawa.app). User
  verification is necessary.

### On Cloudflare (TB3)

**C8. Static assets.** `public/`, served through the `ASSETS` binding,
with headers from `public/_headers`.
- **Role:** serves the strict CSP, `no-store` pages and `no-cache` code.
- **Boundary:** if these files are tampered with, every user runs the
  tampering (see the threat model).

**C9. API Worker.** `src/index.js` and its feature folders.
- **Role:** routing, sessions, the Origin check, the consent and format
  gates, and validating every field. It enforces ownership through
  `owner_id = ?` and database triggers, applies rate limits, and stores
  and serves ciphertext.
- **What it can see:** metadata only (who, when, sizes, kinds, which
  items link to which in format 1). It never sees keys or plain journal
  text, apart from format 1's plain columns.

**C10. D1 database `notonawa`.**
- **Holds:**
  - accounts, sessions, passkeys and wraps
  - the format 1 journal tables
  - format 2 records, deletion markers, version and quota checks, and
    files metadata
  - shares, connections, mailboxes and messages
  - push subscriptions, notices and feedback
- **Integrity:** migrations only, and triggers enforce ownership.

**C11. R2 bucket `notonawa-photos`.** Format 1 photo and video objects,
format 2 v3 files (`<owner>/files/<id>`), and share snapshots and files
(`<owner>/shares/<share>/…`). All sealed on the device. Private, with no
public access.

**C12. R2 bucket `notonawa-backups`.** Daily backups of every table,
gzipped JSON, sealed to an X-Wing public key with HPKE (as escrows are).
The Worker has only the public key. Deleted after 30 days.

**C13. Rate limiters.**
- `AUTH_RATE_LIMIT` (the `/api/auth/*` routes, per IP)
- `SHARE_RATE_LIMIT` (opening shares, per account)
- `MAILBOX_RATE_LIMIT` (mailbox sends, per IP)
- `LINK_RATE_LIMIT` (`/api/link`, per IP)

They count in memory. They store nothing.

**C14. Cron triggers.** Daily (03:17): the backup, the clean-up of
sessions, challenges, shares, mailboxes and link requests, and the photo
sweep. Every 5 minutes: the Worker sends notices posted with `--push` as
notifications.

**C15. Email Routing (`FEEDBACK_EMAIL`).** Emails the operator when
feedback arrives, giving only the kind, the app version and the time.

**C20. Cloudflare control plane.** Cloudflare's account API and
dashboard, which wrangler (C19) talks to.
- **Role:** deploys the API Worker's code, secrets and vars (C9) and the
  static files (C8), and runs D1 queries and migrations (C10).
- **Boundary:** whoever holds the Cloudflare account can change what
  every user runs (threat T18). Only the operator has it.

### Outside (TB4, TB5, TB6)

**C16. Push services** (Google, Mozilla, Apple, Microsoft): they deliver
RFC 8291-encrypted pushes to a device. Their endpoints are limited to
those four hosts (`push/parse.js`).

**C17. Google Maps short-link hosts.** The Worker follows a short maps
link to read its coordinates (`locations/resolve.js`). The device reads a
full link itself.

**C21. Linked sites.** Sites the user opens from a link in the app, in a
new tab with `rel="noopener noreferrer"` (`open-link.js`,
`alias-rows.js`, `nav.js`, `tour.js`).
- **Which links:** album and event links, a location's maps link, a
  shared item's link, and the menu's Discord invite. Also Open link on a
  person's or location's saved aliases (`aliasLink` in `aliases.js`).
  For FetLife, Instagram, X or Bluesky, it is a profile page made from the
  handle. For a website, Shibari Study, Shibari Atlas or Other, it is the
  link as saved.
- **Rules:** the page makes only http(s) links clickable (`links.js`), and
  only from saved values, not from typed text. The browser fetches nothing
  until the user taps the link. The site then sees the user's IP address and
  browser, but not the app's address.

**C18. Other accounts' devices, and share-link holders.**
- **Connected accounts:** they send sealed messages to mailboxes (no
  session, a token only), and accept invites.
- **Link holders:** anyone holding a `/open#id.key` link can open that
  share.

**C19. Operator.**
- **Scripts in `scripts/`:** invite codes, recovery codes on request
  (with C22, a code that opens the journal), notices, reading feedback,
  extra backups, restoring backups, the release clean-up, making the
  escrow and mark key pairs (`escrow-keys.mjs`), and reading a mark from a
  passed-on photo or video (`mark-open.mjs`, UC42).
- **Access:** the Cloudflare account (deploys, D1, secrets) and the backup
  private keys (DE21 and DE57, PBKDF2-protected in the git-ignored
  `backups/`, never on Cloudflare).
- **A local copy** (`npm run dev:local`, `scripts/dev-local.mjs`): the app
  on the operator's computer with wrangler's local D1, R2 and rate limits,
  and nothing on Cloudflare. Its accounts and journals exist only there
  (`.wrangler/state`). It copies the local database to
  `backups/local-state-<time>/` (git-ignored) before it applies new
  migrations.

**C22. Escrow private key, offline.** One X-Wing seed per site
(production, dev), made by `scripts/escrow-keys.mjs` and encrypted with a
passphrase (PBKDF2-600k, as the backup private key). It stays on the
operator's offline media, never on Cloudflare, in wrangler or in the repo.
Its public half is in the app's code (`public/js/crypto/escrow-key.js`),
and the crypto Worker picks it by its own hostname. The localhost key is
for tests only, and its seed is in the repo.

**C23. Mark private key, offline.** One X-Wing seed per site, made by
`scripts/escrow-keys.mjs --purpose mark` and kept as C22 is, but apart
from it. Its public half is in `public/js/crypto/mark-key.js`, and the
crypto Worker picks it by its own hostname. It opens the mark log's
records (DE56), and nothing else. `scripts/mark-open.mjs` notes each
record it opens in a list beside the key file. Production and dev have
none yet, so photos there get no mark.

## Data elements

"Readable by" says who can read the element in plain text. "Server" means
the API Worker, Cloudflare, and anyone who controls them (the operator,
or an attacker who gets in).

### Secrets and keys

| Id | Element | Where | Protection | Readable by | Kept |
|---|---|---|---|---|---|
| DE1 | **Data key** (AES-256-GCM, one per account) | C2 memory while unlocked. DE5 wraps in C10. DE53 with operator recovery on | Non-extractable after unlock. Wrapped per secret | C2 only. With operator recovery on, also the operator with C22 | Until lock (memory). Account life (wraps) |
| DE2 | **Passkey PRF output** (32 bytes) | C7, then transferred to C2 | Never sent to the server (`withoutPrfResults`). Zeroed after use | C2 (briefly C1) | Moments |
| DE3 | **Recovery code** (256 bits in base58, case-sensitive. Older codes 160 bits in Crockford base32) | Shown once on the device. The user keeps it | Never sent. Only DE4 is | The user | User's keeping |
| DE4 | **Recovery login secret hash** (SHA-256 of HKDF(code)) | C10 `users.recovery_secret_hash` | Hash of a 256-bit secret | No one (a hash) | Until replaced |
| DE5 | **Key wraps** (data key wrapped per passkey and for the recovery code) | C10 `key_wraps` | AES-GCM under HKDF(secret, salt, user, kind). AAD binds user, wrap id, kind | No one without the secret | Life of the passkey or code. Never exported |
| DE6 | **Id key** (HMAC, derived from the data key) | C2 memory | Non-extractable | C2 | Until lock |
| DE7 | **Item keys** (`k2.`, one per format 2 record) | Inside DE37, sealed under DE1 | AES-GCM, AAD user, kind, id | C2 | With the record |
| DE8 | **File keys** (one per v3 file) | Inside records' visuals | Sealed within DE37 | C2 | With the record |
| DE9 | **Identity key pair** (X-Wing seed and 1,216-byte public key) | C10 `identity_keys`: public key plain, seed sealed `i1.` | Seed AES-GCM under DE1, bound to user and the public key's hash | Public key: anyone sent an invite, and the server. Seed: C2 | Account life (set once) |
| DE10 | **Pair keys** (32 bytes, one per contact) | Inside contact records (DE45) | Sealed in DE37 | Both contacts' C2 | Contact life |
| DE11 | **Share link keys** (32 bytes) | URL fragment `/open#id.key`. The owner's copy in DE42 sealed (`e1.`) | Never in a request. The fragment is removed from the address on load | Link holders. The owner | Share life |
| DE12 | **Link throwaway key pair** (X-Wing, the new device's) | New device's C2. Public key in C10 `link_requests` (DE49) | The seed never leaves C2 | New device's C2 | 5 minutes |
| DE13 | **Link code** (6 digits) | Shown on the approving device, typed on the new one | HMAC under DE1, bound to the account and request. Three wrong tries forget the key | Both devices' users | Moments |
| DE14 | **Session token** (32 bytes) | `__Host-session` cookie. SHA-256 in C10 `sessions` | HttpOnly, Secure, SameSite=Strict. Hash only | The browser | 30 days at most, 7 days idle, recovery 15 minutes |
| DE15 | **Invite codes** (80 bits) | Given out by the operator. SHA-256 in C10 `invites` | Hash only. One use | The operator and invitee | 14 days |
| DE16 | **Mailbox tokens** (256 bits) | Inside contact records and invites. SHA-256 in C10 `mailboxes` | Hash only | The contacts it was given to | Mailbox life |
| DE17 | **Link poll token** (256 bits) | New device memory. Hash in C10 | Hash only | New device | 5 minutes |
| DE18 | **WebAuthn challenges** | C10 `auth_challenges` | Used once, 5 minutes | Server (not secret) | 5 minutes |
| DE19 | **Passkeys** (public key, credential id, sign counter, name, kind, last used) | C10 `passkeys` | Plain: a public key is not secret, and it is bound to `RP_ID` | Server | Passkey life |
| DE20 | **VAPID key pair** | Public in `wrangler.jsonc`. Private as a Worker secret | Cloudflare secrets | Server | Until rotated |
| DE21 | **Backup key pair** (X-Wing) | Public in `wrangler.jsonc`. Private (the seed) with the operator, PBKDF2-600k sealed (`backups/backup-private-key-v2.enc`) | Off Cloudflare | Operator | Long-term |
| DE22 | **Recovery email hash and salt** | C10 `users` | PBKDF2-SHA256 600k. The email never leaves the device | No one (a hash) | Until removed |
| DE53 | **Escrow** (operator recovery: DE1 sealed to C22's public key, `x1.<key id>.<sealed>`) | C10 `key_escrows`, one per account | X-Wing HPKE, AAD user and key id. Made in C2 with proof. Never exported | The operator with C22, offline. Not the server | Until operator recovery is turned off, a key reset, or the account goes. Backups (DE50) 30 days more |
| DE56 | **Mark records** (which account, and its identity key's hash, opened which share's file, and when: sealed to C23's public key, `w1.<key id>.<sealed>`) | C10 `marks`, next to DE55, with no owner | X-Wing HPKE, AAD mark id and key id. Padded to one length | The operator with C23, offline. Not the server | 730 days, also after the account goes (nothing ties them to it). Backups (DE50) 30 days more |
| DE57 | **Old backup key pair** (RSA-4096, for the NNB1 backups made before the X-Wing release) | Private only, with the operator, PBKDF2-600k sealed (`backups/backup-private-key.enc`). Its public half is no longer used | Off Cloudflare | Operator | Long-term: opens old local copies of NNB1 backups |

### Account and service data

| Id | Element | Where | Protection | Readable by | Kept |
|---|---|---|---|---|---|
| DE23 | **Account row**: id, format, theme, role names, how scene names and location nicknames show (format 1. Migration 0037), consent version, release seen, welcome tour, sync position, conversion times | C10 `users` | Plain | Server | Account life |
| DE24 | **Session metadata** (kind, the passkey used, created, last used, expiry) | C10 `sessions` | Plain | Server | As DE14 |
| DE25 | **Push subscriptions** (endpoint, its keys, kinds) | C10 `push_subscriptions` | Plain | Server | Until removed, or the push service says it is gone |
| DE26 | **Notices** (messages from the operator, for everyone or one account) | C10 `notices` | Plain (written by the operator). Shown with `textContent` | Server | Until ended |
| DE27 | **Notice dismissals** (which notices an account dismissed) | C10 `notice_dismissals` | Plain | Server | Account life |
| DE28 | **Feedback** (bug reports and ideas, plain text) | C10 `feedback`. An email gets the kind and time only | Plain by design: the form warns not to include journal details | Server, operator | Account life |
| DE54 | **Recovery log** (each new recovery code the operator gave, its time and whether it opened the journal) | C10 `operator_recoveries` | Plain. In the account's export | Server, the account | Account life |
| DE29 | **Request metadata** (IP, user agent, timing) | Cloudflare's edge. Rate limiters count IPs in memory | No request logs (`observability` off) | Cloudflare | Not stored by the app |

### The journal, format 1

| Id | Element | Where | Protection | Readable by | Kept |
|---|---|---|---|---|---|
| DE30 | **Plain journal metadata**: tie titles, dates, types, ratings, roles. People's names and roles, and whether each is a default person for new ties and workshops. Location names, streets, places and coordinates. Plan titles, types. Tags. Workshops' titles, dates, ratings. Which items link to which | C10 journal tables | Plain | Server | Until deleted or converted |
| DE31 | **Sealed fields** (`e1.`): notes, descriptions, album and event links, people's and locations' aliases and links, people's city, state and country (and the older "Based in"), about, cost, drawings' and poses' captions, preset names, share labels and link keys, connection labels | C10 | AES-GCM under DE1. AAD user, table and field (not the row) | C2 | Until deleted or converted |
| DE32 | **Photos and videos** (format v1/v2: a thumbnail and the full size) | R2 C11. Rows in C10 `media` | AES-GCM under DE1. AAD media id, part, piece, last | C2 | Until deleted or converted |
| DE33 | **Photo and video captions** (format 1) | C10 `media.caption` | AES-GCM under DE1, bound to the photo's id | C2 | With the photo |
| DE34 | **Drawings' lines** (format 1) | C10 `drawings` | Plain JSON (by choice). The caption sealed (DE31) | Server | Until deleted or converted |
| DE35 | **Poses' numbers** (format 1: joints, body shape, camera, hardpoint, ropes) | C10 `poses` | Plain JSON (by choice). The caption sealed (DE31) | Server | Until deleted or converted |
| DE36 | **Poser presets' angles** (format 1) | C10 `pose_presets` | Plain JSON (by choice). The name sealed (DE31) | Server | Until deleted or converted |

### The journal, format 2

| Id | Element | Where | Protection | Readable by | Kept |
|---|---|---|---|---|---|
| DE37 | **Records** (one per tie, plan, person, location, workshop, tag, drawing, pose, preset, settings, contact): `k2.` key and `e2.` body | C10 `records`. C5 | AES-GCM. The body under its item key, padded to 256 bytes, AAD user, kind, id, version | C2 | Until deleted |
| DE38 | **Record metadata**: id, kind, version, sequence, size. Deletion markers | C10 `records`, `record_deletions`. C5 `seen` | Plain | Server | Deletion markers kept for good |
| DE39 | **v3 files** (photos and videos, a key each) | R2 C11. C10 `files` (sizes only) | AES-GCM in pieces under DE8 | C2 | Until deleted |

### Sharing and connecting

| Id | Element | Where | Protection | Readable by | Kept |
|---|---|---|---|---|---|
| DE40 | **Share snapshots** (a shared tie, plan, workshop or profile) | R2 C11 `<owner>/shares/<share>/snapshot` | AES-GCM under a key from DE11. AAD share id and kind | Link holders | Until the share expires, runs out of uses or is revoked |
| DE41 | **Share files** (the photos and videos in a share) | R2 C11 `<owner>/shares/<share>/<file>` | AES-GCM in pieces under another key from DE11. AAD share id, file id, part | Link holders | As DE40, files an hour after it ends |
| DE42 | **Share rows** (expiry, uses left, whether files are ready) | C10 `shares` | Plain metadata. Label and link key sealed (DE31) | Server | Share life |
| DE43 | **Format 1 connections** (a row for each side: owner, peer, sealed label) | C10 `connections` | The label sealed (DE31). The pairing is plain | Server sees who is connected to whom | Until removed (the release clean-up deleted format 1's) |
| DE44 | **Connection offers** (format 1: a token's hash, the inviter, the invite's sealed label) | C10 `connection_offers` | Token hash only. Label sealed | Server | A day |
| DE45 | **Contacts** (format 2: their key, mailbox, counters, whether they proved their key and the challenges waiting, verified mark, kept profile fields) | Contact records (DE37) | Sealed | C2 | Until removed |
| DE46 | **Mailboxes** (id, owner, token hash DE16, expiry) | C10 `mailboxes` | Plain metadata. The token only as a hash | Server | Until deleted. An intro mailbox as long as its invite |
| DE47 | **Mailbox messages** (acceptances sealed with HPKE to the inviter's DE9. `m1.` messages under pair keys DE10: accepted, profile, removed, share, and challenge and proof (a key's holder proving it). AAD mailbox and counter) | C10 `mailbox_messages` | Sealed. The sender is not recorded | The recipient's C2 | Until acknowledged. 90 days unfetched. 100 waiting |
| DE48 | **Safety numbers** (from both identity keys and account ids) | Computed on devices. QR `/verify#<number>` | Not secret | Anyone with both keys | Not stored |
| DE49 | **Link requests** (public key, poll hash, sealed data key, approver) | C10 `link_requests` | The data key sealed with HPKE to DE12 | New device | 5 minutes |
| DE55 | **Mark ids** (64 random bits for each share's file a device opens, invisible in the photo's pixels, and in each frame of a video added, `crypto/mark-embed.js`) | In the opened photo (preview, the copy added to the journal, its export, and any screenshot of them), and in each frame of an added video. C10 `marks` | None in the photo: random, and they point only to DE56 | Anyone with the photo and the decoder (`scripts/mark/`). The server | As the photo. In the log, as DE56 |

### Operations

| Id | Element | Where | Protection | Readable by | Kept |
|---|---|---|---|---|---|
| DE50 | **Daily backups** (every table) | R2 C12 | X-Wing HPKE (AES-256-GCM), AAD the key id. The Worker cannot open them | Operator with DE21 (the journal inside stays sealed as in C10) | 30 days |
| DE51 | **Exports** (JSON or a zip with photos and SVGs, opened) | The user's device | Plain, by the user's choice | The user | User's keeping |
| DE52 | **Push payloads** (fixed text: "something new from a connection", or a notice) | Push services, then C4 | RFC 8291 aes128gcm to the device | The device | Moments |

## Use cases

Every use case the app implements, with the components (**C**n) and data
elements (**DE**n) it involves. The diagrams name each participant's
component and each message's data. [threat-model.md](threat-model.md)
looks at the sensitive ones again, with its threats.

| Id | Use case | Components | Data elements |
|---|---|---|---|
| UC1 | Signing up with an invite | C1, C2, C7, C9, C10, C13 | DE1–DE5, DE14, DE15, DE18, DE19, DE23, DE53 |
| UC2 | Signing in with a passkey and unlocking | C1, C2, C7, C9, C10, C13 | DE1, DE2, DE5, DE14, DE18, DE19 |
| UC3 | Locking, and unlocking again | C1, C2, C7, C9, C10 | DE1–DE3, DE5 |
| UC4 | Recovering with the recovery code | C1, C2, C7, C9, C10, C13 | DE1–DE5, DE14, DE19 |
| UC5 | Adding, renaming or removing a passkey | C1, C2, C7, C9, C10 | DE1, DE2, DE5, DE14, DE18, DE19 |
| UC6 | Replacing the recovery code | C1, C2, C7, C9, C10 | DE1–DE5, DE14 |
| UC7 | Setting a recovery email, and operator recovery | C1, C9, C10, C19, C20, C22 | DE1, DE3–DE5, DE22, DE26, DE53, DE54 |
| UC8 | Linking a new device | C1, C2, C7, C9, C10, C13 | DE1, DE2, DE5, DE12, DE13, DE14, DE17, DE49 |
| UC9 | Signing out, and ending other sessions | C1, C2, C5, C9, C10 | DE1, DE14, DE24, DE25, DE37 |
| UC10 | Agreeing to a changed privacy policy | C1, C9, C10 | DE23 |
| UC11 | Changing settings | C1, C2, C6, C9, C10 | DE23, DE31, DE37 |
| UC12 | The welcome tour, release notes and installing the app | C1, C6, C9, C10 | DE23 |
| UC13 | Deleting the account | C1, C2, C5, C9, C10, C11 | everything of the account's |
| UC14 | Writing and reading the journal, format 1 | C1, C2, C9, C10 | DE1, DE30, DE31 |
| UC15 | Writing and reading the journal, format 2 | C1, C2, C5, C9, C10 | DE1, DE6, DE7, DE37, DE38 |
| UC16 | Searching and filtering | C1, C2, C9, C10 | DE30, DE31, DE37 |
| UC17 | Adding and viewing photos and videos | C1, C2, C3, C9, C10, C11 | DE1, DE8, DE32, DE33, DE37, DE39 |
| UC18 | Drawings, poses and poser presets | C1, C2, C9, C10 | DE31, DE34, DE35, DE36, DE37 |
| UC19 | Calendar and analytics | C1, C2, C9, C10 | DE30, DE37 |
| UC20 | A location's coordinates from a maps link | C1, C9, C17 | DE30, DE37 |
| UC21 | Converting format 1 to format 2 | C1, C2, C5, C9, C10, C11 | DE1, DE6–DE9, DE30–DE39 |
| UC22 | Making a share link | C1, C2, C9, C10, C11 | DE11, DE31, DE40–DE42 |
| UC23 | Opening a share and adding it to the journal | C1, C2, C9, C10, C11, C13, C18 | DE11, DE40, DE41, DE37, DE39, DE55, DE56 |
| UC24 | Shared by me: showing a code again, revoking | C1, C2, C9, C10, C11 | DE11, DE31, DE40–DE42 |
| UC25 | Connecting accounts, format 2 | C1, C2, C9, C10, C13, C18 | DE9–DE11, DE16, DE40, DE45–DE48 |
| UC26 | Connecting accounts, format 1 | C1, C2, C9, C10, C18 | DE31, DE40, DE42, DE43, DE44 |
| UC27 | Profile updates and other contact messages | C1, C2, C9, C10, C13, C18 | DE10, DE16, DE45–DE47 |
| UC28 | Sending an item to a connection | C1, C2, C9, C10, C11, C18 | DE10, DE11, DE40–DE42, DE45–DE47 |
| UC29 | Verifying a safety number | C1, C2, C18 | DE9, DE45, DE48 |
| UC30 | Removing a connection | C1, C2, C9, C10, C18 | DE43, DE45–DE47 |
| UC31 | Exporting | C1, C2, C9, C10, C11 | DE30–DE39, DE51, DE54 |
| UC32 | Importing | C1, C2, C9, C10, C11 | DE30–DE39, DE51 |
| UC33 | Sending feedback | C1, C9, C10, C15, C19, C20 | DE28 |
| UC34 | Notices from the operator | C1, C9, C10, C19, C20 | DE26, DE27 |
| UC35 | Push notifications | C1, C4, C9, C10, C14, C16 | DE20, DE25, DE52 |
| UC36 | Release notes and reloading into a new version | C1, C8, C9, C10, C19, C20 | DE23 |
| UC37 | Inviting someone (operator) | C19, C20, C10 | DE15 |
| UC38 | The daily backup, and restoring one | C9, C10, C12, C14, C19, C20 | DE21, DE50, DE57 |
| UC39 | The daily clean-up and sweep | C9, C10, C11, C14 | DE14, DE18, DE40–DE42, DE44, DE46, DE47, DE49, DE55, DE56 |
| UC40 | Opening a saved link | C1, C2, C21 | DE31, DE37 |
| UC41 | Turning operator recovery on or off | C1, C2, C7, C9, C10 | DE1, DE2, DE5, DE14, DE53, DE54 |
| UC42 | Reading the mark in a passed-on photo (operator) | C9, C10, C19, C20, C23 | DE55, DE56 |

### Account and access

#### UC1. Signing up with an invite

The server checks the invite code (DE15) and uses it once. The page makes
a passkey (C7) with PRF. The crypto Worker (C2) makes the data key (DE1),
and wraps it for the PRF output (DE2) and for a new recovery code (DE3).
The page sends only the wraps (DE5) and the hash of the recovery login
secret (DE4). If "Let us restore my journal" stays ticked (the default,
shown on a site with an escrow key), the crypto Worker also seals the data
key to the site's escrow key (C22), and the page sends that escrow (DE53).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant A as Authenticator (C7)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: invite code (DE15)
  P->>S: POST /api/auth/register/options (DE15), rate limited per IP (C13)
  S->>D: check the invite's hash, store a challenge (DE18)
  D-->>S: invite valid, challenge stored
  S-->>P: options (RP notonawa.app, user verification required)
  P->>A: create a passkey with PRF
  A-->>P: attestation (DE19) and PRF output (DE2)
  P->>W: new data key (DE1), recovery code (DE3), PRF output transferred, escrow ticked or not
  W-->>P: passkey wrap and recovery wrap (DE5), the escrow (DE53) if ticked, login secret
  P->>S: POST /api/auth/register/verify (DE19, DE5, DE53, SHA-256 of the login secret)
  S->>D: invite used, user (DE23), passkey (DE19), wraps (DE5), DE4, escrow (DE53), session hash (DE14), one batch
  D-->>S: saved
  S-->>P: __Host-session cookie (DE14)
  P-->>U: the recovery code, shown once, confirmed saved
```

#### UC2. Signing in with a passkey and unlocking

The passkey signs a challenge (DE18). Its PRF output (DE2) goes straight
to the crypto Worker, which unwraps the data key (DE1) from its wrap
(DE5).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant A as Authenticator (C7)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant W as Crypto Worker (C2)
  U->>P: Sign in
  P->>S: POST /api/auth/login/options, rate limited per IP (C13)
  S->>D: store a challenge (DE18)
  D-->>S: stored
  S-->>P: challenge
  P->>A: assertion, PRF salt SHA-256 of notonawa prf v1
  A-->>P: assertion and PRF output (DE2)
  P->>S: POST /api/auth/login/verify (assertion without PRF results)
  S->>D: the challenge (used once) and the passkey (DE19)
  D-->>S: DE18, DE19
  S->>D: new session (DE14), sign counter and last used (DE19)
  D-->>S: saved
  S-->>P: __Host-session cookie (DE14)
  P->>S: GET /api/keys
  S->>D: the account's wraps and format
  D-->>S: DE5, DE23
  S-->>P: wraps (DE5), format
  P->>W: unlock (DE5, DE2 transferred)
  W->>W: unwrap DE1 non-extractable, derive DE6, zero DE2
  W-->>P: unlocked
  P-->>U: the journal (UC14 or UC15)
```

#### UC3. Locking, and unlocking again

The journal locks after 15 minutes idle, 5 minutes hidden, on `pagehide`
and on sign-out. Locking ends the crypto Worker (C2), so its keys (DE1,
DE6) go with it, and revokes every photo's `blob:` URL. Unlocking again
needs the passkey's PRF output (DE2), or the recovery code (DE3) on an
authenticator without PRF. The session (DE14) stays.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant A as Authenticator (C7)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  P->>W: lock (idle, hidden, pagehide), the Worker ended
  Note over W: Its keys go with it (DE1, DE6)
  P->>P: photo URLs revoked, journal in memory dropped
  U->>P: Unlock
  alt passkey with PRF
    P->>A: assertion with the PRF salt
    A-->>P: PRF output (DE2)
    P->>S: GET /api/keys
    S->>D: the account's wraps
    D-->>S: DE5
    S-->>P: passkey wrap (DE5)
    P->>W: unlock (DE5, DE2 transferred)
  else no PRF on this authenticator
    U->>P: recovery code (DE3)
    P->>S: GET /api/keys
    S->>D: the account's wraps
    D-->>S: DE5
    S-->>P: recovery wrap (DE5)
    P->>W: unlock (DE5, DE3)
  end
  W-->>P: unlocked (DE1)
  P-->>U: the journal
```

#### UC4. Recovering with the recovery code

The page sends only the login secret derived from the code (DE3), and the server
finds the account by its hash (DE4). A recovery session (DE14) can only
add a passkey. The crypto Worker makes the new passkey's wrap (DE5) from the
unlocked key (DE1).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant W as Crypto Worker (C2)
  participant A as Authenticator (C7)
  U->>P: recovery code (DE3)
  P->>P: login secret = HKDF(DE3, notonawa recovery, login)
  P->>S: POST /api/auth/recover (login secret), rate limited per IP (C13)
  S->>D: find the account by DE4
  D-->>S: the account
  S->>D: recovery session (DE14)
  D-->>S: saved
  S-->>P: recovery session (DE14: 15 minutes, auth routes and 3 reads)
  P->>S: GET /api/keys
  S->>D: the account's wraps
  D-->>S: DE5
  S-->>P: recovery wrap (DE5)
  P->>W: unlock (DE5, DE3)
  W-->>P: unlocked
  P->>S: POST /api/auth/register/options (a new passkey)
  S->>D: store a challenge (DE18)
  D-->>S: stored
  S-->>P: options
  P->>A: create a new passkey with PRF
  A-->>P: attestation (DE19), PRF output (DE2)
  P->>W: wrap DE1 for DE2, and for a new recovery code (DE3)
  W-->>P: wraps (DE5), new login secret
  P->>S: register the passkey (DE19, DE5), the new code's DE4
  S->>D: passkey, wraps, DE4 replaced, a full session (DE14), one batch
  D-->>S: saved
  S-->>P: full session cookie (DE14)
  P-->>U: the new recovery code, shown once (the old one stops working)
```

#### UC5. Adding, renaming or removing a passkey

Adding or removing one needs a session signed in within 10 minutes
(DE14), so the page asks for the passkey again first. The crypto Worker makes a new
passkey's wrap (DE5) only with proof: an existing wrap and its secret, given just
now.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant A as Authenticator (C7)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: Add a passkey
  P->>A: sign in again (UC2's assertion: a fresh session, DE14)
  A-->>P: assertion, PRF output (DE2)
  P->>S: POST /api/auth/register/options
  S->>D: store a challenge (DE18)
  D-->>S: stored
  S-->>P: options
  P->>A: create the new passkey with PRF
  A-->>P: attestation (DE19), its PRF output (DE2)
  P->>W: addWrap (existing DE5 and its DE2, the new DE2)
  W->>W: unwrap with the proof, wrap DE1 for the new secret, check it opens
  W-->>P: new wrap (DE5)
  P->>S: register the passkey with its wrap (DE19, DE5), needs DE14 under 10 minutes
  S->>D: passkey and wrap, one batch
  D-->>S: saved
  S-->>P: added
  U->>P: Rename or remove a passkey
  P->>S: PATCH or DELETE /api/account/passkeys/id (removing needs DE14 under 10 minutes)
  S->>D: name changed (DE19), or the passkey and its wrap deleted (DE19, DE5)
  D-->>S: done
  S-->>P: renamed, or removed
  P-->>U: the passkeys list
```

#### UC6. Replacing the recovery code

The device makes the new code (DE3) and wraps the key for it (DE5) with
proof from the passkey. The server gets only its login secret's hash (DE4), in
the same batch as the wrap.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant A as Authenticator (C7)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: Make a new recovery code
  P->>A: sign in again (UC2's assertion: a fresh session, DE14)
  A-->>P: assertion, PRF output (DE2)
  P->>W: addWrap (passkey wrap DE5 and DE2, the new code DE3)
  W-->>P: recovery wrap (DE5), login secret
  P->>S: PUT /api/account/recovery-code (DE5, hash of the login secret)
  S->>D: replace DE4 and the recovery wrap in one batch
  D-->>S: saved
  S-->>P: replaced
  P-->>U: the new code, shown once
```

#### UC7. Setting a recovery email, and operator recovery

The email never leaves the device: only its salted PBKDF2 hash (DE22) is
stored. If every passkey and the code are lost, the operator (C19) finds
the account by that hash and proves that the address is the user's. Then
the operator runs `recovery-code.mjs`.

- **Operator recovery on** (an escrow, DE53): on the offline computer,
  the script opens the escrow with C22 and its passphrase. It wraps the
  data key (DE1) for a new code, and writes the code's hash (DE4) and wrap
  (DE5). The new code opens the journal. The app replaces it with a new
  code as soon as it is used (UC4), so the operator's code stops working.
- **Operator recovery off:** the script writes the new code's hash only.
  It signs in, but the journal stays locked, since no wrap exists for it.
  Only a key reset (losing the data) is possible.

Either way, the script adds a row to the recovery log (DE54) and a notice
(DE26) with a push, so the account hears of a recovery that it did not ask
for.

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
  P->>S: PUT /api/account/recovery-email (DE22), fresh session
  S->>D: store DE22
  D-->>S: stored
  S-->>P: saved
  P-->>U: saved
  Note over U,K: Later: every passkey and the code are lost
  U->>O: asks for a new code, by email
  O->>CP: recovery-code.mjs --email: find the account by DE22
  CP->>D: query
  D-->>CP: the account
  CP-->>O: the account
  O->>U: a one-time code to the address
  U-->>O: the code back: the address is theirs
  O->>CP: read the account's escrow (DE53)
  CP->>D: query
  D-->>CP: DE53, or none
  CP-->>O: DE53, or none
  O->>K: the seed, with its passphrase (offline)
  K-->>O: the seed
  O->>O: open DE53 (DE1), a new code (DE3), its wrap (DE5) and hash (DE4), DE1 zeroed
  O->>CP: DE4, DE5, a log row (DE54), a notice with a push (DE26)
  CP->>D: write them
  D-->>CP: written
  CP-->>O: done
  O-->>U: the new code (DE3)
  Note over U,D: With DE53 the code opens the journal (UC4) and is replaced at once. Without it, the code only signs in
```

#### UC8. Linking a new device

The new device makes a throwaway key pair (DE12) and asks to be linked
(DE49). The signed-in device checks the public key against the QR code,
seals the data key (DE1) to it, and shows a link code (DE13). The new
device trusts the key it opened only once the user types that code on it.

```mermaid
sequenceDiagram
  actor U as User
  participant N as New device (C1, C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant E as Signed-in device (C1, C2, C7)
  N->>N: throwaway X-Wing key pair (DE12) in the Worker
  N->>S: POST /api/link (DE12's public key), rate limited per IP (C13)
  S->>D: link request (DE49), poll token's hash (DE17)
  D-->>S: stored
  S-->>N: request id, poll token (DE17), 5 minutes
  N-->>U: QR code of /link with the id and the public key's hash, a 2-digit number
  U->>E: scans the QR code, types the 2-digit number
  E->>S: GET /api/link/id
  S->>D: the request
  D-->>S: DE49
  S-->>E: DE12's public key
  E->>E: check its hash against the QR code
  E->>E: passkey again (proof, fresh session DE14)
  E->>E: seal DE1 to DE12 (HPKE), link code DE13 = HMAC under DE1
  E->>S: POST /api/link/id/approve (sealed DE1)
  S->>D: DE49 approved, the sealed key stored
  D-->>S: saved
  S-->>E: approved
  E-->>U: shows the 6-digit code (DE13)
  loop until approved or expired
    N->>S: POST /api/link/status (DE17)
    S->>D: the request, by its poll token's hash
    D-->>S: DE49
    S-->>N: waiting
  end
  S->>D: a recovery-kind session (DE14), the request deleted
  D-->>S: done
  S-->>N: sealed DE1, user id, the session (DE14)
  N->>N: open DE1, keep it untrusted
  U->>N: types the code (DE13)
  N->>N: matches HMAC under the opened DE1, else 3 tries then forget it
  N->>S: register a passkey with its wrap (DE19, DE5), as in UC5
  S->>D: passkey and wrap
  D-->>S: saved
  S-->>N: a full session (DE14)
  N-->>U: signed in and unlocked
```

#### UC9. Signing out, and ending other sessions

Signing out deletes the session (DE14), locks (UC3), wipes the format 2
cache (C5) and forgets this device's push subscription (DE25). Ending
other sessions deletes theirs.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant C as IndexedDB cache (C5)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: Sign out
  P->>S: POST /api/push/subscription/delete (this device's DE25)
  S->>D: delete DE25
  D-->>S: deleted
  S-->>P: done (a failure doesn't stop signing out)
  P->>S: POST /api/auth/logout
  S->>D: delete the session (DE14)
  D-->>S: deleted
  S-->>P: cookie cleared
  P->>W: wipe the cache
  W->>C: delete the database (DE37, DE38)
  C-->>W: deleted
  W-->>P: wiped
  P->>W: lock, the Worker ended (DE1 gone)
  P-->>U: the sign-in page
  U->>P: Account: sign out another device
  P->>S: DELETE /api/account/sessions/id
  S->>D: delete that session (DE14, DE24)
  D-->>S: deleted
  S-->>P: ended
  P-->>U: the devices list
```

#### UC10. Agreeing to a changed privacy policy

When the policy changes in a way people must agree to, the API refuses
anything but reads, the account and keys (403 `consent`). The page shows
the Consent view until the user agrees to the new version (DE23).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  P->>S: any journal change
  S->>D: the account (DE23)
  D-->>S: agreed version older than CONSENT_VERSION
  S-->>P: 403 consent
  P-->>U: the Consent view, with what changed (Your data and Account still open)
  U->>P: I agree
  P->>S: POST /api/consent (the version shown)
  S->>D: store it (DE23)
  D-->>S: stored
  S-->>P: agreed
  P-->>U: the journal
```

#### UC11. Changing settings

Light or dark mode and the release notes seen are on the account row
(DE23). The page keeps the last mode in localStorage (C6), to draw the
page before unlocking. Role names and the poser's default body are on the
account row in format 1, and in the sealed settings record (DE37) in
format 2. The two name settings (migration 0037) are in the same places.
They set where a person's scene name shows (first, last or in place of
the name), and whether cards show a location's name or nickname.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant L as localStorage (C6)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: Settings: mode, role names, default body, name display
  P->>L: last mode shown
  alt format 1
    P->>S: PUT /api/account/settings (DE23)
    S->>D: users row (DE23)
    D-->>S: saved
    S-->>P: saved
  else format 2
    P->>S: PUT /api/account/settings (mode only, DE23)
    S->>D: users row (DE23)
    D-->>S: saved
    S-->>P: saved
    P->>W: save the settings record (DE37), as in UC15
    W-->>P: saved
  end
  P-->>U: applied
```

#### UC12. The welcome tour, release notes and installing the app

All three run on the device. The server saves on the account row (DE23)
whether the user finished or skipped the tour, and the release notes seen.
The page keeps in localStorage (C6) whether the user dismissed the install
offer.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant L as localStorage (C6)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  P->>S: GET /api/account/settings
  S->>D: the account
  D-->>S: DE23
  S-->>P: hide_welcome, seen_release (DE23)
  P-->>U: the tour, until finished or skipped
  U->>P: Finish or Skip tour
  P->>S: PUT /api/account/settings (hide_welcome)
  S->>D: DE23
  D-->>S: saved
  S-->>P: saved
  P-->>U: What's new, the releases not seen yet
  P->>S: PUT /api/account/settings (seen_release)
  S->>D: DE23
  D-->>S: saved
  S-->>P: saved
  P-->>U: Install app (where the browser offers it)
  U->>P: Not now
  P->>L: install offer dismissed
```

#### UC13. Deleting the account

Needs a fresh session. One cascading delete removes every row of the
account, then its objects in R2 (C11). Backups (DE50) keep a copy for up
to 30 days.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant C as IndexedDB cache (C5)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  U->>P: Delete account (confirms, passkey again)
  P->>S: DELETE /api/account (DE14 under 10 minutes)
  S->>D: the owner's object keys, then one cascading delete of the user: every row of the account (DE4, DE5, DE19, DE22–DE28, DE30–DE47, DE49, DE53, DE54)
  D-->>S: deleted, the object keys
  S->>R: delete the owner's objects (DE32, DE39–DE41)
  R-->>S: deleted (the daily sweep catches any left)
  S-->>P: deleted, the passkey ids
  P->>W: wipe the cache
  W->>C: delete the database
  C-->>W: deleted
  W-->>P: wiped
  P->>W: lock, the Worker ended
  P-->>U: signed out
  Note over D,R: Copies stay in the backups (DE50) for up to 30 days
```

#### UC41. Turning operator recovery on or off

Account's Operator recovery card shows on a site with an escrow key. It
shows whether recovery is on, and the recovery log (DE54). Turning it on
asks first, then for the passkey again (proof). The crypto Worker unwraps
the data key with that proof, and seals it to the site's escrow key. It
takes no key from the page, so an injected script cannot choose the key.
Turning it off asks first, then deletes the escrow. Both need a fresh
session. When the escrow key changes, the card offers Update, the same as
turning it on.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant A as Authenticator (C7)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: Turn on (confirmed)
  P->>A: sign in again (proof, freshens the session)
  A-->>P: PRF output (DE2)
  P->>W: escrow, with a wrap (DE5) and its secret
  W->>W: unwrap DE1 with the proof, seal it to this site's escrow key
  W-->>P: the escrow (DE53)
  P->>S: PUT /api/keys/escrow (DE53), session under 10 minutes (DE14)
  S->>D: store DE53, replacing any
  D-->>S: stored
  S-->>P: saved
  P-->>U: On
  U->>P: Turn off (confirmed)
  P->>S: DELETE /api/keys/escrow, session under 10 minutes
  S->>D: delete DE53
  D-->>S: deleted
  S-->>P: deleted
  P-->>U: Off (the backups keep DE53 for up to 30 days)
```

#### UC42. Reading the mark in a passed-on photo (operator)

Someone sends the operator a photo, a screenshot or a video that a
share's recipient passed on. On the offline computer,
`scripts/mark-open.mjs` reads the mark id from the pixels (headless
Chrome decodes the picture, or a video's frames with mediabunny, and
`scripts/mark/decode.mjs` reads the mark: in a video, from the mean of
its frames, else from one frame), looks it up in the log, and
opens its record with C23. It notes the look-up beside the key file.

```mermaid
sequenceDiagram
  actor O as Operator (C19)
  participant M as mark-open.mjs (C19)
  participant K as Mark private key (C23)
  participant CP as Cloudflare control plane (C20)
  participant D as D1 (C10)
  O->>M: the picture, --key and --remote
  M->>M: decode the picture, read the mark id (DE55)
  M->>CP: wrangler d1 execute: the row for that id
  CP->>D: SELECT
  D-->>CP: DE56, or nothing (no such mark, or over 730 days old)
  CP-->>M: DE56
  O->>M: the passphrase
  M->>K: read the seed file
  K-->>M: the seed
  M->>M: open DE56, bound to the mark id. Note the look-up
  M-->>O: the account, its identity key's hash, the share, the file, the time
```

### The journal

#### UC14. Writing and reading the journal, format 1

Ties, plans, people, locations, workshops and tags are rows (DE30). Their
titles, names, dates, ratings, roles and links are plain. Their notes,
descriptions and links are sealed field by field (DE31) under the data
key (DE1).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: saves a tie, plan, person, location or workshop
  P->>W: seal the encrypted fields (DE31, AAD user, table, field)
  W-->>P: e1 values
  P->>S: POST or PUT /api/ties, /api/plans, /api/people, … (DE30, DE31)
  S->>D: rows in one batch, scoped to owner_id, ownership triggers
  D-->>S: saved, or refused (ownership mismatch)
  S-->>P: the saved item, or the error
  P->>S: GET the list or the item
  S->>D: rows WHERE owner_id = ?
  D-->>S: DE30, DE31
  S-->>P: rows (DE30, DE31)
  P->>W: open the sealed fields
  W-->>P: plain text
  P-->>U: shown with textContent
```

#### UC15. Writing and reading the journal, format 2

Each item is one record (DE37): a body sealed under its own item key
(DE7), the key sealed under the data key (DE1). The server sees only its
metadata (DE38). The crypto Worker syncs into the cache (C5), keeps the
journal in memory while unlocked, and tells other tabs what changed.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant C as IndexedDB cache (C5)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  W->>C: read sealed rows, versions seen, deletions, since
  C-->>W: DE37, DE38
  W->>S: GET /api/sync since n
  S->>D: changes after n
  D-->>S: rows and deletions
  S-->>W: id, kind, version, k2 key, e2 body, deletions (DE37, DE38)
  W->>W: refuse a version not a whole number from 1, older ones, a held version with another body, deleted ids
  W->>C: store the sealed rows and versions
  C-->>W: stored
  W->>W: open DE7 under DE1, then the body (AAD user, kind, id, version)
  W-->>P: the journal in memory
  U->>P: saves an item
  P->>W: save (the record's fields)
  W->>W: seal under DE7, version + 1, padded to 256 bytes
  W->>S: POST /api/records (ops with base versions)
  S->>D: one batch: version and 1 GB quota checks per op, seq raised
  D-->>S: saved, or the batch refused
  S-->>W: saved, or 409 with the stale ids (one retry, merging the edit)
  W->>C: store what was saved
  C-->>W: stored
  W-->>P: saved, the changed ids (also told to other tabs)
  P-->>U: shown
```

In both formats, `place-upgrade.js` runs after each unlock. It saves the
people still on the older "Based in" line as City, State and Country. It
also saves the locations whose country is not a two-letter code yet. It
uses the same saves as the forms (UC14, UC15), so the fields are sealed as
before.

#### UC16. Searching and filtering

The server cannot search sealed text, so the device matches keywords. In format 1 the crypto Worker reads the sealed fields (DE31) and
the page sends the matching ids with the filters on plain columns (DE30).
In format 2 the whole search runs over the records in memory (DE37).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: keyword and filters
  alt format 1
    P->>W: match the keyword
    W->>S: the ties' sealed notes and titles
    S->>D: rows WHERE owner_id = ?
    D-->>S: DE30, DE31
    S-->>W: DE30, DE31
    W->>W: open and match the keyword
    W-->>P: matching ids
    P->>S: POST /api/ties/search (filters, match_ids, page)
    S->>D: filtered and paged on plain columns (DE30)
    D-->>S: rows, totals
    S-->>P: ties
  else format 2
    P->>P: match and filter the records in memory (DE37)
  end
  P-->>U: results
```

#### UC17. Adding and viewing photos and videos

The page redraws a photo (stripping its metadata) or re-encodes a video,
with the AAC encoder Worker (C3) for its sound where the browser cannot.
The crypto Worker seals it before upload. In format 1, it seals under
the data key (DE1) (DE32, its caption DE33). In format 2, it seals under
the file's own key (DE8) (DE39), listed in its item's record (DE37).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant E as AAC encoder Worker (C3)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  U->>P: chooses a photo or video
  P->>P: redraw on a canvas (no metadata), or re-encode to 480p
  P->>E: PCM audio, where the browser has no AAC encoder
  E-->>P: AAC
  P->>W: seal (thumbnail and full size, in 1 MB pieces)
  alt format 1
    W-->>P: sealed under DE1, AAD media id, part, piece (DE32), caption bound to it (DE33)
    P->>S: PUT /api/media/id (DE32, DE33)
    S->>D: the row, quota checked in the insert
    D-->>S: saved, or over quota
    S->>R: store the sealed object
    R-->>S: stored
    S-->>P: uploaded
  else format 2
    W-->>P: sealed under a new file key DE8 (DE39)
    P->>S: PUT /api/files/id (DE39)
    S->>D: the sizes, quota checked in the insert
    D-->>S: saved, or over quota
    S->>R: store the sealed object
    R-->>S: stored
    S-->>P: uploaded
    P->>W: save the item's record, listing the file and DE8 (DE37), as in UC15
    W-->>P: saved
  end
  U->>P: views it
  P->>W: open the thumbnail or full size
  W->>S: GET it
  S->>R: the object
  R-->>S: sealed bytes
  S-->>W: sealed bytes
  W-->>P: opened
  P-->>U: shown from a blob URL revoked on lock
```

#### UC18. Drawings, poses and poser presets

The drawing pad and the poser run on the page. In format 1, a drawing's
lines, a pose's numbers and a preset's angles (DE34, DE35, DE36) are plain
JSON, by choice. Their captions and names are sealed (DE31). In format 2 each is
a record (DE37). "Add to visuals" saves a picture of the pose as a photo
(UC17).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: draws, or poses the figure, and saves
  alt format 1
    P->>W: seal the caption or preset name (DE31)
    W-->>P: sealed
    P->>S: POST /api/drawings, /api/poses or /api/pose-presets (DE34, DE35, DE36, DE31)
    S->>D: checked against the format's limits, stored
    D-->>S: saved
    S-->>P: the saved drawing, pose or preset
    P->>S: PUT /api/visuals/order
    S->>D: every visual's position
    D-->>S: saved
    S-->>P: saved
  else format 2
    P->>W: save the drawing, pose or preset record and the item's record (DE37), as in UC15
    W-->>P: saved
  end
  P-->>U: in the item's visuals
```

#### UC19. Calendar and analytics

Both count ties on the device. Format 1 asks for only what the counting
needs (DE30). Format 2 reads the records in memory (DE37). The map's
outlines are part of the page.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: a period, roles, people, locations, tags
  alt format 1
    P->>S: POST /api/stats/ties (filters)
    S->>D: the ties in range, only counted columns (DE30)
    D-->>S: rows
    S-->>P: rows
  else format 2
    P->>P: the records in memory (DE37)
  end
  P->>P: count, chart, map
  P-->>U: Calendar and Analytics
```

#### UC20. A location's coordinates from a maps link

The device reads a full Google Maps link itself. It sends only a short
link. The Worker follows its redirects to Google's hosts (C17) to read the
coordinates. The device saves them with the location (DE30 or DE37).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant S as API Worker (C9)
  participant G as Google Maps short links (C17)
  U->>P: pastes a maps link
  alt full link
    P->>P: read the coordinates from it
  else short link
    P->>S: POST /api/locations/coords (the URL, in the body)
    S->>G: follow redirects (accepted hosts only)
    G-->>S: the full link
    S-->>P: coordinates
  end
  P-->>U: the coordinates, saved with the location (DE30 or DE37, UC14 or UC15)
```

#### UC40. Opening a saved link

An album or event link, a maps link, or Open link on a saved alias opens
another site (C21). The device makes the link from the sealed field
(DE31) or record (DE37) that it opened. The server is not part of it. An alias can
come from another account's shared profile (UC23, UC27).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant X as Linked site (C21)
  W-->>P: the opened field or record (DE31, DE37)
  P->>P: aliasLink or the saved link, http(s) only (links.js)
  P-->>U: Open link, only on a saved value
  U->>P: taps it
  P->>X: new tab, noopener noreferrer (the user's IP and browser, no referrer)
  X-->>U: the site
```

#### UC21. Converting format 1 to format 2

At an unlock, a format 1 account converts on its device. Each step can be
repeated, so an interrupted run picks up where it got to. The new records'
ids are HMACs under the id key (DE6).

```mermaid
sequenceDiagram
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  P->>S: POST /api/convert/start
  S->>D: converting (format 1 now refuses changes)
  D-->>S: saved
  S-->>P: started
  P->>S: read the whole format 1 journal
  S->>D: rows WHERE owner_id = ?
  D-->>S: DE30–DE36
  S-->>P: DE30–DE36
  P->>W: open it, plan one record per item (ids by HMAC under DE6)
  W-->>P: the plan
  P->>S: PUT /api/identity (DE9, set once)
  S->>D: store DE9
  D-->>S: stored, or one exists already
  S-->>P: saved, or 409 (then the stored DE9 is opened instead)
  loop each photo (DE32)
    W->>S: GET it
    S->>R: the object
    R-->>S: sealed bytes
    S-->>W: DE32
    W->>W: opened, sealed as a v3 file (DE8, DE39)
    W->>S: PUT /api/files/id
    S->>D: sizes, quota checked
    D-->>S: saved
    S->>R: store DE39
    R-->>S: stored
    S-->>W: uploaded, then read back
  end
  loop records in batches
    W->>S: POST /api/records (DE37)
    S->>D: one batch
    D-->>S: saved
    S-->>W: saved, then read back
  end
  P->>S: POST /api/convert/finish
  S->>D: format 2, every format 1 row deleted in one batch
  D-->>S: done, the old photos' ids
  S->>R: the old photos deleted (DE32)
  R-->>S: deleted
  S-->>P: finished
```

### Sharing and connecting

#### UC22. Making a share link

A share is a sealed snapshot (DE40), with its photos and videos sealed
again (DE41). The keys come from the link's own key (DE11). The owner
keeps the label and link key in the share's row (DE42), sealed under the
data key (DE31), to show the code again.

```mermaid
sequenceDiagram
  actor U as Owner
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  U->>P: chooses fields, expiry, uses, a tag
  P->>W: new share id and link key (DE11), seal the snapshot (DE40)
  W-->>P: DE11, DE40
  P->>W: seal the label and DE11 under DE1 (DE31)
  W-->>P: sealed
  P->>S: POST /api/shares (DE40, DE31, how many files)
  S->>D: the share's row (DE42), not ready yet, 50 an account
  D-->>S: saved
  S->>R: snapshot (DE40)
  R-->>S: stored
  S-->>P: created
  loop each photo or video
    P->>W: reshare it: opened, sealed again under a key from DE11 (DE41)
    W-->>P: DE41
    P->>S: PUT /api/shares/id/files/file (DE41)
    S->>D: counted in the 1 GB
    D-->>S: saved
    S->>R: store DE41
    R-->>S: stored
    S-->>P: uploaded
  end
  P->>S: POST /api/shares/id/ready
  S->>D: ready, expiry counted from now (DE42)
  D-->>S: saved
  S-->>P: ready
  P-->>U: the link, /open with the id and DE11 in the fragment, and a QR code
```

#### UC23. Opening a share and adding it to the journal

The page takes the link's key (DE11) out of the address at once, and
keeps it in memory through sign-in. Opening counts a use, and the last allowed one
ends the share. Adding it to the journal goes through the import (UC32),
with its photos sealed as mine. Each photo the Worker opens, thumbnail and
full size, carries an invisible mark (DE55). The Worker logs the mark's
record (DE56) before the photo leaves it, and refuses the photo if it
cannot. A file keeps one mark id while the journal stays unlocked. A
video added to the journal gets the same mark id in every frame
(`crypto/mark-video.js`): the Worker decodes it, marks each frame and
encodes it again as H.264, and tells the page how far it is. The page
shows only "Adding its visuals… 1 of 2 (40 %)", with no reason.

```mermaid
sequenceDiagram
  actor H as Link holder (C18)
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  H->>P: opens /open with the id and DE11
  P->>P: take DE11 out of the address, keep it in memory
  P->>S: POST /api/shares/open (id only), rate limited per account (C13)
  S->>D: the share (DE42), a use counted
  D-->>S: DE42, or nothing (ended or unknown: 404)
  S->>R: the snapshot
  R-->>S: DE40
  S-->>P: DE40
  P->>W: open DE40 with DE11
  W-->>P: contents, read strictly
  loop each photo's thumbnail
    P->>W: openShareThumb
    W->>S: POST /api/shares/files (DE41)
    S->>R: the object
    R-->>S: DE41
    S-->>W: DE41
    W->>W: opened with DE11. A new mark id (DE55), its record sealed to C23 (DE56)
    W->>S: POST /api/marks (DE55, DE56), rate limited per account (C13)
    S->>D: the row, with no owner
    D-->>S: saved, or 409 (the id in use: the Worker picks another)
    S-->>W: 201
    W->>W: the mark put in the pixels
    W-->>P: the thumbnail, marked
  end
  P-->>H: the shared item
  H->>P: Who is this?, then Add to my journal
  P->>S: the import (UC32), new items unmatched by name
  S-->>P: the new ids
  loop each photo or video
    P->>W: adopt it
    W->>S: POST /api/shares/files (DE41)
    S->>R: the object
    R-->>S: DE41
    S-->>W: DE41
    W->>W: opened with DE11, marked with its mark id (a video: in each frame)
    W-->>P: a video: how far it is, at each whole percent
    W->>W: sealed as mine (DE32 or DE39)
    W->>S: uploaded, as in UC17
    S-->>W: uploaded
    W-->>P: adopted
  end
  P-->>H: added to the journal (in format 2 its record lists the files, DE37)
```

#### UC24. Shared by me: showing a code again, revoking

The owner's list of shares (DE42) opens each label and link key (DE31).
Revoking deletes the row and, at once, its snapshot and files.

```mermaid
sequenceDiagram
  actor U as Owner
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  P->>S: GET /api/shares
  S->>D: my shares
  D-->>S: DE42
  S-->>P: rows (DE42: expiry, uses left, sealed label and link key DE31)
  P->>W: open the labels and link keys (never plain text)
  W-->>P: opened
  P-->>U: Shared by me
  U->>P: Show code
  P-->>U: the link and QR code again (DE11)
  U->>P: Revoke (confirms)
  P->>S: DELETE /api/shares/id
  S->>D: delete the row (DE42)
  D-->>S: deleted
  S->>R: delete the snapshot and files (DE40, DE41)
  R-->>S: deleted
  S-->>P: revoked
  P-->>U: gone from the list
```

#### UC25. Connecting accounts, format 2

A profile invite (a share, UC22) can offer to connect. Its snapshot holds
the inviter's identity public key (DE9) and an intro mailbox. The acceptor
seals an acceptance to that key. Each side keeps the other as a contact
record (DE45), with a pair key (DE10) and a mailbox (DE46) for the other.

```mermaid
sequenceDiagram
  actor I as Inviter
  participant ID as Inviter's device (C1, C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant AD as Acceptor's device (C18)
  ID->>S: POST /api/mailboxes (intro mailbox DE46, token hash DE16)
  S->>D: store DE46
  D-->>S: stored
  S-->>ID: created
  ID->>ID: the invite's snapshot (DE40) holds DE9's public key and the intro mailbox
  ID->>S: the share, as in UC22
  S-->>ID: ready
  ID->>ID: an invited contact record (DE45), as in UC15
  I->>AD: the share link (DE11)
  AD->>S: opens it (UC23)
  S-->>AD: DE40
  AD->>AD: Connect: a new pair key (DE10)
  AD->>S: POST /api/mailboxes (its own mailbox for the inviter, DE46)
  S->>D: store DE46
  D-->>S: stored
  S-->>AD: created
  AD->>AD: acceptance sealed with HPKE to DE9, bound to the share, MAC under DE11 (DE47)
  AD->>S: POST /api/mailboxes/id/messages (DE16, no cookie), rate limited per IP (C13)
  S->>D: DE47, if the token's hash matches
  D-->>S: stored
  S-->>AD: delivered
  AD->>AD: a contact record (DE45)
  ID->>S: GET /api/mailboxes/messages
  S->>D: my mailboxes' messages
  D-->>S: DE47
  S-->>ID: DE47
  ID->>ID: open, check the MAC, the contact active, their key and account id pinned (DE45)
  ID->>S: accepted message to their mailbox (m1 under DE10, DE47)
  S->>D: stored
  D-->>S: stored
  S-->>ID: delivered
  ID->>S: POST /api/mailboxes/messages/ack
  S->>D: delete the acknowledged messages
  D-->>S: deleted
  S-->>ID: done
  Note over ID,AD: Proving the claimed keys: each side challenges the other
  ID->>ID: 32 random bytes HPKE-sealed to the acceptor's pinned DE9, bound to both accounts, kept in DE45
  ID->>S: challenge (m1 under DE10, DE47)
  S->>D: stored
  D-->>S: stored
  S-->>ID: delivered
  AD->>S: GET /api/mailboxes/messages
  S->>D: my mailboxes' messages
  D-->>S: accepted, challenge (DE47)
  S-->>AD: DE47
  AD->>AD: open the challenge with my DE9 (only its holder can)
  AD->>S: proof (the bytes back), and a challenge of its own (DE47)
  S->>D: stored
  D-->>S: stored
  S-->>AD: delivered
  ID->>S: GET /api/mailboxes/messages
  S->>D: my mailboxes' messages
  D-->>S: proof, challenge (DE47)
  S-->>ID: DE47
  ID->>ID: the bytes match: the contact proven (DE45), and their challenge answered the same way
  Note over ID,AD: Once both are proven, both can show the safety number (DE48, UC29), and updates and sends go
```

#### UC26. Connecting accounts, format 1

Format 1 accounts connect through the server. An invite that offers to
connect gives a day's offer token when opened. With it, the acceptor makes
a connection (DE43): a row for each side, with its own sealed label
(DE31). The release clean-up deleted format 1's connections, so this
applies only to format 1 accounts that did not convert yet.

```mermaid
sequenceDiagram
  actor I as Inviter
  participant ID as Inviter's device (C1, C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant AD as Acceptor's device (C18)
  ID->>S: POST /api/shares (a profile invite with connect, DE42), as in UC22
  S-->>ID: ready
  I->>AD: the share link (DE11)
  AD->>S: POST /api/shares/open
  S->>D: the share, a use counted, and an offer (DE44: token hash, the invite's sealed label, a day)
  D-->>S: DE42, stored
  S-->>AD: the snapshot (DE40), the offer token
  AD->>S: POST /api/connections (offer, person_id, sealed label DE31)
  S->>D: a connection row for each side (DE43), the offer used (DE44)
  D-->>S: saved
  S-->>AD: connected
  ID->>S: GET /api/connections
  S->>D: my connections
  D-->>S: DE43
  S-->>ID: the new connection
  ID-->>I: the inviter's banner
```

#### UC27. Profile updates and other contact messages

Messages between contacts (DE47) are sealed under their pair key (DE10),
with the mailbox and a counter as AAD. The device reserves a
counter before sending, and the recipient applies each contact's messages in
counter order. A profile update replaces one still waiting.

```mermaid
sequenceDiagram
  participant X as Sender's device (C1, C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant Y as Recipient's device (C18)
  X->>X: "Me" saved, the profile differs from the one sent (DE45)
  X->>X: reserve the next counter (saved in DE45 before sending, as in UC15)
  X->>X: m1 under DE10, AAD mailbox and counter (DE47)
  X->>S: POST /api/mailboxes/id/messages (DE16, slot profile), rate limited per IP (C13)
  S->>D: DE47 (replacing a waiting profile), 100 waiting at most
  D-->>S: stored
  S-->>X: delivered
  X->>X: sent_profile saved (DE45)
  Y->>S: GET /api/mailboxes/messages (insertion order)
  S->>D: my mailboxes' messages
  D-->>S: DE47
  S-->>Y: DE47
  Y->>Y: acceptances first, then each contact's messages, opened and sorted by counter
  Y->>Y: applied if the counter is new (Updated info, a removal, a share), saved (DE45)
  Y->>S: POST /api/mailboxes/messages/ack
  S->>D: delete them
  D-->>S: deleted
  S-->>Y: done
```

#### UC28. Sending an item to a connection

The sender makes a one-use share (UC22, DE40–DE42) and sends its id and
link key (DE11) in a message under the pair key (DE10). The recipient sees
a banner and opens it as a link (UC23).

```mermaid
sequenceDiagram
  actor A as Sender
  participant X as Sender's device (C1, C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant Y as Recipient's device (C18)
  A->>X: Send to connection
  X->>S: a share for one use, 30 days (UC22: DE40–DE42)
  S-->>X: ready
  X->>X: share message with the share id and DE11, under DE10 (DE47)
  X->>S: POST to the recipient's mailbox (DE16)
  S->>D: DE47
  D-->>S: stored
  S-->>X: delivered (if not, the share is revoked)
  X-->>A: Sent to Alex
  Y->>S: GET /api/mailboxes/messages
  S->>D: my mailboxes' messages
  D-->>S: DE47
  S-->>Y: DE47
  Y->>Y: open it, a banner "Alex sent you a tie"
  Y->>S: Open: POST /api/shares/open, as a link would (UC23)
  S-->>Y: DE40
```

#### UC29. Verifying a safety number

Each device works out the safety number (DE48) from both identity keys
(DE9) and account ids. Scanning the other's QR code in person, then
confirming, marks the contact verified (DE45). A key or account id change
clears the mark.

```mermaid
sequenceDiagram
  actor U as User
  participant M as My device (C1, C2)
  participant T as Their device (C18)
  M->>M: DE48 from both DE9 public keys and account ids
  T-->>U: shows 12 blocks and a QR code of /verify with DE48
  U->>M: scans it
  M->>M: take DE48 out of the address, find the contact it matches (DE45)
  M-->>U: Verify Alex?
  U->>M: Mark as verified
  M->>M: the contact record verified (DE45, saved as in UC15)
  M-->>U: verified
```

#### UC30. Removing a connection

In format 2 the device tells the contact (a "removed" message, DE47), then
deletes the contact record (DE45) and its mailbox (DE46). In format 1 the
server deletes both sides' rows (DE43).

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1, C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant Y as Their device (C18)
  U->>P: Remove (and whether to keep their About on the card)
  alt format 2
    P->>S: removed message to their mailbox (DE47, under DE10)
    S->>D: DE47
    D-->>S: stored
    S-->>P: delivered (errors ignored)
    P->>S: DELETE /api/mailboxes/id (DE46)
    S->>D: delete DE46 and its messages
    D-->>S: deleted
    S-->>P: deleted
    P->>P: the contact record removed (DE45), as in UC15
    Y->>S: GET /api/mailboxes/messages
    S-->>Y: the removal (DE47)
    Y->>Y: quietly marks the contact removed
  else format 1
    P->>S: DELETE /api/connections/id?about=remove or keep
    S->>D: both sides' rows deleted (DE43)
    D-->>S: deleted
    S-->>P: removed
  end
  P-->>U: unlinked
```

### Your data

#### UC31. Exporting

The export holds everything in the account, opened on the device (DE51):
JSON, or a zip with the photos and an SVG of each drawing. Key wraps (DE5)
are never exported.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  U->>P: Export (with or without photos)
  P->>S: GET /api/data/export
  S->>D: the account's part (DE23, DE26, DE27, DE28), and in format 1 its journal (DE30–DE36)
  D-->>S: rows
  S-->>P: the export, sealed fields still sealed
  P->>W: open every field and caption, or the records (DE37)
  W-->>P: opened
  loop each photo or video, if chosen
    P->>W: open it
    W->>S: GET it (DE32 or DE39)
    S->>R: the object
    R-->>S: sealed bytes
    S-->>W: sealed bytes
    W-->>P: opened
  end
  P-->>U: JSON or zip, saved on the device (DE51)
```

#### UC32. Importing

The device reads an export or a CSV strictly. It matches names and finds
duplicates there. Then it seals and sends the import: as format 1's import
requests (DE30, DE31), or as records (DE37). Photos and drawings follow
once the rest is saved.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant W as Crypto Worker (C2)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  U->>P: chooses a file (DE51)
  P->>P: read it strictly, match names, find duplicates
  P-->>U: the preview
  U->>P: Import
  alt format 1
    P->>W: seal the encrypted fields (DE31)
    W-->>P: sealed
    P->>S: POST /api/data/import/items, ties, workshops
    S->>D: one batch each (DE30, DE31)
    D-->>S: saved
    S-->>P: the new ids
  else format 2
    P->>W: records (DE37), as in UC15
    W-->>P: saved
  end
  P->>S: photos (UC17) and drawings and poses (UC18)
  S-->>P: saved
  P-->>U: what was imported
```

### The service

#### UC33. Sending feedback

Feedback is plain text (DE28), for the operator to read. The form warns
not to put journal details in it. Each one sends the operator an email
through Email Routing (C15) with only its kind, the app version and the
time.

```mermaid
sequenceDiagram
  actor U as User
  participant P as Page (C1)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant M as Email Routing (C15)
  participant CP as Control plane (C20)
  participant O as Operator (C19)
  U->>P: Bug and feedback: kind and message
  P->>S: POST /api/feedback (DE28)
  S->>D: stored, at most FEEDBACK_PER_DAY
  D-->>S: stored, or over the day's limit
  S->>M: an email: kind, version, time only
  M-->>S: sent (a failure is only logged)
  S-->>P: thanks
  P-->>U: sent
  M->>O: delivered
  O->>CP: feedback.mjs
  CP->>D: query
  D-->>CP: DE28
  CP-->>O: the feedback, newest first
```

#### UC34. Notices from the operator

The operator writes notices (DE26) with `notice.mjs`, for everyone or one
account. The page shows them as plain-text banners, and dismissing one is
saved.

```mermaid
sequenceDiagram
  participant O as Operator (C19)
  participant CP as Control plane (C20)
  participant D as D1 (C10)
  participant S as API Worker (C9)
  participant P as Page (C1)
  actor U as User
  O->>CP: notice.mjs: text, who, from, until
  CP->>D: a notice (DE26)
  D-->>CP: stored
  CP-->>O: its id
  P->>S: GET /api/notices
  S->>D: on now, for me or everyone, not dismissed
  D-->>S: DE26
  S-->>P: DE26
  P-->>U: banners (textContent)
  U->>P: dismiss
  P->>S: POST /api/notices/id/dismiss
  S->>D: the dismissal (DE27)
  D-->>S: stored
  S-->>P: dismissed
  P-->>U: the banner gone
```

#### UC35. Push notifications

A device subscribes with the VAPID public key (DE20) and saves its
subscription (DE25). A mailbox delivery, or a notice posted with `--push`
found by the 5-minute cron (C14), sends a push with fixed text (DE52),
encrypted to the device.

```mermaid
sequenceDiagram
  participant Y as Device (C1)
  participant SW as Service worker (C4)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant T as Cron (C14)
  participant PS as Push service (C16)
  Y->>S: GET /api/push
  S-->>Y: DE20's public key
  Y->>PS: subscribe
  PS-->>Y: endpoint and keys
  Y->>S: POST /api/push/subscription (DE25, kinds)
  S->>D: DE25
  D-->>S: stored
  S-->>Y: subscribed
  Note over S,T: A mailbox message arrives, or the cron finds a notice to push
  T->>S: every 5 minutes
  S->>D: notices to push, and their subscriptions
  D-->>S: DE26, DE25
  S->>S: fixed text, RFC 8291 encryption, VAPID JWT signed with DE20 (DE52)
  S->>PS: push to the endpoint
  PS-->>S: accepted, or 404 or 410 (gone)
  S->>D: pushed_at, or delete a gone DE25
  D-->>S: saved
  PS->>SW: DE52
  SW-->>Y: the notification, a tap opens a path on this site
```

#### UC36. Release notes and reloading into a new version

Every deploy, through the control plane (C20), gets a new version. A page
left open asks `/api/version` and reloads into a newer one. After
unlocking, the release notes dialog ("What's new") shows the releases not seen yet (DE23, UC12).

```mermaid
sequenceDiagram
  participant O as Operator (C19)
  participant CP as Control plane (C20)
  participant A as Static assets (C8)
  participant S as API Worker (C9)
  participant P as Page (C1)
  O->>CP: npm run deploy:prod (a new version)
  CP->>A: static files
  A-->>CP: live
  CP->>S: Worker code, tagged with the version
  S-->>CP: live
  CP-->>O: deployed
  P->>S: GET /api/version (on showing sign-in or unlock, and before either)
  S-->>P: the version
  P->>P: newer than mine?
  P->>A: reload into it
  A-->>P: the new version's page
```

#### UC37. Inviting someone (operator)

Sign-up is invite-only. The operator makes a code (DE15) with
`invite.mjs`, which stores only its hash, and gives it out.

```mermaid
sequenceDiagram
  participant O as Operator (C19)
  participant CP as Control plane (C20)
  participant D as D1 (C10)
  actor N as New user
  O->>O: invite.mjs makes an 80-bit code (DE15)
  O->>CP: its hash and expiry
  CP->>D: stored (14 days, one use)
  D-->>CP: stored
  CP-->>O: done
  O->>N: the code
  N->>N: signs up with it (UC1)
```

#### UC38. The daily backup, and restoring one

The daily cron (C14) has the Worker back up every table (DE50). The
backup is sealed with the backup public key (DE21), so the Worker cannot
open its own backups. Only
the operator, with the private key, can. The journal inside stays sealed,
as it was in D1.

```mermaid
sequenceDiagram
  participant T as Cron (C14)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant B as R2 backups (C12)
  participant CP as Control plane (C20)
  participant O as Operator (C19)
  T->>S: daily at 03:17
  S->>D: every table in one batch
  D-->>S: rows
  S->>S: gzip, sealed to DE21's X-Wing public key (DE50)
  S->>B: store DE50
  B-->>S: stored
  S->>B: list, delete ones over 30 days
  B-->>S: deleted
  O->>CP: download one
  CP->>B: get DE50
  B-->>CP: DE50
  CP-->>O: DE50
  O->>O: restore-backup.mjs: a passphrase opens DE21's private key (DE57's for an older NNB1 backup), then DE50
```

#### UC39. The daily clean-up and sweep

The same daily cron deletes what ran out, and objects in R2 with no
row left.

```mermaid
sequenceDiagram
  participant T as Cron (C14)
  participant S as API Worker (C9)
  participant D as D1 (C10)
  participant R as R2 photos (C11)
  T->>S: daily at 03:17
  S->>D: delete ended sessions (DE14) and expired challenges (DE18)
  D-->>S: deleted
  S->>D: ended shares (DE42), expired offers (DE44), mailboxes and messages (DE46, DE47), link requests (DE49)
  D-->>S: deleted, the ended shares' object keys
  S->>D: marks over 730 days old (DE55, DE56)
  D-->>S: deleted
  S->>R: the ended shares' snapshots and files (DE40, DE41)
  R-->>S: deleted
  S->>R: list the objects
  R-->>S: object keys
  S->>D: which have a row
  D-->>S: DE32, DE39, DE41 rows
  S->>R: sweep: objects with no row
  R-->>S: deleted
```
