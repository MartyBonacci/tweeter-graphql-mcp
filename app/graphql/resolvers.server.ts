/**
 * GraphQL resolvers: a thin door onto the same services REST uses.
 *
 * Each resolver does three things and nothing more:
 *   1. parse its arguments with the contract's input schema,
 *   2. call one service function,
 *   3. parse the result with the contract's output schema.
 *
 * Step 3 is what keeps private fields private. The services return more than
 * the contracts allow (`profileId`, a profile's `id`, `email`), and a Zod
 * object drops every key it does not list.
 *
 * There is no SQL here and no business rule: the 140 rule lives in
 * `PostTweetInput`, which is the app's own `tweetSchema`.
 */
import type { z } from "zod";

import {
  AUTH_REQUIRED_MESSAGE,
  FeedOutput,
  PostTweetInput,
  PostTweetOutput,
  ProfileInput,
  ProfileOutput,
  ViewerOutput,
} from "~/contracts";
import { getProfile } from "~/services/profiles.server";
import { createTweet, getFeed } from "~/services/tweets.server";

import { badUserInput, unauthenticated } from "./errors";
import type { GraphQLContext } from "./context.server";

/** No user has an empty id, so this asks the feed for nobody's likes. */
const NOBODY = "";

/**
 * Parse resolver arguments with a contract's input schema. A failure becomes
 * a BAD_USER_INPUT error carrying the schema's own message, word for word.
 */
function parseArguments<Schema extends z.ZodTypeAny>(
  schema: Schema,
  args: unknown,
): z.output<Schema> {
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    throw badUserInput(parsed.error.issues[0]?.message ?? "Invalid input");
  }
  return parsed.data;
}

// Resolver signature: (parent, args, context). Root fields have no parent.
type NoParent = unknown;
type NoArgs = Record<string, never>;

export const resolvers = {
  Query: {
    feed: async (_parent: NoParent, _args: NoArgs, { viewer }: GraphQLContext) =>
      FeedOutput.parse(await getFeed(viewer?.id ?? NOBODY)),

    profile: async (_parent: NoParent, args: unknown) => {
      const { username } = parseArguments(ProfileInput, args);
      return ProfileOutput.parse(await getProfile(username));
    },

    viewer: (_parent: NoParent, _args: NoArgs, { viewer }: GraphQLContext) =>
      ViewerOutput.parse(viewer),
  },

  Mutation: {
    postTweet: async (_parent: NoParent, args: unknown, { viewer }: GraphQLContext) => {
      if (!viewer) {
        throw unauthenticated(AUTH_REQUIRED_MESSAGE);
      }
      const { content } = parseArguments(PostTweetInput, args);
      return PostTweetOutput.parse(await createTweet(viewer.id, content));
    },
  },
};
