> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](../PROGRESS.md). This page is kept as history and may be wrong.

# Master project audit — 2026-12-23

## Scope and method
Based on reading the code, the schema, the test suites and the running API. It was not a line-by-line review of every file, and no load test or external penetration test was done.

## Shape of the repository
- `apps/api` NestJS 11 + Prisma 6 (130 tables, 436 API operations). `apps/web` Next.js 15 (about 115 pages).
- `packages/shared`, `packages/types`: small, not imported yet. `packages/ui`, `validation`, `config`: empty.
- Git: branch `master` with **no commits**, so there is no history or rollback point.
- No Dockerfiles, CI, Nginx configuration or deployment scripts (`infrastructure/` and `services/` are empty folders). `docker-compose.yml` has never been run.

## Product comparison
Status: CORE = main workflow built and tested; the spec's full feature list is **not** met by any product.

| Product | Existing | Main missing | Status | Tests |
|---|---|---|---|---|
| CRM | leads, contacts, accounts, deals, activities, custom fields, quotes, CSV | email/WhatsApp/telephony/calendar, territories, record rules, quote PDF/email/public link, price books, multi-currency, won deal → sales order | CORE | API + browser |
| Books | ledger, GST invoices/bills, payments, notes, reconciliation (CSV), period lock, reports | recurring, multi-currency, GSTR/e-invoice/e-way, TDS, assets, budgets, cash flow, PDF/email, OFX/MT940 | CORE | API + browser |
| Inventory | stock ledger, weighted average, batch/serial, warehouses, PO/SO, reorder | FIFO/LIFO, variants/kits/UoM, bins, stock-take, reservations, barcode print/scan, import, images, price lists | CORE | API + browser |
| People | employees, departments, leave, attendance, holidays, payroll components | statutory PF/ESI/PT/TDS, payslips, payouts, shifts, performance, onboarding, documents | CORE | API + browser |
| Projects | projects, board, time, approval, hourly billing | Gantt, dependencies, subtasks, timers, fixed/milestone billing, portal | CORE | API + browser |
| Desk | tickets, replies, SLA, canned replies, knowledge base, overdue alerts, auto-close | email-to-ticket, chat, portal, attachments, merge, teams/routing, business hours, CSAT | CORE | API + browser |
| Campaigns | segments, campaigns, send, open/click records, unsubscribe link | queue, signed tracking tokens, bounces, A/B, drip, SMS/WhatsApp | CORE | API + browser |
| Analytics | metric explorer, dashboards, CSV | custom metrics, joins, PDF, schedules, newer products' metrics | CORE | API + browser |
| WorkDrive | files, versions, folder access rules, activity | S3, malware scan, preview, public links, full-text search, role/department sharing | CORE | API + browser |
| Sign | sequential signing, audit trail, verification | PDF field placement/stamping, parallel, certificate/Aadhaar signing, inbox | CORE | API + browser |
| Forms | builder, public forms, submissions → CRM | file fields, edit after publish, conditions, pages, CAPTCHA | CORE | API + browser |
| Flow | event triggers, conditions, actions, run history | email/webhook actions, cron, delays, branches, canvas | CORE | API + browser |
| Billing | plans, subscriptions, invoicing run | gateways, proration, usage, coupons, portal | CORE | API + browser |
| Commerce | public store, cart, orders | payment, reservation, shipping, discounts, images, accounts, returns | CORE | API + browser |
| Creator | custom apps, tables, fields, records, formulas | page/report designer, scripts, imports, field permissions | CORE | API + browser |
| Expense | claims, receipts, approval → Books | OCR, limits, mileage, advances, currency | CORE | API + browser |
| Recruit | jobs, candidates, interviews, hire → People | careers page, offers, candidate email, job editing UI | CORE | API + browser |
| Mail | folders, compose, reply, drafts, SMTP send | IMAP, attachments, HTML, signatures, labels | CORE | API + browser |
| GMT AI | permission-limited tools, confirm-before-write | never run against the real API, streaming, opt-in switch, token tracking, most product tools | CORE, unverified live | API with a fake model |

## Findings
- **Broken:** none known after today's run.
- **Security:** see SECURITY_AUDIT.md.
- **Database:** schema/migration drift; no row-level security.
- **Duplication:** contacts (CRM), parties (Books) and partners (Inventory) are separate directories.
- **Performance risks:** WorkDrive access computed from the whole tree per request; search uses unindexed `ILIKE`; campaigns send inside the request; outbox polled in process; rate limits held in memory (one server only).
- **Unexplained edits:** on 2026-12-23 the Mail page and several new files were written by something outside the Claude session that was working on the repository. Commit to git so such changes can be seen and undone.
