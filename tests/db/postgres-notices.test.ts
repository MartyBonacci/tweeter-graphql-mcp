import { afterEach, describe, expect, it, vi } from "vitest";

import { sql } from "~/utils/db.server";

// Decision D20: the shared database client writes Postgres notices to stderr.
// The MCP server's stdout carries the protocol and nothing else, so a notice
// printed there would reach an MCP client as a broken message.

describe("Postgres notices", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("a Postgres notice goes to stderr and never to stdout", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await sql`DO $$ BEGIN RAISE NOTICE 'a notice from the test'; END $$`;

    expect(log).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(expect.stringContaining("a notice from the test"));
  });
});
