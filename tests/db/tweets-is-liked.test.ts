import { beforeEach, describe, expect, it } from "vitest";

import { getFeed, getTweetsByUser } from "~/services/tweets.server";

import { emptyTables, insertLike, insertProfile, insertTweet } from "../setup/seed";

// Regression tests for decision D2: isLiked is always a boolean, never null.
// They assert toBe(false), because null would pass toBeFalsy().

describe("isLiked on tweets", () => {
  beforeEach(emptyTables);

  it("a tweet with no likes has isLiked false in the feed", async () => {
    const alice = await insertProfile("alice");
    await insertTweet(alice, "Nobody has liked this yet", "2026-01-01T10:00:00Z");

    const [tweet] = await getFeed(alice);

    expect(tweet?.isLiked).toBe(false);
  });

  it("a tweet with no likes has isLiked false in a user's tweets", async () => {
    const alice = await insertProfile("alice");
    const bob = await insertProfile("bob");
    await insertTweet(alice, "Nobody has liked this yet", "2026-01-01T10:00:00Z");

    const [seenByBob] = await getTweetsByUser(alice, bob);
    const [seenSignedOut] = await getTweetsByUser(alice, null);

    expect(seenByBob?.isLiked).toBe(false);
    expect(seenSignedOut?.isLiked).toBe(false);
  });

  it("a tweet the viewer liked has isLiked true, and a tweet only someone else liked has isLiked false", async () => {
    const alice = await insertProfile("alice");
    const bob = await insertProfile("bob");
    const carol = await insertProfile("carol");
    const likedByBob = await insertTweet(alice, "Bob likes this", "2026-01-01T10:00:00Z");
    const likedByCarol = await insertTweet(alice, "Only Carol likes this", "2026-01-01T11:00:00Z");
    await insertLike(likedByBob, bob);
    await insertLike(likedByCarol, carol);

    for (const tweets of [await getFeed(bob), await getTweetsByUser(alice, bob)]) {
      const isLikedById = new Map(tweets.map((tweet) => [tweet.id, tweet.isLiked]));

      expect(isLikedById.get(likedByBob)).toBe(true);
      expect(isLikedById.get(likedByCarol)).toBe(false);
    }
  });
});
