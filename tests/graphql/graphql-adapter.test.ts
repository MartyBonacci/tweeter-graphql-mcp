import { beforeEach, describe, expect, it, vi } from "vitest";

import { AUTH_REQUIRED_MESSAGE, UNEXPECTED_ERROR_MESSAGE } from "~/contracts";
import type { AuthUser } from "~/services/auth.server";
import { getProfile, type ProfileRecord } from "~/services/profiles.server";
import { createTweet, getFeed, type TweetRecord } from "~/services/tweets.server";
import { authenticateRequest } from "~/utils/auth.server";
import { yoga } from "~/graphql/yoga.server";

// Adapter tests: the GraphQL door with the services stubbed. Each test sends
// a real Request to the Yoga handler, in this process with no network, and
// reads the Response a client would get. No database is opened.
//
// authenticateRequest is stubbed too: the real one imports the cookie-session
// module, which needs SESSION_SECRET, and looks the user up in the database.

vi.mock("~/services/tweets.server", () => ({ getFeed: vi.fn(), createTweet: vi.fn() }));
vi.mock("~/services/profiles.server", () => ({ getProfile: vi.fn() }));
vi.mock("~/utils/auth.server", () => ({ authenticateRequest: vi.fn() }));

// ── What the real services return, private fields included ──────

const alice: AuthUser = {
  id: "0193f1a2-0000-7000-8000-00000000a11c",
  username: "alice",
  email: "alice@example.test",
  bio: "Hello",
  avatarUrl: null,
};

const aliceProfile: ProfileRecord = {
  ...alice,
  createdAt: new Date("2026-01-01T09:00:00Z"),
};

const tweetRecord: TweetRecord = {
  id: "0193f1a2-0000-7000-8000-0000000001ee",
  profileId: alice.id,
  content: "Hello, Tweeter",
  createdAt: new Date("2026-01-01T10:00:00Z"),
  username: "alice",
  avatarUrl: null,
  likeCount: 2,
  isLiked: true,
};

// ── Talking to the door ──────────────────────────────────────────

type GraphQLAnswer = {
  data?: Record<string, unknown> | null;
  errors?: { message: string; extensions?: Record<string, unknown> }[];
};

async function ask(query: string, variables?: Record<string, unknown>): Promise<GraphQLAnswer> {
  const response = await yoga.fetch(
    new Request("http://localhost/api/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    }),
  );
  return (await response.json()) as GraphQLAnswer;
}

/** Fail with the whole answer in view if any private field slipped through. */
function expectNoPrivateFields(answer: GraphQLAnswer): void {
  const text = JSON.stringify(answer);
  expect(text).not.toContain(alice.id);
  expect(text).not.toContain(alice.email);
  expect(text).not.toContain("profileId");
}

const POST_TWEET = /* GraphQL */ `
  mutation ($content: String!) {
    postTweet(content: $content) { id content createdAt }
  }
`;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authenticateRequest).mockResolvedValue(null);
});

describe("the GraphQL door, with the services stubbed", () => {
  it("the feed query answers with the contract's tweets, and nothing the contract leaves out", async () => {
    vi.mocked(getFeed).mockResolvedValue([tweetRecord]);

    const answer = await ask(`{ feed { id content createdAt username avatarUrl likeCount isLiked } }`);

    expect(answer).toEqual({
      data: {
        feed: [
          {
            id: tweetRecord.id,
            content: "Hello, Tweeter",
            createdAt: "2026-01-01T10:00:00.000Z",
            username: "alice",
            avatarUrl: null,
            likeCount: 2,
            isLiked: true,
          },
        ],
      },
    });
    expectNoPrivateFields(answer);
    // Signed out: the feed is asked for nobody's likes (decision D1).
    expect(getFeed).toHaveBeenCalledWith("");
  });

  it("the profile query answers with the public profile, and null for an unknown username", async () => {
    vi.mocked(getProfile).mockImplementation(async (username) =>
      username === "alice" ? aliceProfile : null,
    );
    const query = `query ($username: String!) { profile(username: $username) { username bio avatarUrl createdAt } }`;

    const found = await ask(query, { username: "alice" });
    const missing = await ask(query, { username: "nobody" });

    expect(found).toEqual({
      data: {
        profile: {
          username: "alice",
          bio: "Hello",
          avatarUrl: null,
          createdAt: "2026-01-01T09:00:00.000Z",
        },
      },
    });
    expectNoPrivateFields(found);
    expect(missing).toEqual({ data: { profile: null } });
  });

  it("the viewer query answers with the signed-in user, and null when nobody is signed in", async () => {
    const query = `{ viewer { username bio avatarUrl } }`;

    const signedOut = await ask(query);
    vi.mocked(authenticateRequest).mockResolvedValue(alice);
    const signedIn = await ask(query);

    expect(signedOut).toEqual({ data: { viewer: null } });
    expect(signedIn).toEqual({ data: { viewer: { username: "alice", bio: "Hello", avatarUrl: null } } });
    expectNoPrivateFields(signedIn);
  });

  it("postTweet answers a signed-in user with the new tweet", async () => {
    vi.mocked(authenticateRequest).mockResolvedValue(alice);
    vi.mocked(createTweet).mockResolvedValue({
      id: tweetRecord.id,
      profileId: alice.id,
      content: "Hello, Tweeter",
      createdAt: new Date("2026-01-01T10:00:00Z"),
    });

    const answer = await ask(POST_TWEET, { content: "Hello, Tweeter" });

    expect(answer).toEqual({
      data: {
        postTweet: {
          id: tweetRecord.id,
          content: "Hello, Tweeter",
          createdAt: "2026-01-01T10:00:00.000Z",
        },
      },
    });
    expectNoPrivateFields(answer);
    expect(createTweet).toHaveBeenCalledWith(alice.id, "Hello, Tweeter");
  });

  it("postTweet refuses a signed-out user and a 141-character tweet with the shared messages, and never calls the service", async () => {
    const signedOut = await ask(POST_TWEET, { content: "Hello" });
    vi.mocked(authenticateRequest).mockResolvedValue(alice);
    const tooLong = await ask(POST_TWEET, { content: "a".repeat(141) });

    expect(signedOut.errors).toEqual([
      expect.objectContaining({
        message: AUTH_REQUIRED_MESSAGE,
        extensions: { code: "UNAUTHENTICATED" },
      }),
    ]);
    expect(tooLong.errors).toEqual([
      expect.objectContaining({
        message: "Tweet must be 140 characters or less",
        extensions: { code: "BAD_USER_INPUT" },
      }),
    ]);
    expect(createTweet).not.toHaveBeenCalled();
  });

  it("an unexpected error is answered with the generic message and nothing else", async () => {
    // What a raw Postgres error looks like: it names the constraint and the row.
    const databaseError = new Error(
      'duplicate key value violates unique constraint "tweets_pkey" DETAIL: Key (id)=(secret-row) already exists.',
    );
    vi.mocked(authenticateRequest).mockResolvedValue(alice);
    vi.mocked(createTweet).mockRejectedValue(databaseError);

    const answer = await ask(POST_TWEET, { content: "Hello" });

    expect(answer.data).toBeNull();
    expect(answer.errors).toHaveLength(1);
    expect(answer.errors?.[0]?.message).toBe(UNEXPECTED_ERROR_MESSAGE);
    const text = JSON.stringify(answer);
    for (const leak of ["tweets_pkey", "secret-row", "duplicate key", "stack", "originalError"]) {
      expect(text).not.toContain(leak);
    }
  });
});
