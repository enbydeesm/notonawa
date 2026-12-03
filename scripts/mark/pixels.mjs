// A picture file's pixels, for the mark decoder (decode.mjs). Node has no
// image decoder, so headless Chrome decodes it: the same Chrome as the
// walkthrough's (CHROME_PATH, or Google Chrome's usual place), with no
// package to add. It opens nothing but about:blank, and the picture goes to
// it as a data address.

import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
 * @param {string} file a JPEG, PNG or WebP
 * @returns {Promise<{ width: number, height: number, data: Uint8ClampedArray }>}
 */
export async function readPixels(file) {
  const bytes = readFileSync(file);
  const dir = mkdtempSync(path.join(tmpdir(), "notonawa-mark-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const chrome = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${port}`, "--no-first-run", `--user-data-dir=${dir}`, "about:blank",
  ], { stdio: "ignore" });
  try {
    const page = (await pagesAt(`http://127.0.0.1:${port}/json`)).find((p) => p.type === "page");
    if (!page) throw new Error("Chrome opened no page.");
    // The page draws the picture and gives back its size and its RGBA bytes in base64.
    const value = await evaluate(page.webSocketDebuggerUrl, `(async () => {
      const blob = await (await fetch(${JSON.stringify(`data:application/octet-stream;base64,${bytes.toString("base64")}`)})).blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d");
      context.drawImage(bitmap, 0, 0);
      const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      let text = "";
      for (let i = 0; i < data.length; i += 0x8000) text += String.fromCharCode(...data.subarray(i, i + 0x8000));
      return JSON.stringify({ width: bitmap.width, height: bitmap.height, data: btoa(text) });
    })()`);
    if (typeof value !== "string") throw new Error(`Chrome could not read ${file} as a picture.`);
    const { width, height, data } = JSON.parse(value);
    return { width, height, data: new Uint8ClampedArray(Buffer.from(data, "base64")) };
  } finally {
    chrome.kill();
    rmSync(dir, { recursive: true, force: true });
  }
}
