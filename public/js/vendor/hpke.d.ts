// Types for public/js/vendor/hpke.js, the parts of hpke-js (@hpke/core and
// @hpke/hybridkem-x-wing) that scripts/vendor/hpke-entry.mjs bundles. Ours,
// not the packages' (as three.d.ts is three.js's): just those parts, in
// base mode and single-shot seal and open. Copied beside the bundle by
// scripts/vendor.mjs; edit this one, never the copy.

type Bytes = ArrayBuffer | ArrayBufferView;

/** A KEM, KDF or AEAD as the suite takes it; opaque here but for its id. */
interface Algorithm {
  readonly id: number;
}

/** X-Wing (MLKEM768-X25519, KEM id 0x647a): a 32-byte private key (its seed), a 1,216-byte public key, a 1,120-byte encapsulated secret. */
export declare class XWing implements Algorithm {
  readonly id: number;
  readonly encSize: number;
  readonly publicKeySize: number;
  readonly privateKeySize: number;
  generateKeyPair(): Promise<CryptoKeyPair>;
  serializePublicKey(key: CryptoKey): Promise<ArrayBuffer>;
  deserializePublicKey(key: Bytes): Promise<CryptoKey>;
  serializePrivateKey(key: CryptoKey): Promise<ArrayBuffer>;
  deserializePrivateKey(key: Bytes): Promise<CryptoKey>;
  /** The key pair a private key (its 32-byte seed) gives. */
  generateKeyPairDerand(seed: Uint8Array): Promise<CryptoKeyPair>;
  decap(params: { enc: Bytes; recipientKey: CryptoKey | CryptoKeyPair }): Promise<ArrayBuffer>;
}

/** HKDF-SHA256 (KDF id 0x0001), on Web Crypto. */
export declare class HkdfSha256 implements Algorithm {
  readonly id: number;
}

/** AES-256-GCM (AEAD id 0x0002), on Web Crypto. */
export declare class Aes256Gcm implements Algorithm {
  readonly id: number;
}

export declare class CipherSuite {
  constructor(params: { kem: XWing; kdf: HkdfSha256; aead: Aes256Gcm });
  readonly kem: XWing;
  readonly kdf: HkdfSha256;
  readonly aead: Aes256Gcm;
  /** Base mode, one message: the encapsulated secret and the ciphertext. */
  seal(params: { recipientPublicKey: CryptoKey; info?: Bytes }, plaintext: Bytes, aad?: Bytes): Promise<{ enc: ArrayBuffer; ct: ArrayBuffer }>;
  open(params: { recipientKey: CryptoKey | CryptoKeyPair; enc: Bytes; info?: Bytes }, ciphertext: Bytes, aad?: Bytes): Promise<ArrayBuffer>;
}
