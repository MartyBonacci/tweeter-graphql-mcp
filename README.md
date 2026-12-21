# Tweeter

A simplified Twitter clone styled like the 140-character era with a classic blue-and-white aesthetic.

## Features

- User signup and signin (authentication)
- Tweet posting (140 character limit)
- Tweet feed (newest first)
- Delete own tweets
- Like tweets
- User profiles (bio, avatar)
- Profile avatar upload (Cloudinary)
- View other user profiles and their tweets

## Architecture

### Three Front Doors, One Set of Services

```
  Web pages (app/routes/*.tsx)                        An AI client
  and outside clients (curl, mobile)                  (Claude Code)
                │  over HTTP                               │ starts a process,
        ┌───────┴──────────────┐                           │ talks over stdio
        ▼                      ▼                           ▼
 ┌──────────────┐       ┌──────────────┐            ┌──────────────┐
 │     REST     │       │   GraphQL    │            │     MCP      │
 │  /api/v1/*   │       │ /api/graphql │            │ npm run mcp  │
 └──────┬───────┘       └──────┬───────┘            └──────┬───────┘
        │               ┌──────┴───────────────────────────┴───────┐
        │               │  Shared contracts (app/contracts/)       │
        │               │  Zod schemas for each input and output   │
        │               └─────────────────────┬────────────────────┘
        ▼                                     ▼
 ┌─────────────────────────────────────────────────────────────────┐
 │               Services (app/services/*.server.ts)               │
 │        pure functions: all business logic, all SQL queries      │
 └────────────────────────────────┬────────────────────────────────┘
                                  ▼
                  PostgreSQL (profiles, tweets, likes)
```

The services are the core. REST, GraphQL and MCP are thin adapters in front of them: all business logic and every SQL query live in the services, and no door copies them. In GraphQL and MCP, every argument is checked against a contract's input schema, and everything a service returns is parsed with the contract's output schema before it is answered. Neither door holds SQL or a business rule of its own. REST predates the contracts and is looser: several of its routes pass a value to a service without a Zod check, and signout calls no service at all.

- **REST** (`app/routes/api/v1/`) — Versioned JSON endpoints. Handles authentication (cookie or bearer token) and delegates to the service layer. It predates the shared contracts and does not use them.
- **GraphQL** (`app/routes/api/graphql.tsx`, schema and resolvers in `app/graphql/`) — One endpoint for three queries and a mutation. A resolver parses its arguments with a contract's input schema, and parses what it answers with the output schema. `feed`, `profile` and `postTweet` each call one service function for their data; `viewer` returns the signed-in user, who is looked up once per request.
- **MCP** (`mcp/`) — A server for AI clients. An MCP client starts it as a process and talks to it over stdin and stdout. Its three tools work like the resolvers: the contract's input schema checks what comes in, and the contract's output schema parses what the service returned.
- **Shared contracts** (`app/contracts/`) — One Zod schema for each operation's input and output, used by GraphQL and MCP. Parsing a service's result with its output schema drops what the contract leaves out, so no email and no profile id leave through these two doors.
- **Service Layer** (`app/services/*.server.ts`) — Pure functions containing all business logic: validation, database queries, and data transformations. Services accept validated input and return typed results. No request/response objects — only plain data in, plain data out.
- **Web Layer** (`app/routes/`) — React Router v7 page routes with thin loaders and actions. They call the internal API with `fetch()`: the feed page uses GraphQL, every other page uses REST. Page routes never import service functions or query the database directly, and never call MCP, which is for AI clients only.

### API-First Data Flow

Page route loaders and actions call the internal API — they do NOT query the database directly. The feed page asks GraphQL for the signed-in user and the feed in one request:

```typescript
// app/routes/feed.tsx — page route (thin, delegates to the GraphQL API)
export async function loader({ request }: Route.LoaderArgs) {
  try {
    const { viewer, feed } = await graphqlFetch(request, FEED_PAGE_QUERY, FeedPageData);
    if (viewer) return { viewer, tweets: feed };
  } catch {
    // Fall through to the redirect below.
  }
  throw redirect("/signin");
}
```

```typescript
// app/graphql/resolvers.server.ts — the resolver it reaches (calls one service)
feed: async (_parent: NoParent, _args: NoArgs, { viewer }: GraphQLContext) =>
  FeedOutput.parse(await getFeed(viewer?.id ?? NOBODY)),
```

`graphqlFetch` (`app/utils/graphql.server.ts`) forwards the session cookie, just as `apiFetch` (`app/utils/api.server.ts`) does for the pages that call REST. The REST resource routes call the same service functions.

This ensures the internal API is exercised and proven by the web app itself before mobile clients are built.

## Architecture Conventions

- **API-first development** — All business logic is exposed through the internal API: REST (`/api/v1/`) and GraphQL (`/api/graphql`). Web page loaders/actions consume these via internal `fetch()`. MCP is a third door onto the same services, for AI clients only.
- **Loaders and actions are thin** — They forward the session cookie, call the API, and return/redirect. Max ~15 lines per handler. No direct DB access in page routes.
- **Services own the logic** — Validation, DB queries, and business rules live in the service layer. REST routes, GraphQL resolvers and MCP tools call service functions. Page routes call REST or GraphQL.
- **Functional programming only** — No classes or OOP patterns. Pure functions, composition, and immutable data transformations.
- **Programmatic routes** — All routes defined in `app/routes.ts`, in one array checked with `satisfies RouteConfig`. NOT file-based routing.
- **Zod validation at the API.** Pages pass form fields on unchecked; REST checks every JSON body it reads, and GraphQL and MCP check every argument against the shared contracts.
- **Server-first data flow** — React Router v7 loaders for data fetching (no useEffect for data). React Router v7 actions for mutations (no client-side fetch for writes). Progressive enhancement — forms work without JavaScript.
- **Type safety end-to-end** — TypeScript strict mode. Zod-inferred types (`z.infer<typeof schema>`) over manual interfaces. No `any` types.

## Project Structure

```
app/
├── routes.ts                  # Programmatic route config (satisfies RouteConfig)
├── root.tsx                   # Root layout, navbar, loads optional user
├── routes/
│   ├── api/
│   │   ├── graphql.tsx            # GET/POST /api/graphql (GraphQL endpoint)
│   │   └── v1/
│   │       ├── auth.signup.tsx    # POST /api/v1/auth/signup
│   │       ├── auth.signin.tsx    # POST /api/v1/auth/signin
│   │       ├── auth.signout.tsx   # POST /api/v1/auth/signout
│   │       ├── tweets.tsx         # GET/POST /api/v1/tweets
│   │       ├── tweets.$id.tsx     # DELETE /api/v1/tweets/:id
│   │       ├── tweets.$id.like.tsx # POST /api/v1/tweets/:id/like
│   │       └── profiles.$username.tsx # GET/PATCH /api/v1/profiles/:username
│   ├── landing.tsx            # GET / (public landing page)
│   ├── signup.tsx             # GET/POST /signup (form + action calls API)
│   ├── signin.tsx             # GET/POST /signin (form + action calls API)
│   ├── feed.tsx               # GET/POST /feed (timeline, through GraphQL)
│   └── profile.$username.tsx  # GET /profile/:username (user profile page)
├── contracts/                 # Zod schemas for each GraphQL/MCP input and output
├── graphql/                   # GraphQL schema (SDL), resolvers, Yoga server
├── services/                  # Business logic (pure functions)
│   ├── auth.server.ts         # signup, signin, validateToken, getUserById, hashPassword
│   ├── tweets.server.ts       # createTweet, getFeed, deleteTweet, getTweetsByUser
│   ├── likes.server.ts        # toggleLike, getLikeCount, isLikedByUser
│   └── profiles.server.ts     # getProfile, updateProfile
├── utils/                     # Infrastructure helpers
│   ├── db.server.ts           # postgres client with camelCase transform
│   ├── session.server.ts      # cookie session config (createCookieSessionStorage)
│   ├── api.server.ts          # internal API fetch helper for page routes
│   ├── graphql.server.ts      # internal GraphQL fetch helper for page routes
│   ├── auth.server.ts         # authenticateRequest, requireAuth (resolve cookie or bearer token)
│   ├── cloudinary.server.ts   # uploadAvatar (to Cloudinary)
│   └── validation.ts          # shared Zod schemas (signup, signin, tweet, profileEdit)
└── components/                # Reusable UI components
mcp/
├── descriptions.ts            # the three tool descriptions
├── tools.ts                   # builds the MCP server and its three tools
└── server.ts                  # entry point: real services, stdio
tests/                         # Vitest: unit, graphql, mcp, db, e2e, setup
docs/spec-graphql-mcp.md       # the spec for GraphQL and MCP, with decisions
```

## Service Layer Convention

- **Services** (`app/services/*.server.ts`) contain all business logic as pure exported functions.
- They accept validated plain data (not Request objects) and return typed results.
- Services handle their own DB queries via the `postgres` client from `utils/db.server.ts`.
- **API routes** parse and validate the request, call the appropriate service function(s), and return `Response.json()`.
- **Page routes** are thin orchestrators: forward cookies to the internal API via `fetch()`, handle the response, return data or redirect.
- If a loader or action exceeds ~15 lines, the logic belongs in a service function.

## API Endpoints

All endpoints return JSON. Prefix: `/api/v1`

### Auth

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/v1/auth/signup` | Create account, returns token + profile | None |
| POST | `/api/v1/auth/signin` | Authenticate, returns token + profile | None |
| POST | `/api/v1/auth/signout` | Clear the session cookie (a bearer token stays valid) | None |

### Tweets

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/tweets` | Feed (newest first, the latest 50) | Required |
| POST | `/api/v1/tweets` | Create tweet (140 char max) | Required |
| DELETE | `/api/v1/tweets/:id` | Delete own tweet | Required (owner only) |

### Likes

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| POST | `/api/v1/tweets/:id/like` | Toggle like on a tweet | Required |

### Profiles

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| GET | `/api/v1/profiles/:username` | Public profile + their tweets | Optional |
| PATCH | `/api/v1/profiles/me` | Update own bio/avatar (multipart for avatar) | Required |

### Authentication Methods

- **Web clients**: Cookie-based sessions via `createCookieSessionStorage`. Session cookie is forwarded by page route loaders/actions when calling the API internally.
- **Mobile/external clients**: Bearer token via `Authorization: Bearer <token>` header. The API layer checks for a bearer token first, then falls back to cookie session, resolving both to the same user profile.

Auth and signup/signin API responses set the session cookie AND return a token in the JSON body so both web and mobile flows are satisfied by the same endpoint.

## GraphQL API

One endpoint, `/api/graphql`, onto the same services as REST. The schema is in `app/graphql/schema.ts`.

| Operation | What it does | Auth |
|-----------|--------------|------|
| `query feed` | The 50 newest tweets, newest first | None (with a token or cookie, `isLiked` is for that user) |
| `query profile(username)` | A public profile, or null | None |
| `query viewer` | The signed-in user, or null | Optional |
| `mutation postTweet(content)` | Post a tweet of 1 to 140 characters | Required |

### Try it with curl

Start the dev server with `npm run dev`, then read the feed. No sign-in is needed:

```bash
curl -s http://localhost:5173/api/graphql \
  -H 'Content-Type: application/json' \
  -d '{"query":"{ feed { content username likeCount isLiked } }"}'
```

The answer is JSON, trimmed here to one tweet:

```json
{"data":{"feed":[{"content":"Hello from curl","username":"demo_user","likeCount":0,"isLiked":false}]}}
```

Posting needs a token. Sign up (or sign in) through REST; the response has `token`:

```bash
curl -s http://localhost:5173/api/v1/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"username":"demo_user","email":"demo@example.com","password":"a-long-password"}'
```

```json
{"profile":{"id":"…","username":"demo_user",…},"token":"…"}
```

Then send the token as a bearer token:

```bash
curl -s http://localhost:5173/api/graphql \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <token>' \
  -d '{"query":"mutation { postTweet(content: \"Hello from curl\") { id content createdAt } }"}'
```

```json
{"data":{"postTweet":{"id":"…","content":"Hello from curl","createdAt":"…"}}}
```

The same mutation without the `Authorization` line is refused:

```json
{"errors":[{"message":"You must be signed in to post a tweet.",…,"extensions":{"code":"UNAUTHENTICATED"}}],"data":null}
```

A tweet longer than 140 characters is refused with `Tweet must be 140 characters or less` and the code `BAD_USER_INPUT`. Any other error a resolver throws answers `Something went wrong. Please try again.` and nothing more. A mistake in the query itself, such as an unknown field or a syntax error, comes back with GraphQL's own message:

```json
{"errors":[{"message":"Cannot query field \"nope\" on type \"Query\".","locations":[{"line":1,"column":3}],"extensions":{"code":"GRAPHQL_VALIDATION_FAILED"}}]}
```

### The explorer

Under `npm run dev`, open http://localhost:5173/api/graphql in a browser to try queries by hand (GraphiQL). The built app does not serve it.

## MCP Server

`mcp/` is an MCP server, so Claude Code or any MCP client can use Tweeter as tools. The client starts it as a process and talks to it over stdio. Like the other doors, it calls the services directly.

### Add it to Claude Code

```bash
claude mcp add tweeter -e TWEETER_MCP_TOKEN=<token> -- npm run --silent --prefix /absolute/path/to/this/repo mcp
```

- `--silent` keeps npm's banner off stdout. The server's stdout carries the protocol and nothing else, so a stray line there reaches the client as a broken message.
- `--prefix` runs the script in this repo whatever folder Claude Code starts in, so the server also finds this repo's `.env`.
- `<token>` is the `token` from signup or signin (see "Try it with curl" above). Leave out `-e TWEETER_MCP_TOKEN=<token>` to use the two read tools only.

The server reads three variables, from the environment first, then from `.env` if the file exists:

- `DATABASE_URL` — the database (required)
- `DATABASE_SSL` — `disable` for a local Postgres, as for the web app
- `TWEETER_MCP_TOKEN` — the account `post_tweet` posts as. Optional: without a valid token, `get_feed` and `get_profile` still work and `post_tweet` is refused with "You must be signed in to post a tweet."

It does not read `SESSION_SECRET`.

### The three tools

| Tool | What it does | Needs the token |
|------|--------------|-----------------|
| `get_feed` | The 50 newest tweets, newest first | No |
| `get_profile` | One user's public profile, by username | No |
| `post_tweet` | Posts a tweet as the configured account | Yes |

Each tool's description, written for a model to read, is in `mcp/descriptions.ts`.

### Three prompts to try

- "What's been posted on Tweeter lately?"
- "Look up the Tweeter profile for demo_user. When did they join?"
- "Post this to Tweeter: Hello from Claude Code over MCP."

## Tech Stack

### Frontend
- React Router v7 (framework mode using loaders and actions)
- Programmatic routes (`app/routes.ts` with `satisfies RouteConfig` — NOT file-based)
- TypeScript (strict mode)
- Functional programming patterns (not OOP)
- Tailwind CSS v4
- Zod: the feed page parses the GraphQL answer with the shared contracts
- Mobile responsive
- Classic Twitter blue-and-white aesthetic

### Backend
- REST API (`/api/v1/*`) — JSON resource routes
- GraphQL API (`/api/graphql`) — GraphQL Yoga with `graphql`, schema written as SDL
- MCP server (`npm run mcp`) — `@modelcontextprotocol/sdk` over stdio, run with `tsx`
- Shared contracts (`app/contracts/`) — Zod schemas for the GraphQL and MCP inputs and outputs
- TypeScript (strict mode)
- Functional programming patterns (not OOP)
- Service layer for business logic
- Zod validation on every GraphQL and MCP argument, and on every JSON body REST reads
- Dual auth: cookie sessions (web) + bearer tokens (mobile)

### Database
- PostgreSQL (via Neon)
- `postgres` npm package (camelCase ↔ snake_case mapping)
- Tables: profiles, tweets, likes
- uuidv7 for IDs
- No ORMs — raw parameterized SQL queries only

### Security
- @node-rs/argon2 (password hashing)
- Zod (input validation in the API, as listed under Backend)
- Parameterized SQL queries (no string concatenation)
- Secrets in environment variables only

### Storage
- Cloudinary (profile avatars)

### Testing and CI
- Vitest (unit, adapter, contract and end-to-end tests)
- A local PostgreSQL in Docker for the database tests
- ESLint (flat config)
- GitHub Actions: typecheck, lint, tests and build on every pull request

## Setup

1. Clone the repository
2. Copy `.env.example` to `.env` and fill in your credentials
3. Run the database migration: `psql $DATABASE_URL < migrations/001-initial-schema.sql`
4. Install dependencies: `npm install`
5. Start dev server: `npm run dev`

To run the tests (Docker is needed for the test database):

1. Start the test database: `npm run test:db:up` (Postgres in Docker on `127.0.0.1:5434`)
2. Run every test: `npm test`
3. Stop it and delete its data: `npm run test:db:down`

Tests read `TEST_DATABASE_URL` only, from the environment or `.env.test`, never the `DATABASE_URL` in `.env`. When neither sets it, they use the database `npm run test:db:up` starts. The setup refuses any database that is not local, because the tests empty its tables. On every pull request CI runs `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run build` and `npm run test:db`.

## Data Structure

**Profile:**
- id (uuidv7)
- username (unique)
- email (unique)
- password_hash (argon2)
- bio (optional, max 160 chars)
- avatar_url (optional, Cloudinary)
- created_at

**Tweet:**
- id (uuidv7)
- profile_id (FK to profiles)
- content (max 140 chars)
- created_at

**Like:**
- tweet_id (FK to tweets)
- profile_id (FK to profiles)
- created_at
- Composite primary key: (tweet_id, profile_id)

## Programmatic Routes

The whole of `app/routes.ts`:

```typescript
import { type RouteConfig, route, index } from "@react-router/dev/routes";

/**
 * Programmatic route configuration.
 *
 * All routes are defined here explicitly — NOT using file-based routing.
 * This gives us full control over URL patterns and route-to-file mapping.
 *
 * Route types are auto-generated into the +types directory. Run
 * `npx react-router typegen` after modifying this file.
 */
export default [
  // ── Public pages ────────────────────────────────────────────
  index("routes/landing.tsx"),
  route("signup", "routes/signup.tsx"),
  route("signin", "routes/signin.tsx"),

  // ── Authenticated pages ────────────────────────────────────
  route("feed", "routes/feed.tsx"),
  route("profile/:username", "routes/profile.$username.tsx"),

  // ── API v1: Auth ───────────────────────────────────────────
  route("api/v1/auth/signup", "routes/api/v1/auth.signup.tsx"),
  route("api/v1/auth/signin", "routes/api/v1/auth.signin.tsx"),
  route("api/v1/auth/signout", "routes/api/v1/auth.signout.tsx"),

  // ── API v1: Tweets ─────────────────────────────────────────
  route("api/v1/tweets", "routes/api/v1/tweets.tsx"),
  route("api/v1/tweets/:id", "routes/api/v1/tweets.$id.tsx"),
  route("api/v1/tweets/:id/like", "routes/api/v1/tweets.$id.like.tsx"),

  // ── API v1: Profiles ───────────────────────────────────────
  route("api/v1/profiles/:username", "routes/api/v1/profiles.$username.tsx"),

  // ── GraphQL: one endpoint onto the same services ───────────
  route("api/graphql", "routes/api/graphql.tsx"),
] satisfies RouteConfig;
```

## Route Types Pattern

Each route imports its types from the auto-generated `+types` directory:

```typescript
import type { Route } from "./+types/routename";
export async function loader({ request }: Route.LoaderArgs) { ... }
export async function action({ request }: Route.ActionArgs) { ... }
export default function Component({ loaderData }: Route.ComponentProps) { ... }
```

Run `npx react-router typegen` to regenerate types after changing routes.

## Scope: a demonstration, not a product

Tweeter is a small demonstration of one set of services behind three front doors. It runs locally, and nothing in it is ready for real users. The items below say why, and what production would need. The D-numbers are decisions recorded in [docs/spec-graphql-mcp.md](docs/spec-graphql-mcp.md).

1. **The bearer token is the profile id (D12). Never deployed as it stands.** REST still returns profile ids, for example from the public profile endpoint, which needs no sign-in, so anyone who can read one can post as that user. Production needs real tokens: random values, separate from the profile id, that expire and can be revoked.
2. **The GraphQL feed is public while the REST feed requires sign-in (D1).** `query feed` answers anyone; `GET /api/v1/tweets` answers 401 without a cookie or token. Production would choose one rule for the feed and apply it at every door.
3. **The feed has no limit input, fixed at 50 (D16).** REST, GraphQL and `get_feed` all return the 50 newest tweets, and a client cannot ask for fewer. Production needs a limit the client sets, with a maximum.
4. **REST's public profile endpoint still returns each user's email (D3).** `GET /api/v1/profiles/:username` needs no sign-in, and its answer includes `email`. GraphQL and MCP do not return it. Production would remove it from REST too.
5. **No rate limits.** Nothing limits how often a client signs in, signs up, posts or reads, at any door.
6. **No pagination.** The feed and a user's tweets stop at the newest 50, and no door can ask for the next page.
7. **No monitoring.** Unexpected errors are written to the server's log and nowhere else. There are no metrics, alerts or tracing.
8. **The GraphQL endpoint uses the library's default CORS, which echoes any origin and allows credentials.** The session cookie is SameSite=Lax, which blocks the cross-site case today. Production would allow named origins only.

## How this was built

This repo starts from tweeter-abq-2 (https://github.com/MartyBonacci/tweeter-abq-2), built live at the first Claude Code ABQ meetup. The GraphQL API, the MCP server, the contracts, the tests and CI were added here.

1. **Spec first.** The work started as a written spec: [docs/spec-graphql-mcp.md](docs/spec-graphql-mcp.md).
2. **A review of the spec before any code.** A review read the codebase against the spec and reported what did not fit. Two of its findings were measured, not guessed: the feed query returned `isLiked` as null for a tweet with no likes, though the type said boolean; and the database client could not reach a local Postgres. Every ruling is recorded with its date and reason in the spec's "Decisions".
3. **A shared foundation.** Pull request 1 merged first: the contracts, the test setup, lint and CI. Its contract tests are the ones that fail when a service changes its output shape.
4. **Two streams in parallel.** GraphQL (pull request 2) and MCP (pull request 3) were built at the same time by separate builders, each in its own git worktree with its own database.
5. **Integration through pull requests, with CI as the gate.** GraphQL merged first. The MCP branch then took in `main`; three files conflicted, and its pull request description records how each was settled. A pull request merges into `main` only after CI passes. This README is pull request 4.

The mentor, the builders and the reviewer were Claude Code sessions. Marty Bonacci made each ruling recorded under Decisions, set up branch protection, and reviewed and merged each pull request. The mentor wrote each builder's brief and checked its work. A separate reviewer session read each diff without having seen it written.
