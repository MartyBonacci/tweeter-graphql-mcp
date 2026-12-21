/**
 * The GraphQL schema, written as SDL (Schema Definition Language).
 *
 * Every type mirrors one shared contract in `app/contracts/`, field for
 * field. `tests/graphql/schema-matches-contracts.test.ts` fails if a type
 * gains or loses a field its contract does not have.
 *
 * This file holds text only: no resolvers, no services. Tests can build the
 * schema from it without touching a database.
 */
export const typeDefs = /* GraphQL */ `
  """
  One tweet in the feed. Mirrors FeedOutput.
  The author is named by username, never by profile id (decision D10).
  """
  type Tweet {
    id: ID!
    content: String!
    "ISO 8601, for example 2026-01-01T10:00:00.000Z"
    createdAt: String!
    username: String!
    avatarUrl: String
    likeCount: Int!
    "Whether the signed-in user likes this tweet. False when nobody is signed in."
    isLiked: Boolean!
  }

  """
  A public profile. Mirrors ProfileOutput: no email (D3), no id (D10).
  """
  type Profile {
    username: String!
    bio: String
    avatarUrl: String
    "ISO 8601"
    createdAt: String!
  }

  """
  The signed-in user. Mirrors ViewerOutput: no email (D3), no id (D10).
  """
  type Viewer {
    username: String!
    bio: String
    avatarUrl: String
  }

  """
  The tweet just posted. Mirrors PostTweetOutput.
  """
  type NewTweet {
    id: ID!
    content: String!
    "ISO 8601"
    createdAt: String!
  }

  type Query {
    "All tweets, newest first. Needs no sign-in."
    feed: [Tweet!]!

    "A public profile, or null when no user has that username."
    profile(username: String!): Profile

    "The signed-in user, or null when nobody is signed in."
    viewer: Viewer
  }

  type Mutation {
    "Post a tweet of 1 to 140 characters as the signed-in user."
    postTweet(content: String!): NewTweet!
  }
`;
