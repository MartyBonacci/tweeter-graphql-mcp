# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Purpose

This is a **mentor reference implementation** that students will study as an exemplar. Code clarity and exemplary patterns are paramount. Every file should demonstrate best practices clearly enough that a student can read it and understand the "right way" to build with this stack. Favor readability over cleverness.

## Overview

Tweeter is a simplified Twitter clone (140-character era, blue-and-white aesthetic) built with React Router v7 in framework mode. The project follows an API-first, three-layer architecture with a functional programming style.

## Commands

```bash
npm install              # Install dependencies
npm run dev              # Start dev server
npm run build            # Production build
npm run start            # Start production server
npx react-router typegen # Regenerate route types after changing routes.ts
npm run typecheck        # Generate route types, then run tsc
npm run lint             # ESLint (flat config in eslint.config.js)
npm run test:db:up       # Start the local test Postgres in Docker (127.0.0.1:5434)
npm test                 # Run every test: unit, then database
npm run test:unit        # Tests that need no database
npm run test:db          # Reset the test database, migrate, run database tests
npm run test:db:down     # Stop the test Postgres and delete its data
npm run mcp              # Start the MCP server on stdio (for an MCP client, not a terminal)
psql $DATABASE_URL < migrations/001-initial-schema.sql  # Run DB migration
```

CI (`.github/workflows/ci.yml`) runs typecheck, lint, the unit tests, the build and the database tests on every pull request.

## Testing

Vitest, configured in `vitest.config.ts` as two projects split by folder:

```
tests/
  unit/     no database: schemas, contracts, small pure helpers
  graphql/  no database: GraphQL adapter tests (services and auth stubbed) and the schema check
  mcp/      no database: MCP tools through an in-memory client, services stubbed
  db/       against the test database: services and contract tests
  e2e/      against the test database: the built app over real HTTP (GraphQL, and REST/GraphQL parity), and the MCP server as a child process over stdio
  setup/    shared setup, URL check and seed helpers (never run as tests)
```

- **Tests read `TEST_DATABASE_URL` only** — from the environment, then `.env.test`. They never read `DATABASE_URL` or `.env`.
- **The setup refuses a database that is not local.** Before any reset it checks that the URL has one host (`localhost`, `127.0.0.1` or `::1`) and a database name containing `test`. Never point tests at Neon.
- **Contract tests** (`tests/db/contracts.test.ts`) call each real service and parse the result with its schema from `app/contracts/`. If a service changes its output shape, they fail.
- **Adapter tests** (`tests/graphql/`) send queries to the Yoga handler in-process, with the services and `authenticateRequest` stubbed, and assert on what a client receives.
- **MCP adapter tests** (`tests/mcp/`) connect a real SDK client to the server over the SDK's in-memory transport, with the services passed in as stubs. One of them fails if a tool's description and its input schema disagree on a limit.
- **End-to-end tests** (`tests/e2e/`) run against the test database, and nothing is stubbed. The GraphQL and parity tests build the app, serve it on a free port with `NODE_ENV=test`, and talk to it with `fetch`. The MCP test starts the MCP server as a child process and talks to it over stdio with the SDK's real client.
- Each database test empties the tables and seeds exactly the rows it needs, with explicit `created_at` values.
- Every test name states a behaviour in plain words.

## Architecture: Three-Layer API-First Design

```
                                          ┌─> REST    (app/routes/api/v1/*.tsx)  ─┐
Page Routes (app/routes/*.tsx) ──fetch()──┤                                       ├──call──> Services (app/services/*.server.ts) ──query──> PostgreSQL
                                          └─> GraphQL (app/routes/api/graphql.tsx) ┘
```

A page has two doors it may call, both over `fetch()`: REST (`/api/v1/*`) and GraphQL (`/api/graphql`, schema and resolvers in `app/graphql/`). The feed page uses GraphQL; every other page uses REST. The services have three front doors: REST, GraphQL and the MCP server (see "MCP Server" below). MCP is for AI clients, never for pages.

### Critical Rules

1. **Page routes NEVER import services or query the DB directly.** They call the internal API via `fetch()` — REST through `app/utils/api.server.ts`, GraphQL through `app/utils/graphql.server.ts` — forwarding the session cookie. A page may import `app/contracts/` (schemas and types, no server code).
2. **The internal API is the single source of truth** for all data operations: REST (`/api/v1/*`) and GraphQL (`/api/graphql`). Both are thin doors: they validate with Zod (GraphQL with the shared contracts in `app/contracts/`) and delegate to the same services.
3. **Services are pure functions** — they accept validated plain data (not Request objects) and return typed results. All DB queries live here.
4. **Loaders and actions are thin** — max ~15 lines. If longer, extract logic into a service function.

### Route Types

Each route imports from its auto-generated `+types` directory:
```typescript
import type { Route } from "./+types/routename";
export async function loader({ request }: Route.LoaderArgs) { ... }
export async function action({ request }: Route.ActionArgs) { ... }
export default function Component({ loaderData }: Route.ComponentProps) { ... }
```

### Programmatic Routes

All routes are defined in `app/routes.ts`, in one array checked with `satisfies RouteConfig`. **NOT file-based routing.**

## MCP Server

`mcp/` is a front door for AI clients: an MCP server over stdio, so Claude Code or any MCP client can use Tweeter as tools. It is a thin adapter like REST, calling the services directly.

- `mcp/descriptions.ts` holds the three tool descriptions (`get_feed`, `get_profile`, `post_tweet`). Marty wrote them; do not change one, or the code it describes, without asking him.
- `mcp/tools.ts` builds the server and starts nothing. It takes the services as a parameter. Inputs are the contracts' schemas; every result is parsed with the contract's output schema before it is answered, so no email or profile id leaves.
- `mcp/server.ts` is the entry point: real services, stdio transport.
- **The token:** `TWEETER_MCP_TOKEN` holds the token signin returns. It is optional: without a valid one, `post_tweet` is refused with the shared auth message, and the two reads still work. The server never loads the cookie session and needs no `SESSION_SECRET`.
- **stdout is the protocol.** Nothing the server runs may write to stdout: no `console.log`, logs go to stderr. The shared database client sends Postgres notices to stderr too (decision D20). Start it from a client with `npm run --silent mcp`, so npm's banner stays off stdout.
- When stdin closes, the server closes the database pool and exits.

## Conventions

- **Functional programming only** — no classes, no OOP patterns. Pure functions, composition, immutable data.
- **TypeScript strict mode** — use `z.infer<typeof schema>` over manual interfaces. No `any`.
- **Zod validation everywhere** — frontend (UX) and backend API routes (security). Shared schemas in `app/utils/validation.ts`.
- **Server-first data flow** — loaders for fetching, actions for mutations. No `useEffect` for data, no client-side fetch for writes.
- **Progressive enhancement** — forms work without JavaScript.
- **Dual auth** — cookie sessions (web) + bearer tokens (mobile). API checks bearer first, falls back to cookie. Both resolve to the same user profile.
- **Raw SQL only** — parameterized queries via `postgres` package. No ORMs. `camelCase` ↔ `snake_case` mapping handled by the DB client.
- **uuidv7** for all IDs.

## Tech Stack

- **Framework**: React Router v7 (framework mode)
- **Language**: TypeScript (strict)
- **Styling**: Tailwind CSS v4
- **GraphQL**: GraphQL Yoga (`graphql-yoga`) with `graphql`, schema written as SDL. No client-side GraphQL library: pages send queries from loaders and actions.
- **Validation**: Zod (shared schemas in `app/utils/validation.ts`)
- **Database**: PostgreSQL via Neon, `postgres` npm package
- **Auth**: @node-rs/argon2 for password hashing, `createCookieSessionStorage` for sessions
- **Storage**: Cloudinary for avatar uploads
- **MCP**: `@modelcontextprotocol/sdk` (stdio), run with `tsx`

## Database Tables

- **profiles**: id (uuidv7), username (unique), email (unique), password_hash, bio, avatar_url, created_at
- **tweets**: id (uuidv7), profile_id (FK), content (140 chars max), created_at
- **likes**: tweet_id + profile_id (composite PK), created_at
