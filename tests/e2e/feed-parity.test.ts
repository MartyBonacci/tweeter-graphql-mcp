import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { emptyTables, insertLike, insertProfile, insertTweet } from "../setup/seed";
import { postGraphQL, START_TIMEOUT_MS, startBuiltApp, type RunningApp } from "./app-server";

// The parity test: the feed page moved from REST to GraphQL, and this proves
// it gets the same feed. Same database state, same user, same running
// server; REST and GraphQL must agree on which tweets, in which order, and
// on every field GraphQL returns. It is the pattern for moving the next page.

let app: RunningApp;

beforeAll(async () => {
  app = await startBuiltApp();
}, START_TIMEOUT_MS);

afterAll(async () => {
  await app?.stop();
});

beforeEach(emptyTables);

/** Every field of a GraphQL `Tweet`. */
const TWEET_FIELDS = [
  "id",
  "content",
  "createdAt",
  "username",
  "avatarUrl",
  "likeCount",
  "isLiked",
] as const;

type FeedTweet = Record<(typeof TWEET_FIELDS)[number], unknown>;

/** Keep only the fields GraphQL returns, so REST's extra fields do not count. */
function pickTweetFields(tweet: Record<string, unknown>): FeedTweet {
  return Object.fromEntries(TWEET_FIELDS.map((field) => [field, tweet[field]])) as FeedTweet;
}

describe("the feed through both doors", () => {
  it("REST and GraphQL return the same feed in the same order", async () => {
    const alice = await insertProfile("alice");
    const bob = await insertProfile("bob");
    const oldest = await insertTweet(alice, "Oldest, liked by both", "2026-01-01T10:00:00Z");
    await insertTweet(bob, "Middle, liked by nobody", "2026-01-01T11:00:00Z");
    const newest = await insertTweet(alice, "Newest, liked by alice", "2026-01-01T12:00:00Z");
    await insertLike(oldest, alice);
    await insertLike(oldest, bob);
    await insertLike(newest, alice);

    // Bob asks both doors, with the same bearer token.
    const rest = await fetch(`${app.baseUrl}/api/v1/tweets`, {
      headers: { Authorization: `Bearer ${bob}` },
    });
    const restFeed = ((await rest.json()) as { tweets: Record<string, unknown>[] }).tweets;
    const { answer } = await postGraphQL<{ feed: FeedTweet[] }>(
      app,
      `{ feed { ${TWEET_FIELDS.join(" ")} } }`,
      { token: bob },
    );
    const graphqlFeed = answer.data?.feed ?? [];

    expect(rest.status).toBe(200);
    expect(answer.errors).toBeUndefined();
    expect(graphqlFeed.map((tweet) => tweet.content)).toEqual([
      "Newest, liked by alice",
      "Middle, liked by nobody",
      "Oldest, liked by both",
    ]);
    expect(graphqlFeed.map((tweet) => tweet.id)).toEqual(restFeed.map((tweet) => tweet.id));
    expect(graphqlFeed).toEqual(restFeed.map(pickTweetFields));
  });
});
