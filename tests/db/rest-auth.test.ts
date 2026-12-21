import { v7 as uuidv7 } from "uuid";
import { beforeEach, describe, expect, it } from "vitest";

import { loader } from "~/routes/api/v1/tweets";

import { emptyTables, insertProfile } from "../setup/seed";

// Decision D14: REST auth, proved against the real route. The test calls the
// route module's own loader with a real Request, and the token is looked up
// in the test database. Nothing is stubbed and no server is started.

/**
 * The loader's argument is the route's generated `Route.LoaderArgs`. The
 * loader reads only `request`; the other fields are what React Router would
 * pass for this route: no URL params, an empty load context (this app sets
 * none) and the route's path pattern.
 */
function loaderArgs(request: Request): Parameters<typeof loader>[0] {
  return { request, params: {}, context: {}, unstable_pattern: "/api/v1/tweets" };
}

function feedRequest(authorization?: string): Request {
  const headers: Record<string, string> = authorization ? { Authorization: authorization } : {};
  return new Request("http://localhost/api/v1/tweets", { headers });
}

/**
 * The HTTP status the loader answers with. `requireAuth` refuses by throwing
 * a Response, as React Router expects, so a thrown Response is an answer too.
 */
async function statusOf(request: Request): Promise<number> {
  try {
    const response = await loader(loaderArgs(request));
    return response.status;
  } catch (thrown) {
    if (thrown instanceof Response) {
      return thrown.status;
    }
    throw thrown;
  }
}

describe("REST bearer auth on GET /api/v1/tweets", () => {
  beforeEach(emptyTables);

  it("answers 200 with a valid token, and 401 with a wrong token or none", async () => {
    const alice = await insertProfile("alice");

    expect(await statusOf(feedRequest(`Bearer ${alice}`))).toBe(200);
    expect(await statusOf(feedRequest(`Bearer ${uuidv7()}`))).toBe(401);
    expect(await statusOf(feedRequest())).toBe(401);
  });
});
