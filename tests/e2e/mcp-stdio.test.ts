import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { beforeEach, expect, it } from "vitest";

import { FeedOutput } from "~/contracts";

import { emptyTables, insertProfile, insertTweet } from "../setup/seed";

// End-to-end, nothing stubbed: start `mcp/server.ts` as a child process, the
// way `npm run mcp` does, and talk to it with the SDK's real stdio client.
// The child reads the test database: the rows seeded here must come back.

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const TSX = fileURLToPath(new URL("../../node_modules/.bin/tsx", import.meta.url));

/** The number get_feed's description promises after "up to". */
const FEED_LIMIT = 50;

/** True while a process with this pid exists. */
function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

beforeEach(emptyTables);

it("a real MCP client over stdio lists the three tools and reads the feed, and the server exits when the client disconnects", async () => {
  const author = await insertProfile("e2e_author");
  // One more tweet than the feed returns, a minute apart, oldest first.
  for (let n = 1; n <= FEED_LIMIT + 1; n++) {
    const createdAt = new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString();
    await insertTweet(author, `Seeded tweet ${n}`, createdAt);
  }

  // The SDK passes the child only a small safe set of variables (PATH, HOME
  // and the like), so the test database settings are passed explicitly.
  // They win over anything the server would read from .env.
  const transport = new StdioClientTransport({
    command: TSX,
    args: ["--env-file-if-exists=.env", "mcp/server.ts"],
    cwd: REPO_ROOT,
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? "",
      DATABASE_SSL: process.env.DATABASE_SSL ?? "",
      NODE_ENV: process.env.NODE_ENV ?? "",
    },
    stderr: "pipe",
  });
  const client = new Client({ name: "e2e-test", version: "1.0.0" });
  await client.connect(transport);
  const pid = transport.pid;
  expect(pid).toBeTypeOf("number");

  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual(["get_feed", "get_profile", "post_tweet"]);

  const result = await client.callTool({ name: "get_feed", arguments: {} });
  expect(result.isError).toBeFalsy();
  const [block] = result.content as { type: string; text: string }[];
  const feed = FeedOutput.parse(JSON.parse(block?.text ?? ""));

  expect(feed).toHaveLength(FEED_LIMIT);
  expect(feed[0]?.content).toBe(`Seeded tweet ${FEED_LIMIT + 1}`);
  expect(feed.at(-1)?.content).toBe("Seeded tweet 2");
  expect(feed.every((tweet) => tweet.username === "e2e_author" && !tweet.isLiked)).toBe(true);

  // Closing the client closes the child's stdin. The SDK waits 2 seconds
  // before it sends SIGTERM, so finishing sooner shows the server exited
  // by itself.
  const closeStartedAt = Date.now();
  await client.close();
  expect(Date.now() - closeStartedAt).toBeLessThan(2000);
  expect(isRunning(pid!)).toBe(false);
}, 20_000);
