/**
 * The GraphQL server: GraphQL Yoga, running inside the standard
 * Request → Response handler that the route `app/routes/api/graphql.tsx`
 * hands it. No separate HTTP server.
 */
import { createSchema, createYoga, maskError } from "graphql-yoga";

import { UNEXPECTED_ERROR_MESSAGE } from "~/contracts";

import { createContext, type GraphQLContext } from "./context.server";
import { isExpectedError } from "./errors";
import { resolvers } from "./resolvers.server";
import { typeDefs } from "./schema";

export const GRAPHQL_ENDPOINT = "/api/graphql";

export const yoga = createYoga<object, GraphQLContext>({
  schema: createSchema<GraphQLContext>({ typeDefs, resolvers }),
  graphqlEndpoint: GRAPHQL_ENDPOINT,
  context: createContext,

  // The browser explorer (GraphiQL) is for trying queries by hand while
  // developing. `react-router dev` sets NODE_ENV=development; the built app
  // and the tests do not, so they never serve it.
  graphiql: process.env.NODE_ENV === "development",

  // Errors we throw on purpose (see ./errors.ts) reach the client as they
  // are. Anything else is replaced by the generic message, and Yoga logs the
  // real error on the server. `isDev: false` keeps the original error out of
  // the answer in development too: Yoga would otherwise attach it there, and
  // a Postgres error can hold row data.
  maskedErrors: {
    errorMessage: UNEXPECTED_ERROR_MESSAGE,
    isDev: false,
    maskError: (error, message, isDev, context) =>
      isExpectedError(error) ? error : maskError(error, message, isDev, context),
  },
});
