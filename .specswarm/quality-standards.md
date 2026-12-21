# Quality Standards

## Project Info

- **Project**: Tweeter
- **Updated**: 2026-02-12
- **Quality Level**: Strict

## Quality Gates

### Thresholds
- **Minimum quality score**: 90/100
- **Test coverage**: no coverage gate (see Testing Requirements)
- **Enforce gates**: true

### Code Quality
- **Cyclomatic complexity threshold**: 10
- **Max file lines**: 300
- **Max function lines**: 50
- **Max function parameters**: 5
- **Loader/action max lines**: ~15 (extract to service if longer)

## Testing Requirements

> **Note, 2026-12-20:** this section, and the coverage line under Thresholds,
> replaced the defaults written by `/specswarm:init` (90% coverage targets,
> Playwright end-to-end tests). The source is the "Tests" section of
> `docs/spec-graphql-mcp.md` (decision D13).

### Suite
- **Size**: a small suite of about 15 to 25 tests in total
- **Framework**: Vitest, for every kind of test
- **Names**: every test name states a behaviour in plain words

### Four kinds of test
- **Unit tests**: the shared contract schemas (valid input passes, a 141-character tweet fails)
- **Adapter tests**: each GraphQL resolver and each MCP tool handler, with the service stubbed, checked against the output schema
- **Contract tests**: each real service against the test database, its result parsed with the output schema
- **End-to-end tests**: one per front door, nothing stubbed: GraphQL over HTTP, and MCP over stdio

### Out of scope
- No browser tests (no Playwright)
- No mutation testing
- No coverage gate

## Performance Budgets

- **Enforce budgets**: true
- **Max bundle size**: 500 KB
- **Max initial load**: 1000 ms
- **Max chunk size**: 200 KB

## Accessibility

- WCAG 2.1 Level AA compliance
- Semantic HTML with proper ARIA attributes
- Forms work without JavaScript (progressive enhancement)

## Code Review

- **Require code review**: true
- **Minimum reviewers**: 1
- **Block merge on failure**: true

## Architecture Compliance

### API-First Validation
- Page routes must NOT import from `app/services/`
- Page routes must NOT import from `app/utils/db.server.ts`
- All data operations must go through the internal API: REST (`/api/v1/*`) or GraphQL (`/api/graphql`)
- API routes and GraphQL resolvers must validate all inputs with Zod before calling services (resolvers use the shared contracts in `app/contracts/`)

### Type Safety
- No `any` types
- Zod schemas as single source of truth for types
- Route types imported from `+types` (run `npx react-router typegen` after route changes)

## Notes

- Quality level: Strict (quality score 90; tests follow the spec, with no coverage gate)
- Created by `/specswarm:init`
- Enforced by `/specswarm:ship` before merge
- Review and adjust these standards as the project matures
