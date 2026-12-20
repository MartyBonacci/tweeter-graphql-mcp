import { z } from "zod";

/**
 * A point in time, as every front door sends it: an ISO 8601 string.
 *
 * Services return a `Date`. GraphQL and MCP send a string. This schema
 * accepts either and always gives the ISO string, so an output schema can
 * parse a service result and then parse its own output again unchanged.
 *
 * Not `z.coerce.date()`: that turns `null` into 1970 and would hide exactly
 * the drift these contracts exist to catch.
 */
export const IsoDateTime = z
  .union([z.date(), z.string().datetime({ offset: true })])
  .transform((value) => new Date(value).toISOString());
