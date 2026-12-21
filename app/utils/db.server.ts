import postgres from "postgres";

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is not set. Add it to your .env file or Vercel environment variables.",
  );
}

/** Any environment object, such as `process.env` or a plain object in a test. */
type Env = Readonly<Record<string, string | undefined>>;

/**
 * Decide the `ssl` option for the database client from the environment.
 *
 * SSL is on by default. It turns off only when DATABASE_SSL is exactly
 * "disable" — any other value, including "false" or a typo, keeps it on.
 * Only test and CI environments set it, so they can reach a local Postgres.
 *
 * The decision lives here, not in the URL: with the option set in code,
 * postgres.js ignores `?sslmode=` in the connection string.
 *
 * Throws when DATABASE_SSL=disable is combined with NODE_ENV=production,
 * so a test setting can never weaken a real deployment.
 */
export function databaseSslSetting(env: Env): "require" | false {
  const sslDisabled = env.DATABASE_SSL === "disable";

  if (sslDisabled && env.NODE_ENV === "production") {
    throw new Error(
      "DATABASE_SSL=disable is not allowed when NODE_ENV=production. " +
        "Remove DATABASE_SSL from the production environment, " +
        "or set NODE_ENV=test when running against a local database.",
    );
  }

  return sslDisabled ? false : "require";
}

/**
 * PostgreSQL client configured for Neon.
 *
 * The `transform` option converts between JS camelCase and SQL snake_case
 * automatically, so we write `profile.avatarUrl` in TypeScript but the
 * column is stored as `avatar_url` in PostgreSQL.
 *
 * The `onnotice` option writes each Postgres notice (such as a RAISE NOTICE)
 * to stderr as one line. Left unset, postgres.js prints notices with
 * `console.log`, on stdout — and the MCP server's stdout carries its protocol
 * and nothing else. Notices are kept, not discarded (decision D20).
 */
const sql = postgres(process.env.DATABASE_URL, {
  ssl: databaseSslSetting(process.env),
  transform: postgres.camel,
  onnotice: (notice) => {
    console.error(`Postgres notice (${notice.severity}): ${notice.message}`);
  },
});

export { sql };
