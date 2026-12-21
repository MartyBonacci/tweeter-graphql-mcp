import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { PostTweetInput, ProfileInput } from "~/contracts";

describe("shared contracts", () => {
  it('a 141-character tweet is rejected with the message "Tweet must be 140 characters or less"', () => {
    const result = PostTweetInput.safeParse({ content: "a".repeat(141) });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      "Tweet must be 140 characters or less",
    ]);
  });

  it("any tweet of 1 to 140 characters is accepted, and any longer one is rejected", () => {
    // The rule counts JavaScript string length. Each "grapheme-ascii" unit is
    // one printable ASCII character, which is exactly 1 in `.length`, so
    // minLength and maxLength control `.length` directly.
    const ascii = { unit: "grapheme-ascii" } as const;

    fc.assert(
      fc.property(fc.string({ ...ascii, minLength: 1, maxLength: 140 }), (content) => {
        expect(content.length).toBeGreaterThanOrEqual(1);
        expect(content.length).toBeLessThanOrEqual(140);
        expect(PostTweetInput.safeParse({ content }).success).toBe(true);
      }),
    );

    fc.assert(
      fc.property(fc.string({ ...ascii, minLength: 141, maxLength: 1000 }), (content) => {
        expect(content.length).toBeGreaterThan(140);
        expect(PostTweetInput.safeParse({ content }).success).toBe(false);
      }),
    );
  });

  it("a username that breaks the signup rule is rejected", () => {
    expect(ProfileInput.safeParse({ username: "alice_01" }).success).toBe(true);

    for (const username of ["al", "a".repeat(21), "alice smith", "alice!"]) {
      expect(ProfileInput.safeParse({ username }).success).toBe(false);
    }
  });
});
