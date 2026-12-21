/**
 * The shared contracts: one Zod schema for each operation's input and
 * output, used by the GraphQL and MCP front doors. REST predates the
 * contracts and does not use them.
 *
 * Each schema has a TypeScript type of the same name, inferred from it.
 * `FeedOutput` the value is the schema; `FeedOutput` the type is what it
 * parses to.
 *
 * Frozen once merged: a stream that needs a change stops and asks, and the
 * change goes through `main`. Nothing here imports a service or a database.
 */
export { IsoDateTime } from "./date";
export { AUTH_REQUIRED_MESSAGE, UNEXPECTED_ERROR_MESSAGE } from "./messages";
export { ProfileInput, ProfileOutput } from "./profiles";
export { FeedOutput, PostTweetInput, PostTweetOutput } from "./tweets";
export { ViewerOutput } from "./viewer";
