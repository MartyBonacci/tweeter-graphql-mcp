/**
 * Vitest configuration — separate from vite.config.ts on purpose, so the
 * React Router plugin never loads in a test run.
 *
 * Tests live under tests/ and are split into two projects by folder:
 *
 *   unit — needs no database:   tests/unit/, tests/graphql/, tests/mcp/
 *   db   — needs the test DB:   tests/db/, tests/e2e/
 *
 * Shared setup and helpers live in tests/setup/ and are never run as tests.
 * Some of these folders do not exist yet; new tests go in the right folder
 * and are picked up without touching this file.
 *
 *   npm run test:unit   runs the unit project (no Postgres needed)
 *   npm run test:db     checks and resets the test database, then runs db
 *   npm test            runs both
 */
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./app", import.meta.url)),
    },
  },
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: [
            "tests/unit/**/*.test.ts",
            "tests/graphql/**/*.test.ts",
            "tests/mcp/**/*.test.ts",
          ],
          // Importing app/utils/db.server.ts builds a client, which needs a
          // URL. postgres.js connects only on the first query, and these tests
          // never query, so a URL nothing listens on is enough. It also
          // replaces any real DATABASE_URL that happens to be in the shell.
          env: {
            DATABASE_URL: "postgres://unit-tests:never-connect@127.0.0.1:1/no_database",
          },
        },
      },
      {
        test: {
          name: "db",
          include: ["tests/db/**/*.test.ts", "tests/e2e/**/*.test.ts"],
          // Once, before any file: check TEST_DATABASE_URL, then reset that
          // database and apply the migration.
          globalSetup: ["tests/setup/global-setup.ts"],
          // Before each file: point the app's client at the test database.
          setupFiles: ["tests/setup/database-environment.ts"],
          // Files share one database, so they run one at a time.
          fileParallelism: false,
        },
      },
    ],
  },
});
