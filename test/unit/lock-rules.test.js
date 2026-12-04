import { describe, it, expect } from "vitest";
import {
  shouldLock, unlockLimitMs, unlockLabel, lastUse, UNLOCK_MINUTES, DEFAULT_UNLOCK_MINUTES,
} from "../../public/js/lock-rules.js";
import { UNLOCK_MINUTES as SERVER_MINUTES } from "../../src/account/settings.js";

const MIN = 60 * 1000;
const NOW = 1_000_000_000;

describe("unlock limit", () => {
  it("offers 10 minutes, 1 hour, 8 hours and 1 day, as the server accepts", () => {
    expect([...UNLOCK_MINUTES]).toEqual([10, 60, 480, 1440]);
    expect([...UNLOCK_MINUTES]).toEqual(SERVER_MINUTES);
    expect(UNLOCK_MINUTES.map(unlockLabel)).toEqual(["10 minutes", "1 hour", "8 hours", "1 day"]);
  });

  it("is an hour until one's chosen, and for anything unknown", () => {
    expect(DEFAULT_UNLOCK_MINUTES).toBe(60);
    expect(unlockLimitMs(null)).toBe(60 * MIN);
    expect(unlockLimitMs(undefined)).toBe(60 * MIN);
    expect(unlockLimitMs(5)).toBe(60 * MIN);
    expect(unlockLimitMs(10)).toBe(10 * MIN);
    expect(unlockLimitMs(1440)).toBe(1440 * MIN);
  });
});

describe("shouldLock", () => {
  it("locks once the limit has passed without use", () => {
    const limitMs = unlockLimitMs(10);
    expect(shouldLock({ now: NOW, lastActivity: NOW - 9 * MIN, limitMs })).toBe(false);
    expect(shouldLock({ now: NOW, lastActivity: NOW - 10 * MIN, limitMs })).toBe(true);
  });

  it("keeps a day's limit through hours in the background", () => {
    const limitMs = unlockLimitMs(1440);
    expect(shouldLock({ now: NOW, lastActivity: NOW - 8 * 60 * MIN, limitMs })).toBe(false);
    expect(shouldLock({ now: NOW, lastActivity: NOW - 24 * 60 * MIN, limitMs })).toBe(true);
  });
});

describe("lastUse", () => {
  it("counts another tab's later use", () => {
    expect(lastUse(NOW, NOW - 30 * MIN, NOW - 2 * MIN)).toBe(NOW - 2 * MIN);
    expect(lastUse(NOW, NOW - 2 * MIN, NOW - 30 * MIN)).toBe(NOW - 2 * MIN);
    expect(lastUse(NOW, NOW - 2 * MIN, null)).toBe(NOW - 2 * MIN);
    expect(lastUse(NOW, NOW - 2 * MIN, NaN)).toBe(NOW - 2 * MIN);
  });

  it("reads a time in the future as now", () => {
    expect(lastUse(NOW, NOW - 30 * MIN, NOW + 1e9)).toBe(NOW);
  });
});
