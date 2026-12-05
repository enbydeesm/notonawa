// A picture's or a video's pixels, for the mark decoder (decode.mjs). Node
// has no image or video decoder, so headless Chrome decodes them: the same
// Chrome as the walkthrough's (CHROME_PATH, or Google Chrome's usual
// place), with no package to add. A picture goes to about:blank as a data
// address. A video comes from a server on 127.0.0.1 that lives only for the
// read, with the app's own copy of mediabunny, which decodes its frames.

import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

/**
 * Asks Chrome's debugging port for its pages until it answers.
 * @param {string} url
 * @returns {Promise<{ type: string, webSocketDebuggerUrl: string }[]>}
 */
async function pagesAt(url) {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res.json();
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Chrome did not start. Set CHROME_PATH to a Chrome that is not a snap.");
}

/**
 * Runs an expression in the page and gives back its value.
 * @param {string} socketUrl
 * @param {string} expression
 * @returns {Promise<unknown>}
 */
async function evaluate(socketUrl, expression) {
  const ws = new WebSocket(socketUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });
  /** @type {Promise<any>} */
  const reply = new Promise((resolve) => ws.addEventListener("message", (event) => resolve(JSON.parse(String(event.data)))));
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
  const msg = await reply;
  ws.close();
  return msg.result?.exceptionDetails ? undefined : msg.result?.result?.value;
}

/**
 * Starts Chrome on an address, runs work with its page's debugging socket,
 * and stops Chrome.
 * @template T
 * @param {string} address
 * @param {(socketUrl: string) => Promise<T>} work
 * @returns {Promise<T>}
 */
async function withChrome(address, work) {
  const dir = mkdtempSync(path.join(tmpdir(), "notonawa-mark-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const chrome = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${port}`, "--no-first-run", `--user-data-dir=${dir}`,
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", address,
  ], { stdio: "ignore" });
  try {
    const page = (await pagesAt(`http://127.0.0.1:${port}/json`)).find((p) => p.type === "page");
    if (!page) throw new Error("Chrome opened no page.");
    return await work(page.webSocketDebuggerUrl);
  } finally {
    chrome.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * In the page: the canvas's RGBA bytes in base64, as JSON with its size,
 * kept in window.out_. The expression gives its length.
 */
const CANVAS_OUT = `
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let text = "";
  for (let i = 0; i < data.length; i += 0x8000) text += String.fromCharCode(...data.subarray(i, i + 0x8000));
  window.out_ = JSON.stringify({ width: canvas.width, height: canvas.height, data: btoa(text) });
  return window.out_.length;`;

/** The most characters in one answer. A larger answer never arrives. */
const SLICE = 4_000_000;

/**
 * Reads window.out_ from the page in slices.
 * @param {string} socketUrl
 * @param {unknown} length what the CANVAS_OUT expression gave
 * @returns {Promise<string | undefined>}
 */
async function readOut(socketUrl, length) {
  if (typeof length !== "number") return undefined;
  let text = "";
  for (let at = 0; at < length; at += SLICE) {
    text += await evaluate(socketUrl, `window.out_.slice(${at}, ${at + SLICE})`);
  }
  return text;
}

/**
 * @param {unknown} value the page's JSON
 * @returns {{ width: number, height: number, data: Uint8ClampedArray }}
 */
function picture(value) {
  const { width, height, data } = JSON.parse(String(value));
  return { width, height, data: new Uint8ClampedArray(Buffer.from(data, "base64")) };
}

/**
 * @param {string} file a JPEG, PNG or WebP
 * @returns {Promise<{ width: number, height: number, data: Uint8ClampedArray }>}
 */
export async function readPixels(file) {
  const bytes = readFileSync(file);
  return withChrome("about:blank", async (socket) => {
    const value = await readOut(socket, await evaluate(socket, `(async () => {
      const blob = await (await fetch(${JSON.stringify(`data:application/octet-stream;base64,${bytes.toString("base64")}`)})).blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d");
      context.drawImage(bitmap, 0, 0);${CANVAS_OUT}
    })()`));
    if (typeof value !== "string") throw new Error(`Chrome could not read ${file} as a picture.`);
    return picture(value);
  });
}

/**
 * A video's frames: the mean of `count` frames spread over it (the mark is
 * the same in each frame, so it adds up while the picture changes), and
 * `singles` of those frames on their own.
 * @param {string} file an MP4, MOV or WebM
 * @param {{ count?: number, singles?: number }} [options]
 * @returns {Promise<{ mean: { width: number, height: number, data: Uint8ClampedArray },
 *   frames: { width: number, height: number, data: Uint8ClampedArray }[] }>}
 */
export async function readVideoFrames(file, { count = 30, singles = 6 } = {}) {
  const server = createServer((req, res) => {
    if (req.url === "/video") return res.end(readFileSync(file));
    if (req.url === "/mediabunny.js") {
      res.setHeader("content-type", "text/javascript");
      return res.end(readFileSync(new URL("../../public/js/vendor/mediabunny.js", import.meta.url)));
    }
    res.setHeader("content-type", "text/html");
    res.end("<!DOCTYPE html><title>frames</title>");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(undefined)));
  const address = /** @type {import("node:net").AddressInfo} */ (server.address());
  try {
    return await withChrome(`http://127.0.0.1:${address.port}/`, async (socket) => {
      // Chrome can show about:blank first, which is "complete" already.
      const ready = `location.port === "${address.port}" && document.readyState === "complete"`;
      for (let i = 0; i < 100 && await evaluate(socket, ready) !== true; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const made = await evaluate(socket, `(async () => {
        const mb = await import("/mediabunny.js");
        const bytes = await (await fetch("/video")).arrayBuffer();
        const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BufferSource(bytes) });
        const track = await input.getPrimaryVideoTrack();
        const width = await track.getDisplayWidth(), height = await track.getDisplayHeight();
        const start = await track.getFirstTimestamp(), length = (await track.computeDuration()) - start;
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const sum = new Float32Array(width * height * 4);
        window.frames_ = [];
        const pick = new Set(Array.from({ length: ${singles} }, (_, i) => Math.floor(((i + 0.5) * ${count}) / ${singles})));
        const times = Array.from({ length: ${count} }, (_, i) => start + ((i + 0.5) * length) / ${count});
        let i = 0;
        for await (const sample of new mb.VideoSampleSink(track).samplesAtTimestamps(times)) {
          if (sample) {
            sample.draw(context, 0, 0, width, height);
            sample.close();
            const data = context.getImageData(0, 0, width, height).data;
            for (let p = 0; p < data.length; p++) sum[p] += data[p];
            if (pick.has(i)) window.frames_.push(new ImageData(new Uint8ClampedArray(data), width, height));
          }
          i++;
        }
        const mean = new ImageData(width, height);
        for (let p = 0; p < sum.length; p++) mean.data[p] = sum[p] / ${count};
        window.frames_.unshift(mean);
        window.canvas_ = canvas;
        return window.frames_.length;
      })().catch((err) => String(err))`);
      if (typeof made !== "number") throw new Error(`Chrome could not read ${file} as a video: ${made}`);
      // One frame at a time: the page keeps one copy of the text.
      const out = [];
      for (let i = 0; i < made; i++) {
        out.push(picture(await readOut(socket, await evaluate(socket, `(() => {
          const canvas = window.canvas_, context = canvas.getContext("2d");
          context.putImageData(window.frames_[${i}], 0, 0);${CANVAS_OUT}
        })()`))));
      }
      return { mean: out[0], frames: out.slice(1) };
    });
  } finally {
    server.close();
  }
}
