/**
 * Runs once, in the main Vitest process, before any database test file.
 * The URL check comes first; nothing is dropped unless it passes.
 */
import { readCheckedTestDatabaseUrl, resetTestDatabase } from "./test-database";

export default async function setup(): Promise<void> {
  const url = readCheckedTestDatabaseUrl();
  await resetTestDatabase(url);
}
