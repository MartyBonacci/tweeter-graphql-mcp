/**
 * The three tool descriptions, written by Marty (decision D15).
 *
 * A model reads these to decide when to call each tool, so every sentence is
 * a promise the code must keep. They are kept word for word: do not change a
 * description to match the code, or the code to match a description, without
 * asking Marty. `tests/mcp/tool-limits.test.ts` fails if a description and
 * its input schema disagree on a limit (decision D18).
 */

export const GET_FEED_DESCRIPTION =
  "Returns up to 50 of the most recent tweets, newest first. Use it when the user asks what has been posted lately. Takes no input. Each tweet has id, content, createdAt, username, avatarUrl, likeCount, and isLiked. isLiked says whether the configured account has liked the tweet, and is false when no token is set. No token needed.";

export const GET_PROFILE_DESCRIPTION =
  "Returns one user's public profile by username: username, bio, avatarUrl, and createdAt. Use it when the user asks about a specific person. If no user has that username, it returns a not-found message instead of a profile. A username is 3 to 20 letters, digits, or underscores. No token needed.";

export const POST_TWEET_DESCRIPTION =
  'Publishes a new public tweet as the configured account. Use it only when the user explicitly asks to post, and post the text they approved. Content must be 1 to 140 characters. Longer text is rejected, not shortened. Returns the new tweet\'s id, content, and createdAt. Requires the server to be started with TWEETER_MCP_TOKEN. Without it, the call fails with "You must be signed in to post a tweet." Tweets cannot be edited or deleted through this server.';
