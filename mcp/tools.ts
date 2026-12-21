/**
 * The Tweeter MCP server: three tools over the same services REST uses.
 *
 * This module builds a server and starts nothing. `mcp/server.ts` gives it
 * the real services and connects it to stdio; the adapter tests give it stubs
 * and connect it to an in-memory transport. The services arrive as a
 * parameter, and this file imports only their types, so building a server
 * never opens a database connection.
 *
 * Each tool is a thin adapter:
 *   1. The SDK checks the input against the shared contract's schema, before
 *      the handler runs. A bad input never reaches a service.
 *   2. The handler calls one service.
 *   3. The handler parses the service's result with the contract's output
 *      schema. Parsing drops what the contract leaves out (email, profile
 *      ids), so the answer is built from the parsed value only.
 *
 * Nothing here reads the cookie session: the server identifies its user by
 * the token it was started with (decision D4), checked by `validateToken`.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import {
  AUTH_REQUIRED_MESSAGE,
  FeedOutput,
  PostTweetInput,
  PostTweetOutput,
  ProfileInput,
  ProfileOutput,
  UNEXPECTED_ERROR_MESSAGE,
} from "~/contracts";
import type { AuthUser, validateToken } from "~/services/auth.server";
import type { getProfile } from "~/services/profiles.server";
import type { createTweet, getFeed } from "~/services/tweets.server";

import {
  GET_FEED_DESCRIPTION,
  GET_PROFILE_DESCRIPTION,
  POST_TWEET_DESCRIPTION,
} from "./descriptions";

// ── Types ────────────────────────────────────────────────────

/** The service functions the tools call. The real ones, or stubs in a test. */
export type TweeterServices = {
  getFeed: typeof getFeed;
  getProfile: typeof getProfile;
  createTweet: typeof createTweet;
  validateToken: typeof validateToken;
};

export type TweeterServerOptions = {
  services: TweeterServices;
  /** The value of TWEETER_MCP_TOKEN, or undefined when it is not set. */
  token: string | undefined;
  /** Where unexpected errors are written. Never stdout: stdout is the protocol. */
  logError: (error: unknown) => void;
};

// ── Results ──────────────────────────────────────────────────

/** A normal answer: one text block holding the value as readable JSON. */
const jsonResult = (value: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
});

/** A normal answer that is a sentence, not data. */
const textResult = (text: string): CallToolResult => ({
  content: [{ type: "text", text }],
});

/** A refusal or failure: the client sees it as an error result. */
const errorResult = (message: string): CallToolResult => ({
  content: [{ type: "text", text: message }],
  isError: true,
});

/** The answer `get_profile` gives for a well-formed username nobody has. */
export const profileNotFoundMessage = (username: string): string =>
  `No user has the username "${username}".`;

// ── Helpers ──────────────────────────────────────────────────

/**
 * Run a tool's work, and turn any error nobody planned for into the shared
 * generic message. The real error goes to the log only: a raw Postgres error
 * can contain the failing row and the constraint name.
 */
const answerSafely =
  (logError: TweeterServerOptions["logError"]) =>
  async (work: () => Promise<CallToolResult>): Promise<CallToolResult> => {
    try {
      return await work();
    } catch (error) {
      logError(error);
      return errorResult(UNEXPECTED_ERROR_MESSAGE);
    }
  };

/** The configured account, or null when no token is set or nobody has it. */
const resolveUser = async (
  token: string | undefined,
  services: TweeterServices,
): Promise<AuthUser | null> => (token ? services.validateToken(token) : null);

// ── Server ───────────────────────────────────────────────────

/** Build an MCP server with the three Tweeter tools. It is not connected yet. */
export function createTweeterServer({
  services,
  token,
  logError,
}: TweeterServerOptions): McpServer {
  const server = new McpServer({ name: "tweeter", version: "1.0.0" });
  const safely = answerSafely(logError);

  server.registerTool("get_feed", { description: GET_FEED_DESCRIPTION }, () =>
    safely(async () => {
      const user = await resolveUser(token, services);
      // No user has an empty id, so with no valid token isLiked is false
      // everywhere, as getTweetsByUser does for a signed-out viewer.
      const feed = FeedOutput.parse(await services.getFeed(user?.id ?? ""));
      return jsonResult(feed);
    }),
  );

  server.registerTool(
    "get_profile",
    { description: GET_PROFILE_DESCRIPTION, inputSchema: ProfileInput.shape },
    ({ username }) =>
      safely(async () => {
        const profile = ProfileOutput.parse(await services.getProfile(username));
        return profile ? jsonResult(profile) : textResult(profileNotFoundMessage(username));
      }),
  );

  server.registerTool(
    "post_tweet",
    { description: POST_TWEET_DESCRIPTION, inputSchema: PostTweetInput.shape },
    ({ content }) =>
      safely(async () => {
        const user = await resolveUser(token, services);
        if (!user) {
          return errorResult(AUTH_REQUIRED_MESSAGE);
        }
        const tweet = PostTweetOutput.parse(await services.createTweet(user.id, content));
        return jsonResult(tweet);
      }),
  );

  return server;
}
