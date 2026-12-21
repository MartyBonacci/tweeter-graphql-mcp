/**
 * The errors a GraphQL client is meant to see. Each carries a
 * machine-readable code in `extensions.code`, so a client can branch on the
 * code instead of on the wording.
 *
 * Anything else a resolver throws is unexpected: Yoga's error masking
 * replaces it with UNEXPECTED_ERROR_MESSAGE (see `yoga.server.ts`).
 */
import { GraphQLError } from "graphql";

/** The codes this API sends. A client may rely on them. */
export const ERROR_CODES = {
  unauthenticated: "UNAUTHENTICATED",
  badUserInput: "BAD_USER_INPUT",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

/** No valid user, for an operation that needs one. */
export function unauthenticated(message: string): GraphQLError {
  return new GraphQLError(message, {
    extensions: { code: ERROR_CODES.unauthenticated },
  });
}

/** The arguments broke a rule of the input schema. */
export function badUserInput(message: string): GraphQLError {
  return new GraphQLError(message, {
    extensions: { code: ERROR_CODES.badUserInput },
  });
}

/**
 * Is this one of the errors above? Yes when it carries one of our codes.
 *
 * Checked by code, not with `instanceof GraphQLError`: graphql 17 ships two
 * builds (a development one and a default one), and a tool that loads both,
 * as Vitest does, would have two GraphQLError classes. A code is the same in
 * either. GraphQL copies `extensions` when it wraps an error a resolver
 * threw, so the wrapped error carries the code too.
 */
export function isExpectedError(error: unknown): error is Error {
  if (!(error instanceof Error) || !("extensions" in error)) {
    return false;
  }
  const { extensions } = error;
  const code =
    typeof extensions === "object" && extensions !== null && "code" in extensions
      ? extensions.code
      : undefined;
  return Object.values<unknown>(ERROR_CODES).includes(code);
}
