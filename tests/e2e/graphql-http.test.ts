import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AUTH_REQUIRED_MESSAGE } from "~/contracts";
import { sql } from "~/utils/db.server";

import { emptyTables, insertProfile, insertTweet } from "../setup/seed";
import { postGraphQL, START_TIMEOUT_MS, startBuiltApp, type RunningApp } from "./app-server";

// End-to-end: the built app, served on a free port against the test
// database, asked over real HTTP. Nothing is stubbed. These catch wiring the
// other tests cannot see: a route never registered, a server that fails to
// start, auth that never reaches the resolvers.

let app: RunningApp;

beforeAll(async () => {
  app = await startBuiltApp();
}, START_TIMEOUT_MS);

afterAll(async () => {
  await app?.stop();
});

beforeEach(emptyTables);

async function countTweets(): Promise<number> {
  const [row] = await sql<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM tweets`;
  return row?.count ?? 0;
}

describe("the GraphQL endpoint over HTTP", () => {
  it("a real HTTP query returns the feed", async () => {
    const alice = await insertProfile("alice");
    await insertTweet(alice, "First", "2026-01-01T10:00:00Z");
    await insertTweet(alice, "Second", "2026-01-01T11:00:00Z");

    const { status, answer } = await postGraphQL<{ feed: unknown[] }>(
      app,
      `{ feed { content username isLiked } }`,
    );

    expect(status).toBe(200);
    expect(answer).toEqual({
      data: {
        feed: [
          { content: "Second", username: "alice", isLiked: false },
          { content: "First", username: "alice", isLiked: false },
        ],
      },
    });
  });

  it("an unauthenticated mutation is refused over HTTP and creates no tweet", async () => {
    await insertProfile("alice");

    const { answer } = await postGraphQL(
      app,
      `mutation { postTweet(content: "Let me in") { id } }`,
    );

    expect(answer.data).toBeNull();
    expect(answer.errors).toEqual([
      expect.objectContaining({
        message: AUTH_REQUIRED_MESSAGE,
        extensions: { code: "UNAUTHENTICATED" },
      }),
    ]);
    expect(await countTweets()).toBe(0);
  });
});
