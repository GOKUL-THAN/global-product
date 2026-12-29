# Step 1 item 11: platform api

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

PLAN: Platform API (MASTER_PROMPT.md:133, PROGRESS.md:60). Root D:\global product; paths below are under apps\api unless noted. Read-only exploration; no tests run.
EXISTS
- Keys: `gmk_` bearer, SHA-256 hashed, scoped, expiring. Act as creator, product routes only, no admin/ai scopes (src/common/guards.ts, src/admin/admin.service.ts).
- Guards: Throttler (per IP, 100/min, in memory) then JwtAuth then Permissions (src/app.module.ts). Key path skips requireMfa.
- Swagger: /docs, bearer only, no response schemas (no plugin or @ApiProperty), setup in src/setup.ts. No versioning, cursors or idempotency.
- Lists: offset `page/pageSize/total` in places (crm.service list, books, admin); others use fixed `take`. About 334 GET and 316 POST decorators.
- Webhooks: HMAC signed, retried, SSRF guarded (src/platform/webhooks.ts). Payloads are thin internal ids (e.g. {leadId}); management needs a signed-in admin.
- Web calls unversioned routes with session JWT (apps/web/src/lib/api.ts). Its login page showed no return-to parameter in a grep.
DESIGN
- Additive only: new explicit `/v1/...` controllers in src/public-api/, reusing services. No enableVersioning, no change to existing routes or shapes.
- First surface: me, contacts, accounts, leads, deals (CRUD); invoices and tickets (read). Each route declares RequireProduct AND RequirePermissions.
- Explicit v1 request and response DTOs (allow-listed fields, so Prisma columns do not leak). Stable errors {error:{code,message,requestId}} via a v1-only filter.
- Paging: `?limit&cursor` returns {data,nextCursor}. Keyset on (createdAt desc,id desc), opaque base64url cursor, no total or custom sort. Combine with AND, since search uses OR.
- Idempotency: optional `Idempotency-Key` on v1 POSTs, unique (org, client, key), request hash, 24h. Replay stored response; different body 422; in flight 409. Keep 4xx except 429; drop on 5xx.
  Not atomic with the business write: a crash leaves 409 until expiry; a 5xx after commit can duplicate. Document both.
- OAuth: authorization code + mandatory PKCE S256, exact redirect URIs, 60s single-use codes, opaque hashed `gmo_` access and rotating `gmr_` refresh tokens (reuse revokes grant). No implicit or password grant.
  Effective rights = app scopes, grant scopes and user's current permissions, never admin/ai. Tokens work only on /v1; keys keep working everywhere as today.
  /oauth/token and /oauth/revoke (RFC error shape); consent is a web page apps/web/src/app/oauth/authorize, approved with a session JWT only; block framing.
  Server-side apps only at first (CORS allows only WEB_ORIGIN). Machine-to-machine uses API keys.
- Sandbox: separate Organization with `sandboxOfId`, one per live org, provisioned via CatalogService.provisionOrg plus creator membership, roles, products and seed data. Normal tenant isolation applies.
  Keys made there are `gmk_test_`. Suppress real mail, SSO, billing and AI calls; webhooks still fire. Web org switcher shows it labelled; live org stays the default.
- Rate limit: v1 tracker keyed by token hash, with limit headers. Still per instance on serverless.
MIGRATION (prisma/migrations/20270111120000_platform_v1, must sort after 20270110120000; additive)
- Tables: api_idempotency, oauth_apps, oauth_codes, oauth_grants, oauth_tokens. Column organizations.sandboxOfId (unique, nullable).
- Indexes (organizationId,createdAt,id) on the six paged tables. Add secret tables to SKIP_MODELS (src/platform/workspace.ts); purge expired rows from CronController.
SDK AND DEPENDENCIES
- Emit OpenAPI 3 filtered to /v1 and /oauth from the running app (no separate Nest module, which would duplicate providers). Serve /v1/openapi.json; commit openapi/v1.json; test fails on drift.
- packages/sdk: `openapi-typescript` (dev) generates types, `openapi-fetch` is the runtime; small hand-written layer for auth, PKCE, refresh, pagination iterator, idempotency keys, webhook verify.
- Must build to dist and work from `npm pack` (unlike current source-only packages). No new server dependencies. Publishing to npm is an owner action.
- Public docs: docs/developers/ (quickstart, auth, paging, errors, idempotency, sandbox, webhooks) plus served spec; configurable base URL (web proxy adds /api).
TESTS (test/public-api-*.e2e-spec.ts)
- Cursor: no skip or duplicate with equal timestamps and concurrent inserts; bad cursor 400; tenant and owner scoping.
- Idempotency: replay, mismatch, concurrent pair creates one row. OAuth: PKCE, code reuse, redirect mismatch, rotation reuse, revoke, permission removal, token refused outside /v1.
- Sandbox: no cross-org reads, no mail sent. Spec drift, SDK compile, existing platform-api and full suite (npm run test:parallel), web build and Playwright unchanged.
- Acceptance: examples/outside-app (outside workspaces, installs the tarball) does OAuth, pages, creates idempotently, verifies a webhook. Have someone given only public docs build it.
ORDERED STEPS
1. /v1 skeleton: error filter, request id, DTO conventions, cursor helper, contacts end to end, index migration, spec output. Freeze these conventions before parallel work.
2. Remaining resources (parallel, one owner each; app.module.ts, schema.prisma and shared DTOs need a single integrator).
3. Idempotency and per-key limits. 4. OAuth: guard refactor, endpoints, consent page, app management screen.
5. Sandbox and outbound suppression. 6. SDK and drift check. 7. Docs, sample app, acceptance, PROGRESS.md.
RISKS
- Guard refactor can weaken auth for web and existing keys; keep the JWT path untouched and test first.
- Sandbox mail leak: only some of 18 mail send sites appear to pass organizationId; audit every one, or suppression misses.
- Sandbox orgs may skew billing, usage or platform counts; check those queries. Timed jobs also run for them.
- Services return internal shapes and BigInt paise; DTO mapping must be explicit. v1 becomes a long-term contract.
- Webhook events are few (no contact events; unverified whether imports emit lead.created) and need fetch-by-id in v1.

### Critical Files for Implementation
- D:\global product\apps\api\src\common\guards.ts
- D:\global product\apps\api\src\setup.ts
- D:\global product\apps\api\src\app.module.ts
- D:\global product\apps\api\prisma\schema.prisma
- D:\global product\apps\api\src\crm\crm.service.ts
