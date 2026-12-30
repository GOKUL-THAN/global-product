> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](../PROGRESS.md). This page is kept as history and may be wrong.

# Gap analysis against the enterprise directive

Written 2026-12-23 from the source code, the test run and an unauthenticated look at the deployed demo. Per-feature status of what already exists is in [MASTER_IMPLEMENTATION_TRACKER.md](MASTER_IMPLEMENTATION_TRACKER.md). The signed-in pages of the deployed demo have **not** been inspected.

## Stack
Next.js 15 / React 19 / Tailwind 4 web, NestJS 11 REST API, Prisma 6 on PostgreSQL, JWT access token plus rotating httpOnly refresh cookie, TOTP MFA, role/permission and product guards, in-process outbox, local-disk file storage, optional SMTP and Claude API, Vercel demo deployment. Jest API tests and Playwright browser tests. No Redis, queue, object storage, monitoring service or payment gateway.

## A. Exists (not rebuilt)
19 products (CRM, Books, Inventory, Projects, People, Desk, Campaigns, WorkDrive, Sign, Analytics, Expense, Recruit, Forms, Flow, Billing, Commerce, Creator, AI, Mail), multi-tenancy, RBAC, audit log, API keys, webhooks, search, notifications, SSO (OIDC), account lockout, session list and revoke.

## Gaps
| ID | Feature | Purpose | Today | Missing | Needs (DB / API / UI / security) | Depends on | Priority |
|---|---|---|---|---|---|---|---|
| G1 | Change own password | Rotate a known or leaked password | Email reset only | Signed-in change | none / `POST /auth/change-password` / Security page / current password, lockout, revoke other sessions | — | P0 |
| G2 | Vulnerable dependencies | Supply-chain risk | 5 high in `npm audit --omit=dev` | Patched versions | overrides | — | P0 |
| G3 | Sign-in history | Spot misuse | Audit log, admins only | Own history | none / `GET /auth/activity` / Security page / own events only | — | P1 |
| G4 | Executive dashboard | One view of the business | Counts and product tiles | Money, sales, work KPIs, period comparison, drill-down | none / `GET /analytics/executive` / home page / each figure needs that product's permission | Analytics metrics | P1 |
| G5 | Slow cold start | Visitors think the app is broken | Bare "Loading…" | Explanation and retry | web only | hosting plan | P1 |
| G6 | Compliance and governance | Policies, risks, incidents, privacy requests | Nothing | Whole module | new tables / `/compliance/*` / pages / tenant isolation, audit | — | P1 |
| G7 | Announcements, comments, mentions | Internal communication | Task comments only | Feed, threads, mentions | new tables / API / UI | notifications | P2 |
| G8 | Document approval and expiry alerts | Controlled documents | Versions, sharing | Approval, expiry | columns, job / API / UI | scheduler | P2 |
| G9 | IP allow-list, password policy settings | Enterprise security controls | Fixed password rule | Per-organization settings | columns / API / UI | — | P2 |
| G10 | Customizable dashboard layout | Personal views | Custom analytics dashboards | Drag and drop | UI | — | P2 |
| G11 | Draggable Gantt, visual flow builder | Planning and automation UX | Static timeline, diagram | Drag and drop | UI | — | P2 |
| G12 | AI agents, RAG, vector search | Assisted work | One permission-limited assistant | Specialised agents, retrieval | pgvector / API / UI | **API key**; pgvector | P3 |
| G13 | Queue, object storage, row-level security, i18n | Scale and global use | None | All | infrastructure | Redis, S3 | P3 |
| G14 | Payments, WhatsApp, SMS, telephony, IMAP, GST filing, Aadhaar signing, third-party suites | Integrations | SMTP, OIDC, webhooks | Connectors | — | **blocked: provider accounts and credentials** | P2 |

## Plan
1. G1, G2, G3 (security).
2. G4, G5.
3. G6.
4. Test and document. Then G7 onwards.
