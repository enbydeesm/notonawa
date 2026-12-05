// What threat-model.md counts on PRIVACY.md to say. A wording change that
// drops one of these is a change to a mitigation: update the threat model
// with it, or keep the promise. Spaces and line breaks don't matter.
import { describe, it, expect } from "vitest";
import policy from "../../PRIVACY.md?raw";

const text = policy.replace(/\s+/g, " ");

/** @type {[string, string][]} the threats each sentence answers, and the sentence */
const PROMISES = [
  ["P28, T48", "This means we can open your journal."],
  ["P13", "We only count basic totals"],
  ["P1, P7", "We don't store it and we keep no request logs."],
  ["P6", "Only store photos and videos of people who have agreed to it."],
  ["P1, P12", "how many times it can be and has been opened (not by whom)"],
  ["T27", "which browsers never send to us"],
  ["P2, P9", "a mailbox has an owner but no record of who writes to it"],
  ["P16", "it updates when you change it, with the same fields"],
  ["P17", "Revoking doesn't take back what someone already added."],
  ["P15", "Please only record what they would be comfortable with, and remove it if they ask."],
  ["P14", "share only what the people on it would be comfortable with."],
  ["P8, P19, T31", "Both are gone after 30 days."],
  ["T53", "the backups keep the old recovery copy for up to 30 days."],
  ["P30", "it stays in the copy you add to your journal, in your export, and in a screenshot."],
  ["P31", "We open a note only for a photo or video that someone reports as passed on."],
  ["P31", "Notes of marks on shared photos** and videos are deleted after two"],
];

describe("PRIVACY.md", () => {
  for (const [threats, sentence] of PROMISES) {
    it(`${threats}: says "${sentence}"`, () => {
      expect(text).toContain(sentence);
    });
  }

  // P20 is open: "Where your data is stored" still has a placeholder. This
  // passes while it's there; once P20 is fixed it fails: drop the .fails.
  it.fails("P20: has no [placeholder] left in it", () => {
    expect(policy).not.toMatch(/\[[^\]]+\](?!\()/);
  });
});
