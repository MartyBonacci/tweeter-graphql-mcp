/**
 * Runs inside the test process before each database test file is imported.
 *
 * It points the app's own database client at the checked test database, so
 * app modules imported by the tests can only reach that database. Whatever
 * DATABASE_URL the shell had is overwritten, never used.
 */
import { afterAll } from "vitest";

import { readCheckedTestDatabaseUrl } from "./test-database";

process.env.DATABASE_URL = readCheckedTestDatabaseUrl();
process.env.DATABASE_SSL = "disable";
process.env.NODE_ENV = "test";
process.env.SESSION_SECRET = "test-session-secret-not-used-anywhere-real";

// Close the app's connection pool so `vitest run` exits on its own.
afterAll(async () => {
  const { sql } = await import("~/utils/db.server");
  await sql.end();
});
