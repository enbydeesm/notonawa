/* global Worker */
// Starts the AAC encoder's Worker, bundled into public/js/vendor/aac-encoder.js
// by scripts/vendor.mjs in place of the package's own ./encode.worker, which
// starts it from a blob: URL that the CSP refuses (worker-src 'self', and
// Trusted Types). Ours starts the same code from its own file,
// /js/vendor/aac-encoder-worker.js, the one script public/_headers lets
// compile WebAssembly.

const WORKER_URL = "/js/vendor/aac-encoder-worker.js";

// The CSP's Trusted Types rules only let a script URL through a named policy
// (trusted-types … aac-encoder in public/_headers); this one allows just the
// encoder's Worker. Browsers without Trusted Types take the plain URL.
const trustedTypes = globalThis.trustedTypes;
let policy = null;

export default async function createWorker() {
  policy ??= trustedTypes?.createPolicy("aac-encoder", {
    createScriptURL: (url) => {
      if (url !== WORKER_URL) throw new TypeError(`Not the AAC encoder's Worker: ${url}`);
      return url;
    },
  });
  // A classic script, as the package builds it.
  return new Worker(policy ? policy.createScriptURL(WORKER_URL) : WORKER_URL);
}
