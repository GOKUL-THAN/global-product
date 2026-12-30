# Step 1 item 8: observability

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

PLAN: Step 1 item 8, Observability (read-only; nothing run or changed). Paths are under D:\global product.
EXISTS
- apps/api/src/main.ts and setup.ts: no request id, access log, JSON logs or exception filter. CORS does not expose response headers. Scattered Nest `Logger` calls.
- `GET /health` (app.module.ts) runs SELECT 1; used by render.yaml, infrastructure/api.Dockerfile and playwright.config.ts, so keep it.
- common/audit.service.ts writes audit_logs. Login, failed password, SSO and refresh reuse are recorded; failed MFA and unknown-email attempts are not. Failed logins have no organizationId.
- Some exports are audited (analytics, organization, risks, custom values, creator tables). CRM leads/contacts, products and payroll payout showed no audit call in my search; verify.
- apps/web/src/lib/api.ts `ApiError(status,message,body)` carries no request id. download.ts, analytics/explore, file-preview, sign-document and notification-bell call fetch directly. No app/error.tsx.
- LEAK: common/mail.service.ts `send` logs recipient and full body (verify/reset/signing tokens) whenever SMTP is unset and NODE_ENV is not test, production included.
CHANGES
- common/context.ts + log.ts: AsyncLocalStorage; JSON logger set with `Logger.overrideLogger`. Fields: time, level, context, msg, requestId, userId, orgId (UUIDs only). Redact emails, JWTs, `gmk_`/`whsec_`, bearer values and password/token/secret/cookie keys.
- setup.ts, first middleware: accept X-Request-Id only if `^[A-Za-z0-9-]{8,64}$`, else generate; echo it; add CORS `exposedHeaders`. One access line per request: method, route PATTERN (never the URL; public tokens sit in paths), status, ms.
- Global filter (APP_FILTER, extends BaseExceptionFilter): keep current bodies, add `requestId`. For 5xx log error name, code and stack frames only; Prisma messages can contain row values. Check body-parser errors too.
- common/error-tracker.ts: `ErrorTracker.capture(error, {requestId, route, job})`, default writes to the log. Use in the filter, platform/cron.ts, platform/serverless.ts and unhandledRejection/uncaughtException. Give each timer/cron job its own id.
- platform/metrics.ts: request count and duration by method/route/status, errors, login failures, exports, alerts. `GET /metrics` needs bearer METRICS_TOKEN, 404 if unset. Values are per process, so limited on Vercel.
- platform/health.ts: keep `/health`; add `/health/live` (no database) and `/health/ready` (database with 2 s timeout, no unfinished migration; 503 with no error text). Skip throttling on health/metrics. Point render.yaml at ready.
- security/monitor.ts, run inline (no timer, works serverless): account lockout; many failures from one IP across accounts; success after repeated failures; new IP and device against past sessions; refresh reuse; 5 exports in 10 min or any organization export (thresholds in env).
- Alert = audit row `security.alert` + NotificationService to `admin.audit.read` holders (link /admin/audit) + warn line with ids only. Deduplicate per rule/subject/hour in the database. A monitor failure never fails the request.
- `@DataExport(kind)` interceptor on every export route writes `data.exported` and feeds the monitor; existing audit rows stay. Also audit MFA and unknown-email failures (no email stored).
- Hand-written migration: index audit_logs(action, createdAt), dated after the newest migration folder; add it to schema.prisma.
- mail.service.ts: log subject-only by default; bodies only with explicit MAIL_LOG_BODY=true outside production.
- Web: ApiError gets `requestId`; for 5xx append "(Reference: id)" to the message in `raw`, so existing screens show it. Move blob fetches to one shared helper. Add error.tsx and global-error.tsx showing Next's digest.
- Docs: ENVIRONMENT_VARIABLES.md, a trace-by-reference runbook, PROGRESS.md; OWNER_ACTIONS.md for the external tracker, scraper and uptime monitor.
DEPENDENCIES: none added.
- Node AsyncLocalStorage and a small logger/registry cover this. pino/nestjs-pino and prom-client are reasonable later if throughput or process metrics demand them. Sentry needs an account and a data-processing decision, so only the interface now.
TESTS
- api/src/common/log.spec.ts: redaction, nested and circular values, newline injection.
- api/test/observability.e2e-spec.ts: header validation; forced error (test-only `/test/boom`, same flag as test mailbox, refused in production) gives the same id in header, body and one log line.
- Same file: captured logs contain no password, token, email or public-link token; readiness 200/503; metrics auth; each alert fires once; another organization sees none of it.
- A route check so every export route carries `@DataExport`.
- tests/ (Playwright): redirect one screen's call to boom; the on-screen reference equals the response header. Then once by hand, find that id in the server log (the done criterion).
ORDERED STEPS (commit after each; full lint and tests at the end)
1. Mail body leak fix. 2. Context, logger, redaction, unit test. 3. Request id, access log, filter, tracker, boom route. 4. Web reference and trace tests.
5. Readiness and metrics. 6. Migration, export decorator, MFA audit, monitor, alerts. 7. Docs and status.
If split across agents: one owner for setup.ts, app.module.ts, schema.prisma and migrations; steps 5 and 6 can run in parallel after step 3.
### Critical Files for Implementation
- D:\global product\apps\api\src\setup.ts
- D:\global product\apps\api\src\app.module.ts
- D:\global product\apps\api\src\auth\auth.service.ts
- D:\global product\apps\api\src\common\mail.service.ts
- D:\global product\apps\web\src\lib\api.ts
