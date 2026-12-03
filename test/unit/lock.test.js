// Locking by itself (public/js/lock.js), with the page's document and
// window stubbed and the clock faked: the wiring around lock-rules.js.
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";

const vault = vi.hoisted(() => ({ isUnlocked: () => true, lock: vi.fn() }));
vi.mock("../../public/js/vault.js", () => vault);

const MIN = 60 * 1000;
/** @type {EventTarget & { hidden: boolean }} */
const doc = Object.assign(new EventTarget(), { hidden: false });
const win = new EventTarget();

beforeAll(async () => {
  vi.useFakeTimers();
  /** @type {any} */ (globalThis).document = doc;
  /** @type {any} */ (globalThis).window = win;
  // A path in a variable: page code, which the tests' type check shouldn't follow.
  const lockModule = "../../public/js/lock.js";
  const { watchForLock } = await import(lockModule);
  watchForLock();
});

beforeEach(() => {
  // Each test starts just used, and visible.
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  vault.lock.mockClear();
});

describe("watchForLock", () => {
  it("T28: locks after 15 minutes without use, and not while it's used", async () => {
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(5 * MIN);
      doc.dispatchEvent(new Event("pointerdown"));
    }
    expect(vault.lock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(15 * MIN);
    expect(vault.lock).toHaveBeenCalled();
  });

  it("T28: locks after 5 minutes hidden, checked again on coming back", async () => {
    doc.hidden = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    // A background tab's timers barely run: the check on return catches it.
    vi.setSystemTime(Date.now() + 6 * MIN);
    doc.hidden = false;
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(vault.lock).toHaveBeenCalled();
  });

  it("T28: locks when the page goes away", () => {
    win.dispatchEvent(new Event("pagehide"));
    expect(vault.lock).toHaveBeenCalled();
  });
});
