> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](../PROGRESS.md). This page is kept as history and may be wrong.

# Development progress

## Environment (checked 2026-12-23)
Windows 11 Insider 10.0.26320, Ryzen 5 5500U (12 threads), 15.3 GB RAM, 151.6 GB free on D:. Node 24.19, npm 11.17, git 2.53. No Docker, Redis, Nginx, pnpm, yarn, psql or Java; Python is only the Store alias; openssl comes with git. Ports: web 3000, API 4000. PostgreSQL 18 for this project runs through `embedded-postgres` on :54329 (`npm run db:start`); a separate system PostgreSQL 17 on :5433 is not used. No Redis.

## Milestone 23 — Audit, platform fixes, cookie sessions, wider search (2026-12-23)
**Done:** eight audit documents and docs/MASTER_IMPLEMENTATION_TRACKER.md; global search over all products with keyboard use; dark mode, mobile menu; party editing; clearing optional fields; optional enforced email verification; CSV lead import raises Flow events; signed unsubscribe link; overdue-ticket alerts and optional auto-close; refresh token moved to an httpOnly cookie.
**Database:** migration `20261223230000_desk_watch` (`slaNotifiedAt`).
**Tests run:** API 209/209 (24 suites); Playwright 36/36 (one earlier run: 35/36, MFA sign-in, passed on rerun). API and web type-checks clean.
**Bugs found and fixed:** the new migration failed on closed overdue tickets; the dark-mode button label collided with "To" fields; the Mail page on disk had lost success messages and delete confirmation; search did not guard against late responses.
**Credentials needed:** SMTP, Anthropic API key; later payment gateway and other providers.
**Next:** commit to git; mail queue and delivery log; upload scanning and storage driver; quote → order → invoice → payment path.

## Milestone 22 — Mail (2026-12-23)

**Features:** personal mailboxes (inbox, sent, drafts, archive, trash, star, search, unread count), compose with To/Cc/Bcc, reply, delivery between members who have Mail, sending outside through SMTP with per-address status and retry.
**System mail:** the shared mail service now uses SMTP when `SMTP_HOST` and `MAIL_FROM` are set (invitations, resets, campaigns, ticket replies, signature requests); campaign recipients the server refuses are marked FAILED.
**Safety:** mailboxes are private, administrators included; Bcc visible to the sender only; From is always the configured address with Reply-To the user; outside sending needs a verified address and has a daily limit; an unreachable address stops the whole send.
**Permissions change:** all system roles now have `mail.read` and `mail.write`; product access is still assigned by an administrator.
**Database:** `20261223220000_mail` (`mail_messages`, `mail_entries`, `mail_deliveries`), applied to the dev database. Dependency added: `nodemailer`.
**Tests run:** API 202/202 (23 suites), including SMTP against a local test server; Playwright 35/35. **Not run against a real mail provider.**
**Pending:** receiving mail from outside (needs an inbound server), attachments, HTML mail, background sending queue, aliases and shared mailboxes.

Product audit change: all 20 products now have a first version; none is production-complete (see known issues).
**Next phase:** hardening and production readiness.

## Milestone 21 — GMT AI (2026-12-23)

**Features:** chat assistant over the user's own business data (analytics figures, CRM leads and deals, invoices, tickets, stock, projects and tasks); creates leads, tickets and tasks only after the user confirms; saved, private conversations.
**Permissions:** tools are offered only for products and permissions the user has, checked again when run, and go through the module services so record-level rules apply. A conversation closes if the owner's access changes. No money, payroll, admin or delete actions.
**Claude:** Messages API with a manual tool loop (not Managed Agents, so tool execution and history stay in this application); `claude-opus-5-6` (`AI_MODEL`), adaptive thinking, effort medium, server-side refusal fallback. Off unless the server has a credential; per-user daily limit (`AI_DAILY_LIMIT`).
**Database:** `20261223210000_ai` (`ai_conversations`, product `ai`, role backfill), applied to the dev database. Dependency added: `@anthropic-ai/sdk`.
**Tests run:** API 199/199 (22 suites) with the model replaced by a script; Playwright 34/34, the AI test against a local stand-in server through the real SDK. **Not run: any request to the real Claude API**, so answer quality and the live request are unverified.
**Pending:** streaming replies, tools for People, Payroll, Expense, Recruit, WorkDrive, Creator and others, per-organization on/off and usage or cost reporting.

Product audit change: GMT AI is a first version. Not built: Mail.
**Next phase:** Mail (needs a mail server).

## Milestone 20 — Creator (2026-12-23)

**Features:** apps with tables; field types text, long text, number, date, checkbox, choice, email, link to another table, arithmetic formula; records with search, paging, edit with conflict detection, CSV export; per-app sharing (view, edit, manage, or organization-wide view/edit).
**Safety:** formulas are parsed, never evaluated as code; formula values are computed on the server; an app is invisible (404) to anyone without access, including other organizations; building needs `creator.write`.
**Permissions change:** the Employee role now has `creator.read`; the migration gave existing employees the Creator product. They see nothing until an app is shared.
**Database:** `20261223200000_creator` (`creator_apps`, `creator_members`, `creator_tables`, `creator_records`), applied to the dev database.
**Tests run:** API 194/194 (21 suites), Playwright 33/33, type-checks clean.
**Bug found by the browser test and fixed:** an empty search term was rejected, leaving record entry disabled.
**Pending:** no page/layout designer, custom workflows or scripts, file fields, record import, public forms, per-field permissions; no Flow trigger or Analytics metric for Creator data (both are product-wide and would bypass per-app sharing).

Product audit change: Creator is a first version. Not built: Mail, AI.
**Next phase:** Mail or AI (Mail needs a mail server; AI needs a model provider and key).

## Milestone 19 — Commerce (2026-12-23)

**Features:** one online store per organization with its own web address, listings from Inventory products, public shop, order placement without an account, shopper order status page, staff accept/reject.
**Integrations:** accepting creates a confirmed Inventory sales order; shipping it then updates stock, posts cost of goods and drafts the Books invoice (CGST/SGST or IGST from the shopper's state). Flow trigger `commerce.order.placed`; Analytics metric `commerce.orders`.
**Safety:** prices are taken from listings; a placed order reserves and posts nothing; duplicate submits give one order; per-email and per-store limits on unprocessed orders plus rate limiting; stock quantities are not public; accepting needs Inventory write access.
**Database:** `20261223190000_commerce` (`com_stores`, `com_listings`, `com_orders`, product and role backfill), applied to the dev database.
**Tests run:** API 192/192 (20 suites), Playwright 32/32, type-checks clean.
**Pending:** no online payment, shipping charges, discounts, product images, variants, stock reservation, shopper accounts or order emails.

Product audit change: Commerce is a first version. Not built: Mail, Creator, AI.
**Next phase:** Creator, Mail or AI (Mail needs a mail server; AI needs a model provider and key).

## Milestone 18 — Billing (2026-12-23)

**Features:** plans (monthly, quarterly, yearly, trial days, GST), subscriptions on Books customers, recurring invoices as drafts or issued automatically, pause/resume/cancel, billing run (hourly, `BILLING_POLL_MS`, or manual), monthly recurring revenue.
**Integrations:** Billing → Books (ordinary invoices and journals), Flow trigger `billing.invoice.created`, Analytics metric `billing.invoiced`.
**Safety:** a unique (subscription, period start) prevents double billing; invoice, charge and schedule commit together; automatic issue requires Books write access; a failure is recorded, notified once and retried.
**Database:** `20261223180000_billing` (`bill_plans`, `bill_subscriptions`, `bill_charges`, product and role backfill), applied to the dev database.
**Change to Books:** the issue step is now `BooksService.issueTx`, used by both Books and Billing.
**Tests run:** API 189/189 (19 suites), Playwright 31/31, type-checks clean.
**Pending:** no payment gateway, automatic collection, proration, usage-based pricing, discounts, emailed invoices or customer portal.

Product audit change: Billing is a first version. Not built: Commerce, Mail, Creator, AI.
**Next phase:** Commerce (storefront and orders on Inventory and Books).

## Milestone 17 — Flow (Global Automation) (2026-12-23)

**Features:** flows made of a trigger, conditions (all must match) and up to 5 actions, run history, on/off, failure notice to the owner.
- Triggers: lead created, deal won, ticket created, form submitted, leave requested, candidate hired, expense claim approved, document signed.
- Actions: notify a person, CRM follow-up task, Desk ticket, project task. Text can insert `{{field}}` values.

**How it runs:** the outbox dispatcher queues one run per flow and event (unique, so never twice); each run has its own transaction, so a flow cannot undo an integration, and a failing integration does not stop flows. Permissions of the owner (and of a notified person) are checked on every run. Records created by flows raise no events, so flows cannot loop.

**Database:** `20261223170000_flow` (`flow_definitions`, `flow_runs`), applied to the dev database.
**APIs:** `/automation/meta`, `/automation/flows` (CRUD, `/active`, `/runs`). New events: `crm.lead.created`, `desk.ticket.created`, `people.leave.requested`, `recruit.application.hired`; `forms.submitted` is now raised for every submission.
**Files:** `apps/api/src/automation/{flow,triggers}.ts`, web `app/(app)/automation`, `components/flow-builder.tsx`, `test/automation.e2e-spec.ts`.
**Tests run:** API 183/183 (18 suites), Playwright 30/30, type-check clean. No new bugs found in existing features.
**Pending:** no email or webhook actions, no schedules or delays, no branching; leads from CSV import do not start flows; deals won via quote acceptance do.

Product audit change: Flow moves from "not built" to "first version". Not built: Billing, Commerce, Mail, Creator, AI.
**Next phase:** Billing (subscriptions and recurring invoices on top of Books).

## Milestone 16 — Phase 6 gaps, cross-product integrations, QA pass (2026-12-23)

**Features**
- Expense: claims with lines and receipts, approval by project manager, reporting manager or expense admin, posting to Books, reimbursement.
- Recruit: jobs, candidates, resumes, pipeline, interviews and feedback, hire into People.
- Payroll: organization-defined earnings and deductions, payslip breakdown. No statutory rates are built in.
- Forms: field builder, publish/close, public page, submissions, optional CRM lead.
- Campaigns marketing opt-out; Desk support history on CRM contacts and accounts; completed Sign documents filed in WorkDrive.

**Integrations**
| Flow | Mechanism | State |
|---|---|---|
| Expense → Books | outbox `expense.claim.approved` | done |
| Projects ↔ Expense | project link, summary total | done |
| Recruit → People | one transaction | done |
| Payroll → Books | existing event, now splits deductions | done |
| Forms → CRM | outbox `forms.submitted` | done |
| Sign → WorkDrive | outbox `sign.request.completed` | done (this direction only) |
| CRM ↔ Desk | permission-checked query | done |
| CRM ↔ Campaigns | consent + existing segments | done |
| Analytics | expense and recruit metrics added | partial (no Campaigns, WorkDrive, Sign or Forms metrics) |
| Flow ↔ all, AI ↔ all | — | not built: the products do not exist |

**Bugs found and fixed**
- Campaigns "send" recorded recipients as SENT without calling the mail service.
- Campaign open, click and bounce counters were never updated.
- Two concurrent campaign sends could both go out.
- Form-lead notification linked to a route that does not exist (found before release).
- Product launcher showed unbuilt products like working ones.
- Test tooling: Playwright reused dev-server ports and build folders; the suite now runs isolated (`scripts/e2e.mjs`). One flaky Sign signature-pad click.

**Database** (`20261223160000_phase6`, applied to the dev database): pay components, payslip lines and deduction totals, expense claims and lines (frozen unless draft/rejected), recruit tables, form tables, contact opt-out, Expense and Recruit products with role grants for existing organizations.

**APIs added:** `/expense/*`, `/recruit/*`, `/forms/*`, `/public/forms/:token`, `/people/payroll/components`, `/desk/customer-history`.

**Files:** new modules in `apps/api/src/{expense,recruit,forms}`, `integration/{drive,crm}-integration.service.ts`, `people/pay.ts`, `common/sequence.ts`; web pages under `app/(app)/{expense,recruit,forms}`, `app/f/[token]`, `people/payroll/components`; tests `apps/api/test/workflows.e2e-spec.ts`, `tests/e2e/workflows.spec.ts`.

**Tests run:** API 179/179 (17 suites); Playwright 29/29 in one pass, against fresh API and web production builds; both type-checks clean; all migrations apply to an empty database; browser check of dashboard and Forms.
**Not tested:** load, security scanning, Docker, frontend components.

**Product audit (20)**
| Product | State |
|---|---|
| CRM, Books, Inventory, Projects, People, Desk, Analytics, WorkDrive, Sign | working, partial against the specification |
| Campaigns | working except real delivery (no SMTP) |
| Payroll, Expense, Recruit, Forms | first version (this milestone) |
| Billing, Commerce, Mail, Creator, Flow, AI | not built |

**Pending:** the six unbuilt products; SMTP; production setup; signing a file chosen from WorkDrive.
**Next phase:** Phase 8 — Flow (workflow automation) on top of the outbox events, then Billing.

## Milestone 15 — WorkDrive access control and notification centre

**Implemented**
- WorkDrive sharing now restricts access. New top-level folders are private; "team folders" are visible to the organization; shares are inherited down the tree; viewers read, editors change, only managers share, move or delete. Items a user cannot see return 404.
- Notification centre: header bell, unread count, mark read / read all. Raised for ticket assignment, leave requested and decided, time approved or rejected, task assignment, lead assignment, WorkDrive shares and dead-lettered integration events.

**Database** (both applied to the dev database)
- `20261223140000_workdrive_access`: `wd_folders.visibility`; existing top-level folders set to ORGANIZATION; folder creator back-filled from the audit log.
- `20261223150000_notification_link`: `notifications.link`.

**API added:** `GET /workdrive/shared-with-me`, `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`.

**Behaviour changes:** `GET /workdrive/shares` requires `fileId` or `folderId` and manage rights; an unread-count is returned by `GET /notifications` rather than a separate route.

**Tests run:** API 171/171 (16 suites); API and web type-check clean; browser check of folder creation, folder toolbar and notification menu.
**Not run:** Playwright end-to-end and production builds (the dev servers were in use on ports 3000/4000). Notification hooks for leave, time, tasks, leads, shares and failed events have no dedicated tests; the ticket hooks and the notification API do.

**Next phase:** Phase 6 gaps — Expense claims, Recruit, Payroll structures.

## Feature completion and advanced features (2026-12-23)

**Implemented** the items marked IMPLEMENTED or PARTIAL in MASTER_IMPLEMENTATION_TRACKER.md: missing product features, then insights and forecasts, live notifications, installable app, brand colour, branches, data export, multi-currency quotes, shopper accounts, AI receipt reading and reply drafts, OpenID Connect sign-in, a GSTR-1 working list and a flow diagram.

**Database:** migrations `20261224060000` to `20261224110000`.

**Behaviour change:** `campaigns/events/track` now requires sign-in (it was public).

IMPLEMENTED means covered by API tests or type checks, not tried against real external services. Limits are in known-issues.md.
