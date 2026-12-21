import type { Route } from "./+types/feed";
import { redirect } from "react-router";
import { z } from "zod";
import { FeedOutput, PostTweetOutput, ViewerOutput } from "~/contracts";
import { graphqlFetch } from "~/utils/graphql.server";
import { TweetCard } from "~/components/TweetCard";
import { TweetForm } from "~/components/TweetForm";

/**
 * This page talks to the internal GraphQL API (/api/graphql). It asks for
 * exactly the fields it renders, and both answers are parsed with the
 * shared contracts, so the types come from `app/contracts/`.
 */
const FEED_PAGE_QUERY = /* GraphQL */ `
  query FeedPage {
    viewer { username bio avatarUrl }
    feed { id content createdAt username avatarUrl likeCount isLiked }
  }
`;
const FeedPageData = z.object({ viewer: ViewerOutput, feed: FeedOutput });

const POST_TWEET_MUTATION = /* GraphQL */ `
  mutation PostTweet($content: String!) {
    postTweet(content: $content) { id content createdAt }
  }
`;
const PostTweetData = z.object({ postTweet: PostTweetOutput });

/**
 * GET /feed — Load the signed-in user and the timeline in one request.
 * Nobody signed in, or any failure, sends the visitor to /signin.
 */
export async function loader({ request }: Route.LoaderArgs) {
  try {
    const { viewer, feed } = await graphqlFetch(request, FEED_PAGE_QUERY, FeedPageData);
    if (viewer) return { viewer, tweets: feed };
  } catch {
    // Fall through to the redirect below.
  }
  throw redirect("/signin");
}

/**
 * POST /feed — Post a tweet through the postTweet mutation.
 * A refusal (400 or 401) is thrown as a Response for the error boundary.
 */
export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  const content = String(formData.get("content") ?? "");

  await graphqlFetch(request, POST_TWEET_MUTATION, PostTweetData, { content });
  return redirect("/feed");
}

export default function Feed({ loaderData }: Route.ComponentProps) {
  const { tweets, viewer } = loaderData;

  return (
    <main className="mx-auto max-w-2xl">
      {/* Compose */}
      <TweetForm />

      {/* Feed */}
      {tweets.length === 0 ? (
        <div className="p-8 text-center text-tweeter-gray">
          <p className="text-lg">No tweets yet!</p>
          <p className="mt-1 text-sm">Be the first to tweet something.</p>
        </div>
      ) : (
        <div>
          {tweets.map((tweet) => (
            <TweetCard
              key={tweet.id}
              tweet={tweet}
              currentUsername={viewer.username}
            />
          ))}
        </div>
      )}
    </main>
  );
}
