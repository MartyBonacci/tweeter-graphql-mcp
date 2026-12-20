/**
 * The test database: which one to use, the safety check, and the reset.
 *
 * Tests reset data, so they must never reach a real database. The only input
 * is TEST_DATABASE_URL. Tests never read .env and never use DATABASE_URL from
 * the shell, which may hold a production URL.
 */
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import postgres from "postgres";

type Env = Readonly<Record<string, string | undefined>>;

export const DEFAULT_TEST_DATABASE_URL =
  "postgres://postgres:postgres@127.0.0.1:5434/tweeter_test";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1"];

const ENV_TEST_FILE = new URL("../../.env.test", import.meta.url);
const MIGRATION_FILE = new URL("../../migrations/001-initial-schema.sql", import.meta.url);

/**
 * Pick the test database URL: the process environment first, then the
 * `.env.test` file's contents (if there is one), then the default.
 * Only TEST_DATABASE_URL is taken from the file.
 */
export function resolveTestDatabaseUrl(env: Env, envTestFileContents?: string): string {
  const fromFile = envTestFileContents
    ? parseEnv(envTestFileContents).TEST_DATABASE_URL
    : undefined;

  return env.TEST_DATABASE_URL || fromFile || DEFAULT_TEST_DATABASE_URL;
}

/**
 * Return why a URL is not safe to reset, or null when it is.
 * Safe means: one host, which is local, and a database named as a test one.
 */
export function unsafeTestDatabaseReason(url: string): string | null {
  if (!URL.canParse(url)) {
    return "it is not a valid URL";
  }

  const parsed = new URL(url);
  // postgres.js accepts several comma-separated hosts; allow exactly one.
  if (parsed.host.includes(",")) {
    return "it names more than one host";
  }

  const host = parsed.hostname.replace(/^\[(.*)\]$/, "$1");
  if (!LOCAL_HOSTS.includes(host)) {
    return `its host "${host}" is not ${LOCAL_HOSTS.join(", ")}`;
  }

  const databaseName = decodeURIComponent(parsed.pathname.slice(1));
  if (!databaseName.includes("test")) {
    return `its database name "${databaseName}" does not contain "test"`;
  }

  return null;
}

/** Throw a clear error unless the URL is a local test database. */
export function assertSafeTestDatabaseUrl(url: string): void {
  const reason = unsafeTestDatabaseReason(url);

  if (reason !== null) {
    throw new Error(
      `Refusing to use TEST_DATABASE_URL because ${reason}. ` +
        "Tests reset the whole database, so they only run against a local " +
        "database (localhost, 127.0.0.1 or ::1) whose name contains \"test\". " +
        "Set TEST_DATABASE_URL in the environment or in .env.test.",
    );
  }
}

/** Read the test database URL from this process and `.env.test`, then check it. */
export function readCheckedTestDatabaseUrl(): string {
  const envTestFileContents = existsSync(ENV_TEST_FILE)
    ? readFileSync(ENV_TEST_FILE, "utf8")
    : undefined;
  const url = resolveTestDatabaseUrl(process.env, envTestFileContents);

  assertSafeTestDatabaseUrl(url);
  return url;
}

/**
 * Empty the test database and apply the migration from scratch.
 * The migration cannot run twice, so the public schema is dropped first.
 */
export async function resetTestDatabase(url: string): Promise<void> {
  assertSafeTestDatabaseUrl(url);

  const sql = postgres(url, { ssl: false, max: 1, onnotice: () => {} });
  try {
    await sql.unsafe("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await sql.unsafe(readFileSync(MIGRATION_FILE, "utf8"));
  } finally {
    await sql.end();
  }
}
