/**
 * GraphQL fetch helper for page routes.
 *
 * The GraphQL twin of `api.server.ts`: a page route sends one operation to
 * the internal GraphQL endpoint over `fetch()`, with the session cookie
 * forwarded, exactly as it would call REST. The page never imports a
 * service or the database.
 *
 * Usage in a page route loader:
 *
 *   const { viewer, feed } = await graphqlFetch(request, FEED_PAGE_QUERY, FeedPageData);
 *
 * The data is parsed with a schema built from `app/contracts/`, so the page
 * gets its types from the contracts rather than from a hand-written type.
 */
import type { z } from "zod";

const GRAPHQL_PATH = "/api/graphql";

/** What every GraphQL server answers: data, errors, or both. */
type GraphQLAnswer = {
  data?: unknown;
  errors?: { message: string; extensions?: { code?: unknown } }[];
};

/**
 * The HTTP status a page throws for each error code the API sends
 * (see `app/graphql/errors.ts`). Anything else is a server error.
 */
const STATUS_BY_CODE: Record<string, { status: number; statusText: string }> = {
  BAD_USER_INPUT: { status: 400, statusText: "Bad Request" },
  UNAUTHENTICATED: { status: 401, statusText: "Unauthorized" },
};
const SERVER_ERROR = { status: 500, statusText: "Internal Server Error" };

/**
 * Send a GraphQL operation to the internal endpoint, forwarding the
 * request's cookies, and return its data parsed with `schema`.
 *
 * On an error it throws a `Response`, as `apiFetch` does, so the route's
 * error boundary shows it: 400 for BAD_USER_INPUT, 401 for UNAUTHENTICATED,
 * 500 otherwise. The body carries the API's own message.
 *
 * @param request   - The incoming page route request (used for cookies and base URL)
 * @param query     - The GraphQL query or mutation
 * @param schema    - The Zod schema the answer's `data` must match
 * @param variables - Optional variables for the operation
 */
export async function graphqlFetch<Schema extends z.ZodTypeAny>(
  request: Request,
  query: string,
  schema: Schema,
  variables?: Record<string, unknown>,
): Promise<z.output<Schema>> {
  const response = await fetch(new URL(GRAPHQL_PATH, request.url), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: request.headers.get("Cookie") ?? "",
    },
    body: JSON.stringify({ query, variables }),
  });

  const answer = (await response.json()) as GraphQLAnswer;
  const firstError = answer.errors?.[0];

  if (firstError || !response.ok) {
    const code = firstError?.extensions?.code;
    const { status, statusText } =
      (typeof code === "string" && STATUS_BY_CODE[code]) || SERVER_ERROR;
    throw Response.json({ error: firstError?.message ?? statusText }, { status, statusText });
  }

  return schema.parse(answer.data);
}
