import { z } from "zod";

import { tweetSchema } from "~/utils/validation";

import { IsoDateTime } from "./date";

// Output schemas describe shape, not business rules. `content` is a plain
// string here: the 140 rule belongs to the input only. Postgres counts
// characters and JavaScript counts UTF-16 units, so a length check on output
// could reject a row the database accepted and break the whole feed.

/**
 * One tweet in the feed, with its author and like metadata.
 *
 * Decision D10: the author is named by `username`, never by profile id. The
 * service still returns `profileId`, and parsing drops it: a bearer token is
 * a profile id, so a profile id in a public answer is a credential.
 */
const FeedTweet = z.object({
  id: z.string(),
  content: z.string(),
  createdAt: IsoDateTime,
  username: z.string(),
  avatarUrl: z.string().nullable(),
  likeCount: z.number().int().nonnegative(),
  // Decision D2: always a boolean, never null.
  isLiked: z.boolean(),
});

/** The feed: tweets, newest first. */
export const FeedOutput = z.array(FeedTweet);

/**
 * The input for posting a tweet. It is the app's own `tweetSchema`, so the
 * 140 rule and its message live in exactly one place.
 */
export const PostTweetInput = tweetSchema;

/**
 * The tweet just posted, without author or like data.
 *
 * Decision D10: no profile id. The service still returns `profileId`, and
 * parsing drops it, so no output of the contracts carries a profile id.
 */
export const PostTweetOutput = z.object({
  id: z.string(),
  content: z.string(),
  createdAt: IsoDateTime,
});

export type FeedOutput = z.infer<typeof FeedOutput>;
export type PostTweetInput = z.infer<typeof PostTweetInput>;
export type PostTweetOutput = z.infer<typeof PostTweetOutput>;
