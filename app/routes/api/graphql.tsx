import type { Route } from "./+types/graphql";
import { yoga } from "~/graphql/yoga.server";

/**
 * /api/graphql — the GraphQL endpoint.
 *
 * A resource route: it renders nothing. GET (queries, and the explorer in
 * development) reaches the loader, POST (queries and mutations) the action.
 * Both hand the Request to Yoga and return its Response unchanged.
 */
export function loader({ request }: Route.LoaderArgs) {
  return yoga.fetch(request);
}

export function action({ request }: Route.ActionArgs) {
  return yoga.fetch(request);
}
