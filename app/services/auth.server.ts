import { hash, verify } from "@node-rs/argon2";
import { v7 as uuidv7 } from "uuid";

import { sql } from "~/utils/db.server";
import type { SignupInput, SigninInput } from "~/utils/validation";

// ── Types ────────────────────────────────────────────────────

export type ProfileRecord = {
  id: string;
  username: string;
  email: string;
  bio: string | null;
  avatarUrl: string | null;
  createdAt: Date;
};

/**
 * The signed-in user, as every front door sees it: REST, GraphQL and MCP.
 * It is the profile without `createdAt`.
 */
export type AuthUser = {
  id: string;
  username: string;
  email: string;
  bio: string | null;
  avatarUrl: string | null;
};

type AuthResult = {
  profile: ProfileRecord;
  token: string;
};

// ── Public API ───────────────────────────────────────────────

/**
 * Create a new user account.
 *
 * Hashes the password, inserts a profile row, and returns the new
 * profile with a bearer token (the profile ID in this simplified impl).
 *
 * Throws if the username or email is already taken.
 */
export async function signup(input: SignupInput): Promise<AuthResult> {
  const passwordHash = await hashPassword(input.password);
  const id = uuidv7();

  const rows = await sql<ProfileRecord[]>`
    INSERT INTO profiles (id, username, email, password_hash)
    VALUES (${id}, ${input.username}, ${input.email}, ${passwordHash})
    RETURNING id, username, email, bio, avatar_url, created_at
  `;

  const profile = rows[0]!;
  return { profile, token: profile.id };
}

/**
 * Authenticate with email and password.
 *
 * Returns the profile and a bearer token, or throws if credentials
 * are invalid.
 */
export async function signin(input: SigninInput): Promise<AuthResult> {
  const rows = await sql<(ProfileRecord & { passwordHash: string })[]>`
    SELECT id, username, email, bio, avatar_url, created_at, password_hash
    FROM profiles
    WHERE email = ${input.email}
  `;

  const row = rows[0];
  if (!row) {
    throw new Error("Invalid email or password");
  }

  const valid = await verify(row.passwordHash, input.password);
  if (!valid) {
    throw new Error("Invalid email or password");
  }

  const { passwordHash: _, ...profile } = row;
  return { profile, token: profile.id };
}

/**
 * Resolve a bearer token to the user it belongs to, or null.
 *
 * This is the one token check behind all three front doors. It lives in
 * the service layer, not next to the cookie session, so a process without
 * SESSION_SECRET (the MCP server) can call it.
 *
 * Bearer tokens are profile IDs in this simplified implementation.
 * In production, you'd use JWTs or opaque tokens with a tokens table.
 */
export async function validateToken(token: string): Promise<AuthUser | null> {
  return getUserById(token);
}

/**
 * Look up the user with this profile ID, or null when there is none.
 * The cookie session stores a profile ID, so the web door uses this too.
 */
export async function getUserById(id: string): Promise<AuthUser | null> {
  const rows = await sql<AuthUser[]>`
    SELECT id, username, email, bio, avatar_url
    FROM profiles
    WHERE id = ${id}
  `;
  return rows[0] ?? null;
}

// ── Helpers ──────────────────────────────────────────────────

/**
 * Hash a plaintext password with Argon2id.
 */
export async function hashPassword(password: string): Promise<string> {
  return hash(password);
}
