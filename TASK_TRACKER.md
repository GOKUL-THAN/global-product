> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](PROGRESS.md). This page is kept as history and may be wrong.

# Task Tracker
Legend: [x] done & tested · [~] partial · [ ] not started

## M1 Foundation / Auth / Admin core
- [x] Monorepo (npm workspaces), env config, .gitignore
- [x] Local Postgres without Docker (`npm run db:start`)
- [x] Prisma schema + migration `init` (core tables + sessions, email_tokens, invitations, outbox_events)
- [x] Register/login/logout/refresh rotation/reuse detection/reset/verify/MFA/sessions/invitations
- [x] RBAC (system roles, custom roles, permission guard), product access, tenant isolation
- [x] Admin API: org, users, invitations, roles, products activate/deactivate, audit logs, API keys, usage
- [x] Seed script, Swagger, rate limiting, Helmet, validation
- [x] Web: login/register/dashboard/product switcher/users/audit
- [~] docker-compose (written, unverified)
- [ ] Architecture docs set (only README, TECHNICAL_DECISIONS, status files so far)

## M2 CRM core
- [x] Schema, API, scoring, conversion, assignment, deals/pipeline/forecast, activities, custom fields, CSV, dashboard, tenant isolation tests (14 tests)
- [x] Web: dashboard, leads, contacts, accounts, deals board, activities
- [ ] CRM: email/WhatsApp/calls/meetings, territories, custom modules, record-level ownership rules

## M2b Auth/Admin/CRM UI completion
- [x] forgot/reset/verify/accept-invite pages, MFA + sessions page, roles/products/API-keys/users-access admin pages
- [x] CRM detail/edit pages, custom-field admin + inputs, activity timeline
- [x] Playwright e2e (11 tests)
- [~] Not done: SMTP transport (credentials), SSO, enforced email verification, clearing fields in edit forms, mobile nav, packages/ui extraction + dark theme, React Testing Library, Redis throttling/queues, outbox publisher, remaining docs set

## M3 Books core
- [x] Ledger (DB-enforced balance/immutability), COA, parties, GST invoices/bills, payments, expenses, manual journal, 6 reports, dashboard, UI, 17 API tests + 2 e2e flows
- [ ] Estimates/quotes/sales orders, recurring invoices, credit/debit notes, purchase orders, bank accounts + reconciliation, multi-currency, TDS, GSTR exports, e-invoice, PDF/email, item catalogue, period lock, cash-flow statement, party edit UI
- [ ] Integrations: CRM won deal → customer/quote/invoice; Books ↔ Inventory; Projects → Books

## M4 Inventory core
- [x] Stock ledger (immutable), weighted-average valuation, batch/expiry (FEFO), serials, warehouses, transfers, adjustments, PO/SO lifecycles + returns, reorder, reports, UI, 17 API tests + 1 e2e flow, DB-level integrity
- [ ] FIFO/LIFO costing, stock-take, bins, variants/kits, UoM conversion, label printing/scanning, CSV import/export, reservations/backorders, in-transit transfers, scheduled auto-reorder
- [ ] Integrations: Inventory → Books (COGS/bills/invoices), CRM deal → sales order, Inventory partners ↔ Books parties

## M5 Integration (outbox)
- [x] Outbox dispatcher (retry, backoff, dead-letter, admin retry UI), idempotent handlers, CRM deal won → Books customer + draft invoice, Inventory → Books journals (GL = stock valuation), shipment → COGS + draft invoice
- [ ] GRNI clearing via bills from POs, credit notes for returns, CRM → Inventory sales orders, back-fill/replay, two-way sync of edits, external webhooks, broker (Redis) instead of in-process polling

## M6 Projects core
- [x] Projects, members/rates, tasks board + comments, time entries, submit/approve/reject, hourly billing → Books draft invoice, summary/utilization/dashboard, UI, 12 API tests + 1 e2e flow, DB-level integrity (invoiced time immutable)
- [ ] Timers, timesheet grid, milestones/Gantt/dependencies/subtasks, attachments, notifications, fixed-price billing, expenses, capacity planning, cost rates/profitability, templates, client portal, credit notes for billing corrections

## M7 People core
- [x] Employees + privacy, departments, leave (types, balances ledger, requests, approvals), holidays, attendance, simple payroll → Books journal, UI, 9 API tests + 1 e2e flow, DB-level integrity
- [ ] Statutory payroll (PF/ESI/PT/TDS), salary structures, payslip PDFs, carry-forward/accrual, recruitment, onboarding, performance, shifts, expense claims, org chart, documents, per-location holidays

## M8 Desk core
- [x] Tickets, conversation (reply/note/customer), status workflow, assignment, SLA targets + breach detection, canned replies, knowledge base, reports, UI, 8 API tests + 1 e2e flow, DB-level integrity
- [ ] Inbound email/chat/portal, attachments, CSAT, merge/link, tags/custom fields, teams + auto-assign, automations/escalations, business hours + SLA pause, notifications, auto-close, CRM link, public help centre

## M9 Books completeness
- [x] Credit/debit notes, bills from POs clearing GRNI, GRNI + payables aging reports, salary payments, UI, 6 API tests + 1 e2e flow, DB-level integrity
- [ ] Bank reconciliation, recurring invoices, multi-currency, e-invoicing, GSTR formats, TDS, fixed assets, budgets, period close, PDF/email, refunds/credit balances, price-variance & 3-way match, landed cost

## M10 Analytics: [x] metrics API (25 metrics), explorer, dashboards, CSV, tests. Open: custom metrics, scheduled reports, drill-down, PDF [ ]
## M11 Campaigns core: [x] done & tested (schema, API, frontend, tests)
## M12 WorkDrive core: [x] done & tested (schema, API, frontend, tests)
- [x] Sign core (M14): storage, sequential signing, public signer page, audit trail, verification, tests. Open: SMTP delivery, PDF stamping, field placement, DSC/Aadhaar eSign
- [x] WorkDrive real file storage (M14). Open: share-based access control, S3/MinIO driver, malware scan
- [ ] Campaigns: send is simulated until SMTP exists
- [x] Forms core
- [x] Automation core
- [ ] Creator core
- [x] Mail (internal mail, SMTP sending; receiving from outside not built) core

## M11 Books reconciliation & period close: [x] CSV statement import, match/unmatch/auto-match, post-from-line, summary, period lock (service + DB trigger), tests. Open: bank feeds, split matches, signed-off reconciliation reports, year-end close [ ]

## M12 CRM quotes: [x] quotes API + UI, GST, accept→won→Books invoice, tests. Open: email/PDF, customer accept link, price book, line-level invoicing [ ]

## M13 Quote lines → Books invoice: [x] line-level draft invoice from accepted quote, tests. Open: invoice detail UI/PDF [ ]

## M15 WorkDrive access control + notification centre
- [x] Share-based access control (private/team folders, inherited shares), tests
- [x] Notification centre (API, bell, event hooks), tests for API and ticket hooks
- [x] Re-run Playwright and production builds
- [ ] Tests for the remaining notification hooks

## M16 Phase 6 gaps and integrations
- [x] Expense claims, Recruit, payroll components, Forms (API, web, tests)
- [x] CRM↔Desk, Sign→WorkDrive, CRM↔Campaigns consent, Forms→CRM
- [x] Campaign send and open/click counting fixed
- [x] Flow (triggers, conditions, actions, history)
- [x] Billing (plans, subscriptions, recurring invoices)
- [x] Commerce (store, public shop, orders into Inventory)
- [x] Creator (apps, tables, formulas, sharing)
- [x] GMT AI (permission-scoped assistant; live Claude call unverified)
- [ ] Mail

## M24 Missing features batch (2026-12-23)
- [x] API keys, webhooks, project planning, Desk extras, stock takes, product CSV, cash flow, budgets, customer links, web screens, tests
- [x] Flow cron scheduling (FLOW-06): schedule.interval trigger, cron/nextRunAt fields, enqueueScheduled, tests
- [ ] Build and run the Docker/Nginx/CI files; run a backup and restore
- [ ] Items still NOT STARTED or BLOCKED in docs/MASTER_IMPLEMENTATION_TRACKER.md
