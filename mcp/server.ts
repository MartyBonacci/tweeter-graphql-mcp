/**
 * The MCP server's entry point: `npm run mcp`.
 *
 * It wires the real services into the server from `./tools` and talks to
 * one client over stdio. A client such as Claude Code starts this process,
 * writes requests to its stdin and reads answers from its stdout.
 *
 * Two rules follow from stdio:
 *   - stdout carries the protocol and nothing else. Every log line goes to
 *     stderr (`console.error`), never `console.log`.
 *   - When the client goes away, stdin closes. The server then closes the
 *     database pool and exits; an open pool would keep it alive for ever.
 *
 * Environment:
 *   DATABASE_URL       the database the services use (required)
 *   DATABASE_SSL       "disable" for a local Postgres, as for the web app
 *   TWEETER_MCP_TOKEN  the token signin returns; optional, needed to post
 *
 * SESSION_SECRET is not read: nothing here loads the cookie session.
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { validateToken } from "~/services/auth.server";
import { getProfile } from "~/services/profiles.server";
import { createTweet, getFeed } from "~/services/tweets.server";
import { sql } from "~/utils/db.server";

import { createTweeterServer } from "./tools";

const logError = (error: unknown): void => {
  console.error("[tweeter-mcp]", error);
};

const server = createTweeterServer({
  services: { getFeed, getProfile, createTweet, validateToken },
  token: process.env.TWEETER_MCP_TOKEN || undefined,
  logError,
});

let shuttingDown = false;

/**
 * Close the database pool, then the MCP connection, then exit. Runs once.
 *
 * The pool closes first: `sql.end` lets a query that is already running
 * finish (for up to 5 seconds), but it refuses any query that starts after
 * it. So a tool call in flight when stdin closed can still answer only if
 * its last query was already running. `post_tweet` runs two queries in a
 * row, and its second one can be refused, which ends the call in an error.
 */
const shutdown = async (): Promise<void> => {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    await sql.end({ timeout: 5 });
    await server.close();
  } catch (error) {
    logError(error);
  } finally {
    process.exit(0);
  }
};

process.stdin.once("end", shutdown);
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

await server.connect(new StdioServerTransport());
console.error("[tweeter-mcp] ready on stdio");
