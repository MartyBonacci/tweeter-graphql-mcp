/**
 * Seed helpers for database tests. Each test starts from empty tables and
 * inserts exactly the rows it needs. Tweets take an explicit created_at, so
 * their order never depends on how fast the test runs.
 */
import { v7 as uuidv7 } from "uuid";

import { sql } from "~/utils/db.server";

export async function emptyTables(): Promise<void> {
  await sql`TRUNCATE likes, tweets, profiles`;
}

export async function insertProfile(username: string): Promise<string> {
  const id = uuidv7();
  await sql`
    INSERT INTO profiles (id, username, email, password_hash)
    VALUES (${id}, ${username}, ${`${username}@example.test`}, 'not-a-real-hash')
  `;
  return id;
}

export async function insertTweet(
  profileId: string,
  content: string,
  createdAt: string,
): Promise<string> {
  const id = uuidv7();
  await sql`
    INSERT INTO tweets (id, profile_id, content, created_at)
    VALUES (${id}, ${profileId}, ${content}, ${createdAt})
  `;
  return id;
}

export async function insertLike(tweetId: string, profileId: string): Promise<void> {
  await sql`INSERT INTO likes (tweet_id, profile_id) VALUES (${tweetId}, ${profileId})`;
}
