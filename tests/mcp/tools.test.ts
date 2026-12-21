import { describe, expect, it, vi } from "vitest";

import { AUTH_REQUIRED_MESSAGE, UNEXPECTED_ERROR_MESSAGE } from "~/contracts";
import type { AuthUser } from "~/services/auth.server";
import type { ProfileRecord } from "~/services/profiles.server";
import type { TweetRecord } from "~/services/tweets.server";

import { connectClient, stubServices, textOf } from "./connect";

// Adapter tests for the MCP server. Each stub returns what the real service
// returns, including `id`, `profileId` and `email`, so the tests can show
// that parsing with the contract keeps them out of every answer.

const ALICE: AuthUser = {
  id: "0193f1b2-0000-7000-8000-00000000a11c",
  username: "alice",
  email: "alice@example.test",
  bio: "Writes short things.",
  avatarUrl: null,
};

const ALICE_PROFILE: ProfileRecord = {
  id: ALICE.id,
  username: "alice",
  email: "alice@example.test",
  bio: "Writes short things.",
  avatarUrl: null,
  createdAt: new Date("2026-01-01T09:00:00Z"),
};

const FEED: TweetRecord[] = [
  {
    id: "0193f1b2-0000-7000-8000-0000000000t2",
    profileId: ALICE.id,
    content: "Second tweet",
    createdAt: new Date("2026-01-01T11:00:00Z"),
    username: "alice",
    avatarUrl: null,
    likeCount: 1,
    isLiked: true,
  },
  {
    id: "0193f1b2-0000-7000-8000-0000000000t1",
    profileId: ALICE.id,
    content: "First tweet",
    createdAt: new Date("2026-01-01T10:00:00Z"),
    username: "alice",
    avatarUrl: null,
    likeCount: 0,
    isLiked: false,
  },
];

/** Every key that must never leave through MCP. */
const PRIVATE_KEYS = ["profileId", "email"];

describe("the MCP tools", () => {
  it("get_feed answers with the contract's tweets and nothing the contract leaves out, as the configured account sees them", async () => {
    const getFeed = vi.fn(async () => FEED);
    const validateToken = vi.fn(async (token: string) => (token === ALICE.id ? ALICE : null));

    const signedIn = await connectClient({
      services: stubServices({ getFeed, validateToken }),
      token: ALICE.id,
    });
    const result = await signedIn.callTool({ name: "get_feed", arguments: {} });

    expect(result.isError).toBeFalsy();
    expect(getFeed).toHaveBeenLastCalledWith(ALICE.id);
    expect(JSON.parse(textOf(result))).toEqual([
      {
        id: FEED[0]!.id,
        content: "Second tweet",
        createdAt: "2026-01-01T11:00:00.000Z",
        username: "alice",
        avatarUrl: null,
        likeCount: 1,
        isLiked: true,
      },
      {
        id: FEED[1]!.id,
        content: "First tweet",
        createdAt: "2026-01-01T10:00:00.000Z",
        username: "alice",
        avatarUrl: null,
        likeCount: 0,
        isLiked: false,
      },
    ]);
    for (const key of PRIVATE_KEYS) {
      expect(textOf(result)).not.toContain(key);
    }

    // With no token, the service is asked for the view of nobody.
    const signedOut = await connectClient({ services: stubServices({ getFeed, validateToken }) });
    await signedOut.callTool({ name: "get_feed", arguments: {} });
    expect(getFeed).toHaveBeenLastCalledWith("");

    // With a token nobody has, the same.
    const unknown = await connectClient({
      services: stubServices({ getFeed, validateToken }),
      token: "not-anybodys-token",
    });
    await unknown.callTool({ name: "get_feed", arguments: {} });
    expect(getFeed).toHaveBeenLastCalledWith("");
  });

  it("get_profile answers with the public profile, a not-found message for an unknown username, and the rule for a malformed one", async () => {
    const getProfile = vi.fn(async (username: string) =>
      username === "alice" ? ALICE_PROFILE : null,
    );
    const client = await connectClient({ services: stubServices({ getProfile }) });

    const found = await client.callTool({ name: "get_profile", arguments: { username: "alice" } });
    expect(found.isError).toBeFalsy();
    expect(JSON.parse(textOf(found))).toEqual({
      username: "alice",
      bio: "Writes short things.",
      avatarUrl: null,
      createdAt: "2026-01-01T09:00:00.000Z",
    });
    expect(textOf(found)).not.toContain(ALICE.id);
    expect(textOf(found)).not.toContain("email");

    const missing = await client.callTool({
      name: "get_profile",
      arguments: { username: "nobody_here" },
    });
    expect(missing.isError).toBeFalsy();
    expect(textOf(missing)).toBe('No user has the username "nobody_here".');

    const malformed = await client.callTool({ name: "get_profile", arguments: { username: "al" } });
    expect(malformed.isError).toBe(true);
    expect(textOf(malformed)).toContain("Username must be at least 3 characters");
    expect(getProfile).toHaveBeenCalledTimes(2);
  });

  it("post_tweet posts as the configured account and answers with the new tweet", async () => {
    const createTweet = vi.fn(async (profileId: string, content: string) => ({
      id: "0193f1b2-0000-7000-8000-0000000000t3",
      profileId,
      content,
      createdAt: new Date("2026-01-02T08:00:00Z"),
    }));
    const validateToken = vi.fn(async () => ALICE);
    const client = await connectClient({
      services: stubServices({ createTweet, validateToken }),
      token: ALICE.id,
    });

    const result = await client.callTool({
      name: "post_tweet",
      arguments: { content: "Hello from MCP" },
    });

    expect(result.isError).toBeFalsy();
    expect(validateToken).toHaveBeenCalledWith(ALICE.id);
    expect(createTweet).toHaveBeenCalledWith(ALICE.id, "Hello from MCP");
    expect(JSON.parse(textOf(result))).toEqual({
      id: "0193f1b2-0000-7000-8000-0000000000t3",
      content: "Hello from MCP",
      createdAt: "2026-01-02T08:00:00.000Z",
    });
    expect(textOf(result)).not.toContain("profileId");
    expect(textOf(result)).not.toContain(ALICE.id);
  });

  it("post_tweet refuses a missing or unknown token and a 141-character tweet with the shared messages, and never calls the service", async () => {
    const createTweet = vi.fn();
    const validateToken = vi.fn(async (token: string) => (token === ALICE.id ? ALICE : null));
    const services = stubServices({ createTweet, validateToken });

    const withoutToken = await connectClient({ services });
    const withUnknownToken = await connectClient({ services, token: "not-anybodys-token" });
    const withToken = await connectClient({ services, token: ALICE.id });

    for (const client of [withoutToken, withUnknownToken]) {
      const refused = await client.callTool({
        name: "post_tweet",
        arguments: { content: "Let me in" },
      });
      expect(refused.isError).toBe(true);
      expect(textOf(refused)).toBe(AUTH_REQUIRED_MESSAGE);
    }

    const tooLong = await withToken.callTool({
      name: "post_tweet",
      arguments: { content: "x".repeat(141) },
    });
    expect(tooLong.isError).toBe(true);
    expect(textOf(tooLong)).toContain("Tweet must be 140 characters or less");

    expect(createTweet).not.toHaveBeenCalled();
  });

  it("an unexpected error is answered with the generic message and nothing else", async () => {
    const leak = new Error(
      'duplicate key value violates unique constraint "tweets_pkey" Failing row contains (secret-row).',
    );
    const fail = async (): Promise<never> => {
      throw leak;
    };
    const logError = vi.fn();
    const client = await connectClient({
      services: stubServices({
        getFeed: vi.fn(fail),
        getProfile: vi.fn(fail),
        createTweet: vi.fn(fail),
        validateToken: vi.fn(async () => ALICE),
      }),
      token: ALICE.id,
      logError,
    });

    const calls = [
      { name: "get_feed", arguments: {} },
      { name: "get_profile", arguments: { username: "alice" } },
      { name: "post_tweet", arguments: { content: "Hello" } },
    ];
    for (const call of calls) {
      const result = await client.callTool(call);
      expect(result).toEqual({
        content: [{ type: "text", text: UNEXPECTED_ERROR_MESSAGE }],
        isError: true,
      });
    }
    expect(logError).toHaveBeenCalledTimes(3);
    expect(logError).toHaveBeenCalledWith(leak);
  });
});
