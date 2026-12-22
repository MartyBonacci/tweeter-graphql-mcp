# Spec: Add a GraphQL API and an MCP server to Tweeter

Repo: `MartyBonacci/tweeter-graphql-mcp` (public copy of `tweeter-abq-2`, history preserved)
Delivery: four pull requests, CI green before each merge

> **Changed by D25 and D26 (2026-12-21):** six in the end. Pull request 5 added one item to the README, and pull request 6 ticked the list under "Done when". See "Decisions".

## Stopping rule

There is no time limit. Work until every item under "Done when" is checked. If something blocks progress, stop and say exactly what is blocking and what decision is needed. Do not stop because a session has run long, and do not mark an item done that has not been verified.

## Before writing code

Read `CLAUDE.md`, `README.md`, `openapi.yaml`, everything under `app/services/`, and this spec. Then report, without changing any files:

1. What is being built, in your own words.
2. Open questions and anything in this spec that conflicts with the codebase.
3. Assumptions you would otherwise make silently, such as which GraphQL library and how the MCP server identifies its user.
4. Risks, and the files each work stream will touch, including where two streams touch the same file.
5. A plan that follows the build order below.

Wait for answers. Record each decision in a "Decisions" section at the end of this file before starting.

## Build order

1. **Foundation (one branch, PR 1):** shared contracts, Vitest setup, test database setup, lint, and the CI workflow. Merge first. Everything else depends on it.
2. **Two parallel streams, each in its own git worktree and branch, built by separate builders:**
   - **Stream A (PR 2):** GraphQL endpoint, the feed page on GraphQL, parity test, GraphQL end-to-end test.
   - **Stream B (PR 3):** MCP server, adapter tests, MCP end-to-end test.
3. **Integration:** merge one stream, bring the other up to date with main, resolve any conflicts, confirm CI is green, then merge it.
4. **Finish (PR 4):** README sections in a small docs pull request, then the hand checks under "Done when".

A stream changes only the files it owns. Shared files such as `package.json`, the lockfile, and `README.md` are where conflicts are expected. Resolve them in the integration step, not by one stream overwriting the other.

## Why this shape

Tweeter already has a service layer of pure functions in `app/services/*.server.ts`, with a REST API in front of it. This work adds two more front doors to the same services without changing them:

- A GraphQL API, for web and mobile clients.
- An MCP server, so Claude Code or any MCP client can use Tweeter as tools.

> **Changed by D2 (2026-12-20):** one service query is fixed in PR 1, so that `isLiked` is `false` and never null. It is the only change to a service. See "Decisions".

The services are the core. REST, GraphQL, and MCP are thin adapters. No business logic is copied into an adapter.

## Goals

1. A GraphQL endpoint that reads the feed and a profile and posts a tweet.
2. An MCP server that exposes the same three operations as tools.
3. Tests that fail if a service changes its output shape in a way that would break an adapter.
4. CI that runs typecheck, lint, and tests on every pull request.
5. A README section that explains the architecture and how to connect the MCP server to Claude Code.

## Non-goals

- No changes to existing service function behavior or to the REST API.
  - **Exception, D2 (2026-12-20):** the `isLiked` fix. `getFeed` and `getTweetsByUser` return `false` where they returned null, and REST therefore does too. See "Decisions".
- No rewrite of the front end. Exactly one page moves to GraphQL (see "One page on GraphQL"). Every other page stays on REST.
- No subscriptions, pagination redesign, or rate limiting.
- No deployment changes required. Local is enough. Deploying to tweeter.dev is optional.

## Operations to expose

| Operation | Service it calls | GraphQL | MCP tool | Auth |
|---|---|---|---|---|
| Read the feed | tweets service | `query feed` | `get_feed` | None |
| Read a profile | profiles service | `query profile(username)` | `get_profile` | None |
| Post a tweet | tweets service | `mutation postTweet(content)` | `post_tweet` | Required |

> **Added by D1 (2026-12-20):** GraphQL also has a read-only `viewer` query that returns the signed-in user, or null. It has no MCP tool. `feed` still needs no auth, and when the request is signed in, `isLiked` is computed for that user. See "Decisions".

Keep the 140-character rule enforced in one place: the existing Zod schema or service. Adapters do not re-implement it.

## Shared contracts

Create one module, for example `app/contracts/`, that exports a Zod schema for each operation's input and output:

- `FeedOutput`, `ProfileInput`, `ProfileOutput`, `PostTweetInput`, `PostTweetOutput`

Rules:

- Reuse existing Zod schemas where they exist. Do not duplicate them.
- Both adapters import these schemas. GraphQL types and MCP tool input schemas are derived from them or checked against them.
- Every adapter response is parsed through the output schema before it is returned.

## GraphQL API

- One endpoint, for example `/api/graphql`, implemented as a React Router resource route.
- Use a well-maintained GraphQL server library that runs inside a standard Request/Response handler. Check its current documentation before writing code.
- Resolvers call service functions directly. No SQL in resolvers.
- Auth: reuse the existing helper that checks the bearer token first and then the cookie session. `postTweet` returns a clear auth error when there is no valid user.
- Errors: validation failures return a readable message and never leak stack traces or SQL.

## One page on GraphQL

Move the feed page, and only the feed page, to the GraphQL API. This shows the full path a user takes: page, GraphQL, service, database.

- The feed page's loader gets its tweets from the `feed` query.
  - **Added by D1 (2026-12-20):** the same request also asks for `viewer`, and the loader redirects to `/signin` when it is null.
- The post-tweet form on that page uses the `postTweet` mutation.
- Keep it in the React Router loader and action. Do not add a client-side GraphQL library.
- The REST endpoints stay in place and keep working. Profiles, likes, and auth pages are untouched.
- The page looks and behaves the same as before.
- Turn on the GraphQL server's built-in browser explorer in development so queries can be tried by hand.

Add one **parity test:** the REST feed endpoint and the GraphQL `feed` query return the same tweets in the same order for the same database state. This proves the page moved without changing behavior, and it is the pattern for moving the next page.

## MCP server

- A separate entry point in the repo, for example `mcp/server.ts`, run with a package script such as `npm run mcp`.
- Use the official MCP TypeScript SDK. Check its current documentation before writing code, since the API has changed over time.
- Transport: stdio, so Claude Code can launch it locally.
- Three tools: `get_feed`, `get_profile`, `post_tweet`. Each has a description written for a model to read and an input schema from the shared contracts.
- Tools call the service layer directly, using `DATABASE_URL` from the environment.
- `post_tweet` acts as one user, identified by a token or user id supplied in an environment variable. Document it in `.env.example`. Never commit a real value.
- Tool results are plain text or JSON a model can read, parsed through the output schema first.

## Tests

Add Vitest. All of these are automated: they run with one command locally and on every pull request in CI. Four kinds of test, each small:

1. **Unit tests** for the shared contract schemas: valid input passes, a 141-character tweet fails.
2. **Adapter tests:** call each GraphQL resolver and each MCP tool handler with the service function replaced by a stub, and assert the result matches the output schema.
3. **Contract tests:** call each real service function against a test database, parse the result with the output schema, and fail if the shape has drifted. These are the tests that catch a core change before it breaks an adapter.
4. **End-to-end tests,** one per front door, with nothing stubbed:
   - GraphQL: send a real HTTP request to the running endpoint against the test database. One query that returns the feed, one unauthenticated mutation that is refused.
   - MCP: start the server as a child process, connect to it with an MCP client over stdio, list the tools, and call `get_feed`.
   These catch wiring mistakes the other tests cannot see, such as a route that was never registered or a server that fails to start.

Optional, about ten minutes: one **property-based test** with fast-check on the tweet length rule. Any string of 1 to 140 characters is accepted, and any longer string is rejected.

Keep the suite small and readable: roughly 15 to 25 tests in total. Every test name states a behavior in plain words. A demo with hundreds of generated tests is harder to trust, not easier.

Verify the tests can fail: break one service return value on purpose, confirm a contract test fails, then restore it. Record that check in the pull request description.

Out of scope: browser tests with Playwright and mutation testing.

## CI

Add a GitHub Actions workflow that runs on pull requests and on pushes to main:

- install
- typecheck
- lint, if a lint script exists, otherwise add a minimal ESLint setup
- unit and adapter tests
- contract tests and end-to-end tests against a Postgres service container, with the migration applied

## Pull requests

- Branches: `feature/contracts-and-ci`, `feature/graphql`, `feature/mcp-server`, `feature/readme-docs`.
- Each pull request is small enough to review in ten minutes and has a description covering: what was added, how to try it, and what was verified.
- PR 1's description includes the result of the deliberate-break check once contract tests exist. If they land in a later PR, record it there.
- The second stream to merge records in its description which files conflicted with main and how each conflict was resolved.
- Main is protected: a pull request merges only after CI passes.

## README additions

- A short architecture section with a diagram in text: services at the center, REST, GraphQL, and MCP around them.
- How to run a GraphQL query with curl.
- How to add the MCP server to Claude Code, and three example prompts to try.
- An honest note on scope: a small demonstration, with what would be needed for production (auth per user, rate limits, pagination, monitoring).
- A short "How this was built" section: spec first, a review of the spec before any code, a shared foundation, two streams built in parallel in separate git worktrees, and integration through pull requests with CI as the gate.

## Done when

- [x] A curl GraphQL query returns the feed.
- [x] An authenticated GraphQL mutation posts a tweet, and an unauthenticated one is refused.
- [x] The feed page loads and posts through GraphQL, and looks the same as before.
- [x] The parity test passes: REST and GraphQL return the same feed.
- [x] Claude Code, connected to the MCP server, can show the latest tweets and post one.
- [x] A 141-character tweet is rejected through both GraphQL and MCP with the same message.
- [x] Breaking a service's output shape fails a contract test.
- [x] The two end-to-end tests pass: a real HTTP GraphQL request, and a real MCP client calling a tool.
- [x] CI is green on every pull request.

> **Checked on 2026-12-21 (D26).** The mentor ran every line but the fifth on `main` at `4420ff7`, in a fresh checkout against a local database. Marty ran the fifth himself: `claude mcp add`, then the three prompts from the README.

## Decisions

Record each decision from the pre-build review here, with the date and the reason.

Where a decision below differs from the text above, the decision governs. The body lines that D1 and D2 change are annotated in place, as Marty asked on 2026-12-20.

### Pre-build review, 2026-12-20

The review read `CLAUDE.md`, `README.md`, `openapi.yaml`, everything under `app/`, the migration and `.specswarm/`. It changed no file in the repo. Every line marked "Measured" was checked that day on a scratch copy of `main` at `aacfe78` and a throwaway Postgres 18.

Baseline, measured: `npm ci`, `npm run typecheck` and `npm run build` all pass on `main`. The migration applies to a plain Postgres 18. It cannot be run twice: the second run fails because the tables exist.

### Rulings by Marty

Asked and answered on 2026-12-20. Where Marty wrote his own words, they are quoted.

#### D1. The feed is public, and GraphQL gains a `viewer` query

- **Ruling:** Marty chose "Public feed + viewer query".
- **What it means:** `feed` answers anyone. When the request carries a valid cookie or bearer token, `isLiked` reflects that user. A read-only `viewer` query returns the signed-in user, or null. The feed page's loader asks for `viewer` and `feed` in one GraphQL request and redirects to `/signin` when `viewer` is null. `viewer` is GraphQL only, with no MCP tool. It is a fourth GraphQL field beside the three in "Operations to expose".
- **Reason:** the spec says the feed needs no auth, but `getFeed` takes a user id, REST refuses the feed without sign-in, and the page needs the signed-in user for the redirect, the Delete button and the like state.

#### D2. Fix the `isLiked` query in the service

- **Ruling:** Marty chose "Fix the query".
- **What it means:** `getFeed` and `getTweetsByUser` return `false` for `isLiked`, never null. It is a one-line change in each query and its own commit in PR 1. The contract says boolean, and GraphQL says `Boolean!`. This is a deliberate exception to the non-goal "No changes to existing service function behavior or to the REST API": REST now returns `false` where it returned `null`.
- **Reason:** Measured: both queries return NULL for every tweet that has no likes, while `TweetRecord` and `openapi.yaml` say boolean. A strict contract test fails on it. The page treats null and false alike, so nothing visible changes.
- **Added by Marty, 2026-12-20:** "Add a regression test with the isLiked fix." The tests go in the same commit as the fix, and they are seen to fail before it.

#### D3. No email through the new doors

- **Ruling:** Marty chose "Leave email out".
- **What it means:** `ProfileOutput` is `username`, `bio`, `avatarUrl`, `createdAt` (D10 removed `id` the same day). The service still returns email, and the contract drops it. REST is not changed and still serves email on its public profile endpoint. The README's production note says so.
- **Reason:** `profile` and `get_profile` need no auth, so anything in the contract is readable by anyone.

#### D4. The MCP server identifies its user by a token, and the token is optional

- **Ruling:** Marty chose "Token, optional".
- **What it means:** `TWEETER_MCP_TOKEN` holds the token that signin returns, the same value REST and GraphQL accept as a bearer token. Today that is the profile id. It is checked when `post_tweet` is called. When it is missing or unknown, `post_tweet` answers with the same auth error message as GraphQL's `postTweet`. `get_feed` and `get_profile` work without it. When it is set and valid, `get_feed` computes `isLiked` for that user. PR 1 adds one small export so a process can check a token without loading the cookie-session module, which needs `SESSION_SECRET`. `.env.example` documents the variable with a placeholder.
- **Reason:** one way to say who the user is across all three doors. When tokens become real, the MCP server follows without a change of its own.

#### D5. Database SSL: an opt-out variable, with a guard

- **Ruling, in Marty's words:** "option 1, the opt-out variable." His reasons: "It fails safe. Encryption stays on unless someone deliberately turns it off." "Production does not change. Only test and CI environments set the variable." "It is the smallest change. One condition in one file."
- **Two additions, in Marty's words:**
  - "Guard the variable. Have the app refuse to start if DATABASE_SSL=disable is set while NODE_ENV is production. Then the test setting can never weaken a real deployment."
  - "Keep tests away from your Neon database. Tests that reset data should read a separate test URL, and the test setup should refuse to run unless that URL points at a local or CI database. Your new Neon database is for running the app by hand."
- **What it means:** in `app/utils/db.server.ts`, `ssl` stays `"require"` unless `DATABASE_SSL=disable`. With `DATABASE_SSL=disable` and `NODE_ENV=production`, the app throws at startup. Tests read their own variable for the test database, never `DATABASE_URL` from `.env`, and the setup stops before any reset unless the host is local.
- **Reason:** Measured: with `ssl: "require"` hard-coded, the app cannot connect to a local Postgres, and `?sslmode=disable` in the URL does not override it. Contract and end-to-end tests need a local database, and so does CI.
- **Mentor's note, not Marty's words:** Measured: `react-router-serve` sets `NODE_ENV` to `production` when it is unset. An end-to-end test that starts the built app against the test database must set `NODE_ENV=test` itself. Otherwise the guard stops the server, as it should.

#### D6. Four pull requests, and rule files travel with the code

- **Ruling, in Marty's words:** "Rule files change in the same pull request as the code that depends on the change. PR 2 moves the feed page to GraphQL, so PR 2 also updates the "pages call REST only" rule in CLAUDE.md and the matching .specswarm rule files. The README sections go in a fourth small docs pull request after integration. Update the spec to say four pull requests and record this in Decisions."
- **What it means:** the spec's Delivery line, Build order step 4 and branch list now say four. PR 4 is `feature/readme-docs`: the README sections, after integration. Streams do not touch `README.md`.
- **Reason:** the spec said "three pull requests" and also put the README step after both streams were merged. The older rule files (`CLAUDE.md`, `.specswarm/constitution.md`, `.specswarm/quality-standards.md`) say that every page calls REST only.
- **Mentor's reading, not Marty's words:** by the same rule, PR 1 updates the rule files for what it adds (test, lint and CI commands and tools) and PR 3 for the MCP server. `CLAUDE.md` and `.specswarm/tech-stack.md` are then shared files. A conflict there is settled at integration, like `package.json`.

#### D7. Hand checks use a local Docker database

- **Ruling:** Marty chose "Local Docker database".
- **What it means:** the hand checks under "Done when" run against a local database, with a demo user signed up through the REST API. The Neon database in `.env` is never used by the mentor or by a builder. Marty uses it when he runs the app by hand.
- **Reason:** the hand checks post real tweets, and `.env` points at Neon.

#### D8. Marty sets branch protection himself

- **Ruling:** Marty chose "You set it yourself".
- **What it means:** once PR 1's CI has run, the mentor tells Marty the exact name of the check. Marty sets the protection in GitHub's settings before he merges PR 1.
- **Reason:** Measured: `main` has no protection and no rulesets. It is a repository setting, outside the code.

#### D9. Marty writes the three MCP tool descriptions

- **Ruling, in Marty's words (2026-12-20):** "Leave the three MCP tool descriptions open for me to write."
- **What it means:** the MCP stream builds `get_feed`, `get_profile` and `post_tweet` with a clearly marked placeholder where each description goes. The builder does not write the descriptions.
- **Reason:** the spec asks for "a description written for a model to read". The wording decides when and how a model reaches for each tool.
- **Mentor's note, not Marty's words:** PR 3 is not ready to merge while a placeholder remains. Marty gives the words and a builder commits them, or he edits the file himself.
- **Replaced by D15 the same day:** Marty gave the three descriptions before the MCP builder started, so there are no placeholders.

#### D10. The new doors show usernames, not profile ids

- **Ruling, in Marty's words (2026-12-20):** "Before the contracts freeze, can the feed, profile, and viewer outputs drop profile ids and use usernames? If nothing on the feed page needs the id, remove it."
- **What it means:** `FeedOutput` has no `profileId`, and `ProfileOutput` and `ViewerOutput` have no `id`. A tweet keeps its own `id`. This changes the field lists in D3 above and in R1 of the contracts.
- **Added by Marty, 2026-12-20:** "drop profileId from PostTweetOutput too, unless something needs it, and assert its absence like the others. Then no output of the new contracts carries a profile id." Nothing needs it: the feed page's action only redirects after posting. `PostTweetOutput` is `id`, `content`, `createdAt`.
- **Reason:** Measured: no page uses a profile id. The feed page, the profile page and `TweetCard` use the tweet's `id` and the author's `username` only. A bearer token is the profile id (see D12), so a profile id in a public answer is a credential.

#### D11. The two shared messages stay as written

- **Ruling, in Marty's words (2026-12-20):** "keep both messages."
- **What it means:** "You must be signed in to post a tweet." and "Something went wrong. Please try again." Both doors say them word for word.

#### D12. The token weakness is accepted for the demo only

- **Ruling, in Marty's words (2026-12-20):** "accepted for the demo, never deployed as it stands."
- **What it means:** the bearer token is the profile id. REST still returns profile ids, so anyone who can read them can post as that user. This work does not fix it. The README's production note in PR 4 says so plainly, and nothing from this work is deployed until tokens are real.
- **Reason:** it was true of REST before this work, and fixing it is outside the spec.

#### D13. The quality standards follow the spec

- **Ruling, in Marty's words (2026-12-20):** "replace those lines with the spec's standards, with a dated note, in PR 1."
- **What it means:** in `.specswarm/quality-standards.md`, the 90% coverage lines and the Playwright line give way to what this spec says under "Tests": a small suite of about 15 to 25 tests in Vitest, four kinds of test, end-to-end over HTTP and MCP stdio, no browser tests and no coverage gate. A dated note says when and why.

#### D14. PR 1 also proves REST auth with a test, and main is protected

- **Ruling, in Marty's words (2026-12-20):** "add an automated test that REST returns 200 with a valid token and 401 with a wrong or missing one." "Main is now protected: a pull request and the ci check are required, and branches must be up to date before merging."
- **What it means:** one more test in PR 1. D8 is done: Marty set the protection himself. A branch must contain the tip of `main` before it can merge.

#### D15. Marty wrote the three MCP tool descriptions

- **Ruling (2026-12-20):** Marty gave the descriptions himself: "For the MCP stream, do not use placeholders. Here are the three tool descriptions. Put them in the MCP brief as written." This replaces the placeholders of D9.
- **The descriptions, as they stand after D16 and D17:**
  - `get_feed`: Returns up to 50 of the most recent tweets, newest first. Use it when the user asks what has been posted lately. Takes no input. Each tweet has id, content, createdAt, username, avatarUrl, likeCount, and isLiked. isLiked says whether the configured account has liked the tweet, and is false when no token is set. No token needed.
  - `get_profile`: Returns one user's public profile by username: username, bio, avatarUrl, and createdAt. Use it when the user asks about a specific person. If no user has that username, it returns a not-found message instead of a profile. A username is 3 to 20 letters, digits, or underscores. No token needed.
  - `post_tweet`: Publishes a new public tweet as the configured account. Use it only when the user explicitly asks to post, and post the text they approved. Content must be 1 to 140 characters. Longer text is rejected, not shortened. Returns the new tweet's id, content, and createdAt. Requires the server to be started with TWEETER_MCP_TOKEN. Without it, the call fails with "You must be signed in to post a tweet." Tweets cannot be edited or deleted through this server.
- **Checked against the merged code** before the MCP builder was dispatched, as Marty asked: the feed order, the field names, what `isLiked` means with and without a token, and the wording of the auth error all match. Two claims did not match, and Marty ruled on each (D16, D17). His rule: "Do not change code to match a description, or a description to match code, without asking me. I decide which one is right."
- **Not built yet is a requirement:** Marty: "Where a description states behavior that is not built yet, such as the not-found result for an unknown username, treat the description as the requirement for the builder."

#### D16. The feed has no limit parameter in this work

- **Ruling, in Marty's words (2026-12-20):** "Option 4. Drop count." "Record this as a decision: the feed has no limit parameter in this work, and a limit is listed in the README under what production would need."
- **What it means:** Marty's first `get_feed` description offered a count from 1 to 20. Measured: nothing in the merged code takes a count; the feed service is fixed at 50 and the contracts have no feed input. He replaced the description with the one in D15. `get_feed` takes no input, GraphQL's `feed` takes no argument, and the contracts and the service are unchanged. The README's production note in PR 4 lists a feed limit.

#### D17. The get_profile description states the username rule

- **Ruling (2026-12-20):** Marty chose "Add the rule to the description". One sentence is added before "No token needed.": "A username is 3 to 20 letters, digits, or underscores."
- **What it means:** a name that breaks the rule gets a validation error that names the rule. A well-formed name that no user has gets the not-found message.
- **Reason:** Measured: the frozen `ProfileInput` rejects such a name before any lookup, and the description did not say so.
- **Mentor's note, not Marty's words:** in the same reply, under D16, Marty also wrote "The other two descriptions stay as written." The mentor read that as being about the count, and applied his separate answer on this question.
- **Confirmed by Marty, 2026-12-20:** "Keep the added username sentence in get_profile."

#### D18. A test ties each description to its input schema

- **Ruling, in Marty's words (2026-12-20):** "Also have the MCP builder add a test that fails if a tool's description and its input schema disagree on a limit, such as the 140-character rule or the count range."
- **What it means:** one test in the MCP stream. Every limit in a tool's input schema is stated in its description, and every range a description states is a limit in that schema. With D16 there is no count range; the limits are 1 to 140 and 3 to 20.
- **Mentor's addition, not Marty's words:** the "up to 50" in `get_feed` is a limit of the service, not of an input schema. The end-to-end test seeds more tweets than that and checks that the tool returns exactly the number its description states.

#### D19. The not-found wording stays

- **Ruling, in Marty's words (2026-12-20):** "Keep the not-found wording."
- **What it means:** `get_profile` answers a well-formed username that nobody has with `No user has the username "<username>".`, as a normal result and not an error.

#### D20. Postgres notices go to stderr

- **Ruling, in Marty's words (2026-12-20):** "Fix the Postgres notices in PR 3. Send them to stderr, do not discard them. Record it as a decision, since the file is outside the stream's fence."
- **What it means:** the shared database client in `app/utils/db.server.ts` writes every Postgres notice to stderr. This is the one change PR 3 makes outside `mcp/` and its tests. It applies to the web app as well, whose notices move from stdout to stderr. A test holds it in place.
- **Reason:** found by the reviewer of the MCP run: the client printed notices to stdout, and the MCP server's stdout carries the protocol and nothing else. A stray line there reaches the MCP client as a broken message.

#### D21. Merge order for the two streams

- **Ruling, in Marty's words (2026-12-20):** "I will merge PR 2 first, then you update PR 3 against main and record each conflict in its description. Before I merge PR 2 I need the before-and-after screenshots of the feed page."
- **What it means:** GraphQL merges first. The MCP branch then takes in `main`, and its pull request description lists every file that conflicted and how each conflict was settled, as "Pull requests" above requires.

#### D22. PR 4: what the README's production note names, and two fixes to CLAUDE.md

- **Ruling, in Marty's words (2026-12-21):** "Start PR 4, the README. Fix the two CLAUDE.md notes there." "In the honest production note, name these three, in this order: 1. The bearer token is the profile id (D12). Never deployed as it stands. 2. The GraphQL feed is public while the REST feed requires sign-in (D1). 3. The feed has no limit input, fixed at 50 (D16)."
- **What it means:** the README's note on scope opens with those three, in that order. After them come the items earlier decisions and "README additions" already require: REST's public profile endpoint still returns each user's email (D3), and rate limits, pagination and monitoring.
- **The two CLAUDE.md notes** came from the reviewer of the integration run. The end-to-end paragraph described only the tests that build the app and use `fetch`, though the MCP test over stdio sits in the same folder. And "The internal API has two doors" stood near an MCP section that calls itself a front door too. Pages have two doors to call, REST and GraphQL; the services have three, with MCP.
- **Mentor's note, not Marty's words:** PR 4 also corrects every README statement that this work made false, such as the feed page's loader shown calling REST. A claim that was already wrong before this work is corrected only where it contradicts a new section (the feed is called "paginated"). The rest are listed for Marty and left alone.

#### D23. Three more changes to PR 4: who built it, where it started, and three stale README items

- **Ruling, in Marty's words (2026-12-21):** "D-6: yes. In "How this was built", add: "The mentor, the builders and the reviewer were Claude Code sessions. Marty Bonacci made each ruling recorded under Decisions, set up branch protection, and reviewed and merged each pull request.""
- **Ruling, in Marty's words (2026-12-21):** "At the top of "How this was built", add: "This repo starts from tweeter-abq-2 (https://github.com/MartyBonacci/tweeter-abq-2), built live at the first Claude Code ABQ meetup. The GraphQL API, the MCP server, the contracts, the tests and CI were added here.""
- **Ruling, in Marty's words (2026-12-21):** "Fix the three stale items you left alone: remove Flowbite and Remix hook forms from the tech stack, make the Programmatic Routes sample match app/routes.ts, and correct the project tree (uploadAvatar is in utils/cloudinary.server.ts; add getUserById and getTweetsByUser)." "Check every changed sentence against the code".
- **What it means:** both sentences go into the README word for word. The three items D22 had left alone are now corrected. This replaces the "Left alone" line under the mentor's defaults.
- **Checked before the builder started:** `tweeter-abq-2` is a public repository, and this repo's history contains its commits up to `294a88f`. Pull requests 1, 2 and 3 were each merged by Marty's account. The ruleset `protect-main` is active. Neither Flowbite nor a hook-forms package is in `package.json`.
- **Mentor's note, not Marty's words:** once the sample shows the real `app/routes.ts`, three sentences of the README that say `RouteConfig[]` contradict it, because the file says `satisfies RouteConfig`. They are corrected in the README by the rule of D22. `CLAUDE.md` and the `.specswarm` files make the same claims about `RouteConfig[]`, Flowbite and Remix Hook Forms. Those are left as they are, for Marty to decide.

#### D24. The last change to PR 4

- **Ruling, in Marty's words (2026-12-21):** "D-8: fix it. Replace the line with: "Zod validation at the API. Pages pass form fields on unchecked; REST checks every JSON body it reads, and GraphQL and MCP check every argument against the shared contracts.""
- **Ruling, in Marty's words (2026-12-21):** "D-7: fix the same stale claims in CLAUDE.md and the .specswarm files (RouteConfig[], Flowbite, Remix Hook Forms)."
- **Ruling, in Marty's words (2026-12-21):** "Wording gap: after my "who built it" sentence, add: "The mentor wrote each builder's brief and checked its work. A separate reviewer session read each diff without having seen it written.""
- **Ruling, in Marty's words (2026-12-21):** "This is the last change to PR 4. Anything else you find, list it and leave it."
- **Checked before the builder started:** no page or component imports the Zod schemas in `app/utils/validation.ts`; pages pass form fields to the API as they are. The four REST routes that read a JSON body each check it with Zod.
- **One clause was not yet true, and the mentor made it true:** "A separate reviewer session read each diff". The reviewer had read the diff of every builder run but one. On 2026-12-20 the login expired during the first GraphQL run, and its reviewer could not start. That diff (`8f7abc2..54a4afa`: the endpoint, the schema check, the end-to-end and parity tests) merged with PR 2 on the mentor's reading and on CI. On 2026-12-21 the mentor ran the dispatcher's own prepared review on it. The reviewer found no defect in the resolvers, the error masking, the output parsing or the schema. It raised one low point, which is listed for Marty and left alone: the GraphQL endpoint sets no CORS option of its own.

#### D25. PR 5: the production note names the default CORS

- **Ruling, in Marty's words (2026-12-21):** "Open PR 5, README only: add one item to the production note. "The GraphQL endpoint uses the library's default CORS, which echoes any origin and allows credentials. The session cookie is SameSite=Lax, which blocks the cross-site case today. Production would allow named origins only." Nothing else in PR 5."
- **What it means:** the item is number 8 of the README's note on scope. The endpoint's behaviour is described, not changed. Because PR 5 was the README only, this entry arrives with PR 6.
- **Reason:** found by the late review recorded under D24, then measured: a request carrying `Origin: https://evil.example` came back with that origin allowed, with credentials.

#### D26. Every line under "Done when" is checked

- **Ruling, in Marty's words (2026-12-21):** "Run the hand checks on main and report each line. Skip "claude mcp add" and the three prompts. I will run those myself." Then, the same day: "The MCP line is checked. I ran claude mcp add and the three prompts myself: feed, profile, and post all worked. Open the last pull request."
- **What the mentor checked, on `main` at `4420ff7`:**
  - A fresh `npm ci`, then typecheck, lint and build exit 0, and 32 of 32 tests pass. Those include the parity test and the two end-to-end tests.
  - By hand against the built app: a curl feed query with no credentials answered; a mutation with a bearer token posted a tweet; one without was refused with "You must be signed in to post a tweet." and wrote no row.
  - The feed page answered 200 with the session cookie and redirected to `/signin` without it; posting through its form redirected to `/feed` and the tweet appeared. Screenshots of the page on `main` before PR 2 and on `4420ff7`, with the same data and session, were pixel-identical at desktop and mobile sizes.
  - A 141-character tweet through GraphQL answered exactly "Tweet must be 140 characters or less", and the MCP error text contained the same sentence.
  - With `like_count` renamed in a scratch copy, the feed contract test failed on `likeCount`.
  - Pull requests 1 to 4 each merged with `ci` passing, and all 19 CI runs to that point succeeded.
- **What Marty checked:** Claude Code connected to the MCP server showed the latest tweets, looked up a profile and posted a tweet.
- **Known and not fixed when this was written:** under `npm run dev` the dev server logs `Could not resolve "@node-rs/argon2-wasm32-wasi"`. It came in with PR 1, when `app/root.tsx` began to reach the auth service, which imports the password-hashing library. The built app is not affected, and no test or CI step starts the dev server. Marty has not yet ruled on a fix.

### Mentor's technical defaults

Marty has not ruled on these. They were listed in the review. He can overturn any of them.

- **GraphQL server:** GraphQL Yoga 6 with `graphql` 17. The schema is written as SDL, and a test checks its fields against the contracts. The built-in explorer is on in development only.
- **MCP SDK:** `@modelcontextprotocol/sdk` 1.x over stdio. Zod does not change. Measured: installing the SDK (1.32.3) leaves `package.json` at `zod ^3.24.1` and the lockfile at 3.25.76, with one copy of Zod in the tree. The SDK accepts the app's own schemas as tool input schemas.
- **`profile`:** returns the profile only, without tweets, and null when no such user exists. `get_profile` says so in plain words.
- **`postTweet`:** returns the created tweet as `id`, `content`, `createdAt`. That is the shape `openapi.yaml` calls `NewTweet`, without `profileId` (D10).
- **Dates:** `createdAt` is an ISO 8601 string in both doors.
- **The 140 rule:** `tweetSchema` in `app/utils/validation.ts`, reused as `PostTweetInput`. It counts JavaScript string length. Measured: 71 emoji have length 142 and are refused, while Postgres counts 71. This is not changed.
- **"The same message":** the schema's own sentence, "Tweet must be 140 characters or less", appears word for word in the error from both doors. Measured with SDK 1.32.3: a 141-character tool call is refused with that sentence inside the error text.
- **Unexpected errors:** both doors answer with a generic message. Measured: a raw Postgres error includes the failing row and the constraint name.
- **Tests:** the optional fast-check test is included in PR 1. Budget: 14 tests in PR 1, 10 in the GraphQL stream, 8 in the MCP stream (7, and one for D20), 32 in all. That is above the "roughly 15 to 25" in "Tests": Marty added tests in D2, D5, D14 and D18, and each door has a test that an unexpected error leaks nothing. PR 1 grew by the `isLiked` regression tests and by tests for the two safety rules in D5. Contract tests are in PR 1, so PR 1's description records the deliberate-break check.
- **Foundation in two builder runs** on the same branch: first the test setup with D5 and D2, then the contracts, lint, CI and the pull request.
- **End-to-end:** the GraphQL and parity tests run against the built app, served on a free port.
- **Test database:** Postgres in Docker, in its own container on its own port, with one database per tree. On Marty's machine port 5433 belongs to another project.
- **Dependencies:** each stream adds its own. The lockfile conflict is settled at integration by regenerating the lockfile.
- **Contracts:** `app/contracts/` is frozen after PR 1. A stream that needs a change stops and says so, and the change goes through `main`.
- **Trees:** every builder works in a worktree, the foundation builder too, with an `.env` that holds local URLs only. No builder works in the main tree, whose `.env` reaches Neon.
- **CI:** Node 24.
- **This file:** it is committed, with these decisions, as the first commit of PR 1.
- **Left alone:** nothing that D22 to D24 named. What the last run found beyond them is listed in pull request 4's description, as Marty asked.
