import { describe, expect, it } from "vitest";

import {
  DEFAULT_TEST_DATABASE_URL,
  resolveTestDatabaseUrl,
  unsafeTestDatabaseReason,
} from "../setup/test-database";

describe("test database URL", () => {
  it("the test setup refuses a database that is not local, or not named as a test database", () => {
    expect(unsafeTestDatabaseReason("postgres://u:p@localhost:5432/tweeter_test")).toBeNull();
    expect(unsafeTestDatabaseReason("postgres://u:p@127.0.0.1:5434/tweeter_test_foundation")).toBeNull();
    expect(unsafeTestDatabaseReason("postgres://u:p@[::1]:5432/test")).toBeNull();

    expect(unsafeTestDatabaseReason("postgres://u:p@db.example.com/tweeter_test")).toMatch(/host/);
    expect(unsafeTestDatabaseReason("postgres://u:p@ep-x.neon.tech/neondb?sslmode=require")).toMatch(/host/);
    expect(unsafeTestDatabaseReason("postgres://u:p@127.0.0.1,db.example.com/tweeter_test")).toMatch(/more than one host/);
    expect(unsafeTestDatabaseReason("postgres://u:p@127.0.0.1:5434/postgres")).toMatch(/database name/);
    expect(unsafeTestDatabaseReason("not a url")).toMatch(/not a valid URL/);

    // The URL comes from the environment, then .env.test, then the default.
    // A DATABASE_URL in the environment is never used.
    const fromEnv = "postgres://u:p@localhost/env_test";
    const fromFile = "postgres://u:p@localhost/file_test";
    const envTestFile = `TEST_DATABASE_URL=${fromFile}\n`;
    const shell = { DATABASE_URL: "postgres://u:p@ep-x.neon.tech/neondb" };

    expect(resolveTestDatabaseUrl({ ...shell, TEST_DATABASE_URL: fromEnv }, envTestFile)).toBe(fromEnv);
    expect(resolveTestDatabaseUrl(shell, envTestFile)).toBe(fromFile);
    expect(resolveTestDatabaseUrl(shell)).toBe(DEFAULT_TEST_DATABASE_URL);
  });
});
