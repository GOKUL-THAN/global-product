# Step 1 item 5: job runner

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

PLAN (read-only, nothing changed, no tests run). Paths below are relative to D:\global product\apps\api\src.
UNSAFE TO RUN TWICE TODAY (every API server starts every timer; `running` flags are per process)
1. Scheduled flows: automation/flow.ts:274-289 reads due flows, updates without a condition, checks PENDING, inserts with a random eventId. Two callers run the flow twice (timer, tick and serverless.ts:15 all reach it).
2. Low-stock reorder: inventory/purchase-requests.ts:85-95, 97-111 reads open lines then creates, with no lock. Duplicate purchase requests and notices (also races the manual button).
3. Webhooks: platform/webhooks.ts:136-139 leases 20 rows for 2 min, then sends them in turn (up to about 10 s each or more). Later rows get re-claimed and POSTed twice.
4. Mail retry: common/mail.service.ts:103 sets the lease from the batch start time. With slow SMTP, later rows get an already expired lease and are sent twice.
5. Recurring documents: books/recurring.ts:97 reverts by id only, and can rewind over another server's later claim. :110-112 creates then issues non-atomically, so a failed issue leaves a draft and the retry creates a second one (even on one server).
6. Failure paths: automation/flow.ts:376 resets a run to PENDING by id only (can re-run one another server finished); integration/outbox.service.ts:86-88 is likewise unconditional; billing/billing.ts:242 can notify twice.
SAFE BY ROW CLAIMS (keep): outbox success path (outbox:65, SKIP LOCKED), flow runs (flow:319), billing invoices (FOR UPDATE + charge row), campaigns start/send, journeys, dashboard schedules, desk alerts/escalation/auto-close, leave accrual (advisory lock), run purge. Some are at-most-once: a crash after the claim loses that email.
NOT JOBS: scan.ts:14 socket timeout; in-memory throttler and analytics cache (per server). Timers: outbox, webhooks, mail, desk, billing, recurring, campaigns, journeys, schedules, reorder, leave (the 11 in platform/cron.ts).
DESIGN
- platform/jobs.ts lists those 11 once {name, intervalMs, run}; platform/job-runner.ts is the only file with timers; services lose onModuleInit timers. cron.ts iterates the same list.
- Lock: a lease row per job (not session advisory locks, unreliable with Prisma pools/poolers). Claim by conditional UPDATE using DB time, 60 s lease, 20 s heartbeat, release only with own token. Set nextRunAt at finish, so a crash is retried when the lease expires.
- A lease alone cannot guarantee "once" (a stalled process can outlive it), so the row-claim fixes above are required. SMTP/webhooks cannot be exactly-once across a crash; say so in docs.
- Retries: on throw, record the failure, back off 30 s doubling (capped at the interval); after 5 in a row mark FAILING but keep scheduling. Existing per-item retries stay.
- JOBS_MODE: inline (default, today's behaviour), off (API when a worker exists), worker. Keep OUTBOX_POLL_MS, BILLING_POLL_MS and test-mode disabling.
- Serverless: /cron/tick ignores nextRunAt but honours the lock (reports "skipped"), same result keys, 500 + failed names, no error text. serverless.ts stays.
- Redis: put acquire/renew/release behind a small interface; Postgres ships. A Redis version (REDIS_URL) is a last, optional step needing a new dependency; row claims stay in Postgres.
MIGRATION prisma/migrations/20270111120000_job_runner (+ schema.prisma)
- job_schedules(name PK, nextRunAt, lockToken, lockedUntil, lastStartedAt, lastFinishedAt, consecutiveFailures, lastError)
- job_failures(id, job, attempt, error, createdAt; index createdAt; prune after 30 days)
- books_recurring_runs(id, organizationId, recurringId, periodDate, documentId; unique(recurringId, periodDate)). Rows for schedules are inserted at boot, skipDuplicates.
WORKER src/worker.ts
- Set JOBS_MODE=worker, loadEnv(), NestFactory.createApplicationContext(AppModule), enableShutdownHooks. Runner timers must not be unref'd there; on shutdown, stop claiming, wait, release before Prisma disconnects.
- Move the BigInt toJSON patch from setup.ts:9 area into common/bigint.ts, imported by both entries; otherwise worker jobs that serialise money throw.
- Scripts start:worker / dev:worker. render.yaml: add a worker service with the same DB, JWT, SMTP and WEB_ORIGIN variables. docker-compose.prod.yml: command node dist/worker.js, healthcheck disabled (Dockerfile probes :4000). No file disk needed.
SCREEN AND PERMISSIONS apps/web/src/app/(app)/admin/jobs/page.tsx + nav entry; API platform/jobs.controller.ts
- "Failed items", organization-scoped: integration events, webhook deliveries, flow runs, emails, billing and recurring lastError. View: admin.audit.read. Retry: admin.organization.manage (webhooks keep admin.apikeys.manage). Flow runs need a new retry for FAILED only.
- "Job health" (platform-wide: last run, failures, stale worker warning, run now): isSuperAdmin only, so tenants never see cross-tenant errors. No new permission key, so no role backfill. The seed sets no super admin: owner action.
TESTS
- New test/job-runner.e2e-spec.ts, written first to fail: concurrent calls for items 1-6; two runners claim once; expired lease taken over; stale token cannot release; backoff; screen tenant isolation and 403s.
- Rewrite discovery in test/timed-jobs.e2e-spec.ts: no setInterval outside job-runner.ts, and tick runs every listed job; keep its journey, failure and schedule cases. vercel.e2e-spec.ts must pass unchanged.
- New scripts/multi-process-check.mjs: build, start 2 APIs (JOBS_MODE=inline, to stress locking) + 1 worker on a test database, seed due work, assert counts of flow runs, requests, invoices, deliveries (local receiver) are exactly one each.
- Playwright: jobs screen visibility and retry; inline mode, since the test mailbox is per process.
ORDERED STEPS
1. Failing tests for items 1-6. 2. Migration. 3. Row fixes: conditional flow claim in one transaction; per-org advisory lock and re-read inside PR create; claim webhooks one at a time; mail lease from current time; recurring run row + document in one transaction (createInvoice/createBill accept tx), conditional revert; guard failure updates.
4. jobs.ts, job-runner.ts, cron.ts, remove timers, update timed-jobs test. 5. worker.ts, BigInt, scripts, hosting files. 6. API and screen. 7. Multi-process check, full suite, docs. 8. Optional Redis. Step 3 fixes can ship on their own.
RISKS
- During rollout old servers ignore locks; deploy API and worker together, and set JOBS_MODE=off only once the worker is healthy. A dead worker then stops all jobs.
- With the API off, events depend on worker latency (poll 2 s). Render worker is an extra paid service (owner decision).
- Long jobs cannot be aborted if the lease is lost; heartbeat needs a free pool connection. Vercel frozen instances can hold a lease until expiry.
Critical Files for Implementation
- D:\global product\apps\api\src\platform\cron.ts
- D:\global product\apps\api\src\automation\flow.ts
- D:\global product\apps\api\src\books\recurring.ts
- D:\global product\apps\api\test\timed-jobs.e2e-spec.ts
- D:\global product\apps\api\prisma\schema.prisma
