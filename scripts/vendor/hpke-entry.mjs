// The HPKE parts the contacts' identity keys use, bundled by
// scripts/vendor.mjs into one minified public/js/vendor/hpke.js: the
// suite MLKEM768-X25519 (X-Wing, HPKE id 0x647a), HKDF-SHA256 and
// AES-256-GCM, from hpke-js (@hpke/core and @hpke/hybridkem-x-wing). The
// KEM is pure JavaScript (the mlkem package and noble's X25519 and SHA-3),
// in every browser; the KDF and AEAD are on Web Crypto. Add a name here
// (and to hpke.d.ts beside this file) to use it.
export { CipherSuite, HkdfSha256, Aes256Gcm } from "@hpke/core";
export { XWing } from "@hpke/hybridkem-x-wing";
