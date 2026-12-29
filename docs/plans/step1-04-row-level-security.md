# Step 1 item 4: row level security

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

RLS PLAN (read-only; from reading code, nothing run). Root: D:\global product\apps\api
Facts: 218 models. 195 have organizationId (uuid; optional on Role, AuditLog, Session, SystemEmail). No RLS today. PrismaService is a bare PrismaClient. About 124 interactive and 12 array $transaction calls, plus many raw statements.
APPROACH: org id in AsyncLocalStorage, applied with transaction-local set_config('app.org_id', id, true). About 1,650 Prisma call sites stay unchanged.
- Each single operation: Prisma $extends $allOperations (covers raw) returns $transaction([set_config, query]).
- Interactive $transaction: override it on the base (unextended) client, set_config as the first statement, keep the options. this.prisma.x inside a callback stays a separate scoped operation, as today. Rewrite the 12 array calls as callbacks.
- Missing context throws, so a job cannot silently process nothing.
- Rejected: session SET (leaks across pooled connections); one transaction per request (holds connections during AI/mail/webhook calls, and one caught SQL error aborts everything).
REQUEST CONTEXT: a middleware opens a mutable store with als.run; JwtAuthGuard sets orgId from the verified JWT before its membership query (API keys: look up by hash on the system client, then set). TenantContext.run(orgId, async () => await ...). The await matters: Prisma promises are lazy and would otherwise run outside the context.
ROLES (no passwords in migrations)
- owner: today's role, used only for migrations (DIRECT_URL), seed and backup. Use ENABLE, not FORCE, so migrations and pg_dump keep working.
- gm_app: not owner, no superuser, no BYPASSRLS; DML grants plus ALTER DEFAULT PRIVILEGES. APP_DATABASE_URL (pooled).
- gm_system: own "USING (true)" policy on each table (no BYPASSRLS attribute, which managed hosts may refuse to grant). SYSTEM_DATABASE_URL, injected only as SystemPrisma.
- Neon: create both by SQL; console-created roles are neon_superuser and bypass RLS. Local "gm" is a superuser, so tests as gm prove nothing. At startup, refuse RLS_MODE=on if the app role is superuser, BYPASSRLS or table owner.
POLICIES
- Standard: USING and WITH CHECK "organizationId" = (select nullif(current_setting('app.org_id', true), '')::uuid).
- Organization: id = current org. Role: null-org rows readable, not writable. RolePermission: via Role.
- 17 child tables without organizationId (books/inventory/quote/note lines, proj members/comments/dependencies, stock-take lines, compliance versions/acks/updates, purchase request lines, creator_members, chat_reads): EXISTS on the parent; check parent FK indexes. No new columns or backfill.
- Global, no tenant policy: users, email_tokens (app role still needs access), products, permissions (read-only for gm_app).
CROSS-TENANT PATHS (SystemPrisma only to find the row and its org, then TenantContext.run)
- Auth: register, login, refresh, verify, forgot/reset, invite accept, SSO start/callback, /auth/me and org switching (memberships span orgs), session and API-key lookup.
- Public: billing portal, bookings, marketing page, open/click tracking, unsubscribe, shop/order routes, creator, CSAT, desk inbound/widget/chat, forms, project portal, help/careers, quote/file links, offers, sign, surveys.
- Boot and ops: CatalogService global upserts, health, seed.ts, scripts/load-test.mjs, test mailbox.
- Jobs: every runDue/retryDue/accrueDue (billing, recurring, campaigns, journeys, analytics, desk watch and autoclose, reorder, leave, mail) lists id+org as system and handles each item in tenant context. flows.purgeRuns stays system.
- Outbox and flows.runOne: system peeks an id and org; a tenant transaction re-selects it FOR UPDATE SKIP LOCKED, then handles and marks it atomically. Outbox failure-path writes run in that tenant. Webhooks and mail claim as system and deliver per org (null-org SystemEmail stays system).
- platform/serverless.ts and cron.ts must never inherit a request's org. releaseObjects (common/storage-refs.ts) deletes files when counts are 0, so a wrong org context there destroys data; test it.
MIGRATION: 20270111120000_rls (later than newest 20270110120000_gap_bookings_chat_surveys). Generate the SQL once, hand-review, commit; additive only. Role creation in DO blocks tolerant of "already exists" (roles are cluster-wide, test databases run in parallel).
TESTS (new test/rls.e2e-spec.ts)
- Catalog guard: every table has RLS plus policy or is on an explicit global list, so new models from parallel Step 1 work fail until covered.
- Assert current_user is gm_app and cannot bypass. Seed two orgs; as A run unfiltered findMany/raw SELECT on every table: zero B rows. Update/delete of a B id affects nothing; insert with B's org fails; no context throws.
- Concurrency: interleaved A/B calls on a connection_limit=1 pool show no leakage.
- Jobs: /cron/tick with due work in two orgs processes both, each only its own.
- Run the whole API and browser suites as gm_app. Keep DATABASE_URL = owner in tests so existing raw PrismaClient fixtures need no edits; test/global-setup.ts sets role passwords, setup-env.ts sets the two new URLs.
ROLLOUT
1. Context, two clients, job/public refactor; RLS_MODE=off. Suite green.
2. Migration (inert while the app still connects as owner).
3. RLS_MODE=on in tests; fix failures; load-test before/after.
4. Neon branch or staging with the new roles. 5. Production by env vars; rollback is switching back to the owner URL.
RISKS
- Latency: each operation becomes about 4 round trips instead of 1, and Promise.all opens several transactions. Measure on Neon; wrap hot reads in one scoped transaction. Watch pool exhaustion and the 5 s transaction timeout.
- FK and unique checks bypass RLS: a row in A can still reference a B parent on standard tables. Composite FKs would be a later step.
- Does not stop SQL injection (it can call set_config) or app-level cross-user errors; users table stays app-protected.
- Relations filtered by RLS can turn existing bad data into Prisma "required relation is null" errors; check for cross-org references first.
- With many agents editing services at once, land PrismaService/TenantContext first and require new jobs/public routes to use them.
OWNER DECISIONS: (1) approve creating two database roles and new secrets on the live host; (2) which hosting is production (Neon/Vercel or Render; on Render confirm the DB user can CREATE ROLE, else create roles by hand before migrating); (3) acceptable latency increase; (4) whether a staging Neon branch may be used; (5) when to flip production; (6) later: composite tenant FKs and RLS on users.
Critical files (under D:\global product\apps\api):
- src\prisma\prisma.service.ts
- src\common\guards.ts
- src\integration\outbox.service.ts (same pattern for src\automation\flow.ts)
- prisma\migrations\20270111120000_rls\migration.sql (new)
- test\global-setup.ts (with test\setup-env.ts and new test\rls.e2e-spec.ts)
