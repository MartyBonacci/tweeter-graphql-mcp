/**
 * Sentences both front doors use word for word, so a client sees the same
 * message from GraphQL's `postTweet` and from MCP's `post_tweet`.
 */

/** Posting a tweet without a valid user: no session, or a missing or unknown token. */
export const AUTH_REQUIRED_MESSAGE = "You must be signed in to post a tweet.";

/**
 * Any error nobody planned for. The real error is logged, never sent:
 * a raw Postgres error can include the failing row and the constraint name.
 */
export const UNEXPECTED_ERROR_MESSAGE = "Something went wrong. Please try again.";
