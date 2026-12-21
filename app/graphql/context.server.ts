/**
 * The per-request GraphQL context: who is asking.
 *
 * The user is looked up once per request, here, and every resolver reads it
 * from the context. Same rule as REST: a bearer token first, then the cookie
 * session (`authenticateRequest`).
 */
import { authenticateRequest, type AuthUser } from "~/utils/auth.server";

export type GraphQLContext = {
  /** The signed-in user, or null when the request carries no valid credentials. */
  viewer: AuthUser | null;
};

export async function createContext({ request }: { request: Request }): Promise<GraphQLContext> {
  return { viewer: await authenticateRequest(request) };
}
