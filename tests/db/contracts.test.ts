import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";

import { FeedOutput, PostTweetOutput, ProfileOutput, ViewerOutput } from "~/contracts";
import { validateToken, type AuthUser } from "~/services/auth.server";
import { getProfile, type ProfileRecord } from "~/services/profiles.server";
import { createTweet, getFeed, type TweetRecord } from "~/services/tweets.server";

import { emptyTables, insertLike, insertProfile, insertTweet } from "../setup/seed";

// Contract tests: each one calls a real service against the test database and
// parses the result with the output schema the front doors use. If a service
// changes its output shape, `parse` throws and names the field that drifted.
//
// The expectTypeOf lines are checked by `tsc`, not at run time: they fail the
// typecheck if a service's declared return type stops fitting its contract.

describe("service results satisfy the shared contracts", () => {
  beforeEach(emptyTables);

  it("the feed the service returns satisfies FeedOutput and names authors by username, not profile id", async () => {
    expectTypeOf<TweetRecord[]>().toExtend<z.input<typeof FeedOutput>>();

    const alice = await insertProfile("alice");
    const bob = await insertProfile("bob");
    await insertTweet(alice, "Nobody has liked this yet", "2026-01-01T10:00:00Z");
    const liked = await insertTweet(alice, "Bob likes this", "2026-01-01T11:00:00Z");
    await insertLike(liked, bob);

    const feed = FeedOutput.parse(await getFeed(bob));

    expect(feed.map((tweet) => [tweet.content, tweet.likeCount, tweet.isLiked])).toEqual([
      ["Bob likes this", 1, true],
      ["Nobody has liked this yet", 0, false],
    ]);
    expect(feed[0]?.createdAt).toBe("2026-01-01T11:00:00.000Z");
    expect(feed[0]?.username).toBe("alice");
    expect(feed[0]).not.toHaveProperty("profileId");
    // The schema parses its own output again unchanged.
    expect(FeedOutput.parse(feed)).toEqual(feed);
  });

  it("the profile the service returns satisfies ProfileOutput and carries no email or id once parsed, and an unknown username gives null", async () => {
    expectTypeOf<ProfileRecord | null>().toExtend<z.input<typeof ProfileOutput>>();

    const alice = await insertProfile("alice");

    const record = await getProfile("alice");
    const profile = ProfileOutput.parse(record);

    expect(record).toHaveProperty("email");
    expect(record).toHaveProperty("id", alice);
    expect(profile).not.toHaveProperty("email");
    expect(profile).not.toHaveProperty("id");
    expect(profile).toMatchObject({ username: "alice", bio: null, avatarUrl: null });
    expect(ProfileOutput.parse(profile)).toEqual(profile);

    expect(ProfileOutput.parse(await getProfile("nobody"))).toBeNull();
  });

  it("the tweet the service creates satisfies PostTweetOutput and carries no profile id once parsed", async () => {
    expectTypeOf<Awaited<ReturnType<typeof createTweet>>>().toExtend<
      z.input<typeof PostTweetOutput>
    >();

    const alice = await insertProfile("alice");

    const record = await createTweet(alice, "Hello, Tweeter");
    const tweet = PostTweetOutput.parse(record);

    expect(record).toHaveProperty("profileId", alice);
    expect(tweet).not.toHaveProperty("profileId");
    expect(tweet).toMatchObject({ content: "Hello, Tweeter" });
    expect(PostTweetOutput.parse(tweet)).toEqual(tweet);
  });

  it("a valid token resolves to its user, who satisfies ViewerOutput without an id, and an unknown token resolves to nobody", async () => {
    expectTypeOf<AuthUser | null>().toExtend<z.input<typeof ViewerOutput>>();

    const alice = await insertProfile("alice");

    const viewer = ViewerOutput.parse(await validateToken(alice));

    expect(viewer).toEqual({ username: "alice", bio: null, avatarUrl: null });
    expect(viewer).not.toHaveProperty("id");
    expect(await validateToken(uuidv7())).toBeNull();
  });
});
