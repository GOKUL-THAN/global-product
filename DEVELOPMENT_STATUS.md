> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](PROGRESS.md). This page is kept as history and may be wrong.

# Development Status

## Milestone 24 — Missing features batch and deployment files (2026-12-23)
**Built:** scoped/expiring API keys; signed webhooks; project subtasks, dependencies, milestones, timeline and timers; Desk attachments, merge, business-hours SLA, auto-assignment and CSAT; stock takes and product CSV; cash flow and monthly budgets; customer links for quotes and files; public help centre and careers page; quote/invoice printing; Flow webhook action; analytics metrics for newer products. Fixed an SSRF hole in the Flow webhook action.
**Checked:** API type check clean; Jest 230/230 (31 suites); API and web production builds; Playwright 37/37.
**Not checked:** Dockerfiles, Nginx, compose, CI workflow have never been run. `scripts/backup.mjs` has been run against a temporary PostgreSQL 17 database only. Webhooks have only reached a local test receiver. No test covers printing or Flow webhook delivery.
**Upgrade:** `npx prisma migrate deploy` in `apps/api` (additive migrations).
**Later the same day:** another tool added scheduled flows and other changes. The duplicate cash-flow route was resolved (its report is now `books/reports/cash-movements`).

## Milestone 23 — Audit and platform (2026-12-23)
API 209/209, Playwright 36/36. See docs/MASTER_PROJECT_AUDIT.md and docs/MASTER_IMPLEMENTATION_TRACKER.md.

## Milestone 22 — Mail (2026-12-23)
API 202/202, Playwright 35/35. Not tested against a real mail provider. See docs/development-progress.md.

## Milestone 21 — GMT AI (2026-12-23)
API 199/199, Playwright 34/34. Not tested against the real Claude API. See docs/development-progress.md.

## Milestone 20 — Creator (2026-12-23)
API 194/194, Playwright 33/33. See docs/development-progress.md.

## Milestone 19 — Commerce (2026-12-23)
API 192/192, Playwright 32/32. See docs/development-progress.md.

## Milestone 18 — Billing (2026-12-23)
API 189/189, Playwright 31/31. See docs/development-progress.md.

## Milestone 17 — Flow / Global Automation (2026-12-23)
API 183/183, Playwright 30/30. See docs/development-progress.md.

## Milestone 16 — Expense, Recruit, Payroll components, Forms, integrations (2026-12-23)
API 179/179, Playwright 29/29. Detail, product audit and what is missing: docs/development-progress.md and docs/known-issues.md.

## Milestone 15 — WorkDrive access control and notification centre (2026-12-23)
See docs/development-progress.md for detail and docs/known-issues.md for what is missing. API 171/171; Playwright and production builds not re-run.

## Milestone 14 — File storage and Global Sign: COMPLETE for the scope below (2026-12-23)

**Found on inspection**
- The API did not build: the Sign module had been left half-written.
- That code let any user with sign.write sign as any signatory, let clients set a document to SIGNED, and stored no files.
- WorkDrive (M12) stored no file contents either, accepted client-chosen storage keys, and allowed moving folders/files into another organization's folder id.

**Built**
- StorageService: local-disk object storage (tenant-prefixed, server-generated keys, write-once, type detected from content, executables blocked, 25 MB default).
- WorkDrive: real multipart upload, download of any version, move/share tenant checks, share picker.
- Sign (backend rewritten, web new): documents, templates, sequential multi-signer requests, public signing page (typed or drawn), decline, cancel, remind, expiry, audit trail, SHA-256 verification, signature record download.
- DB migration `sign_integrity`: pinned document version and hash, hashed link token, one open request per document, append-only events, frozen signatures.

**Verified (executed)**: API 164/164 (15 suites), Playwright 25/25, API and web production builds.

**Not done**
- No SMTP: signing links are only written to the API console, so external signers receive nothing yet.
- Electronic signature with audit trail only: no certificate-based (DSC) or Aadhaar eSign, and no legal review under the IT Act.
- The signature is not stamped into the PDF; no field placement; no parallel signing; no signed-in "awaiting my signature" inbox.
- No S3/MinIO driver, malware scanning or removal of stored objects when records are deleted.
- WorkDrive shares are recorded but do not restrict access: everyone with workdrive.read sees all of the organization's files.
- WorkDrive files uploaded before this milestone have no content and return "No stored content".
- Campaigns "send" still marks messages SENT without sending anything (M11); treat its send figures as simulated until SMTP exists.

_Last updated: 2026-12-22_

## Milestone 13 — Books invoice lines from accepted quotes: COMPLETE for the scope below

**Built**
- `crm.deal.won` events raised by quote acceptance now carry `quoteId`. The Books consumer (`BooksIntegration.onDealWon`) drafts the invoice **from the quote's lines** (description, HSN/SAC, quantity, rate, GST rate) with the quote's place of supply, so the invoice total equals the quote total to the paisa (tested with mixed 18/5/0% lines at fractional quantity, inter-state IGST).
- Idempotent as before (one link per deal); also records `crm.quote:<id>` → invoice, audit entry `integration.crm_quote_accepted.invoice_drafted` with both totals.
- Deals won by hand still get the single-line invoice; zero-value quotes bill nothing. Events queued before this change (no quoteId) behave as before.
- `GET /crm/quotes/:id` returns `invoiceId` once drafted; the quote page shows whether the invoice exists and links to Books → Invoices.
- Tests: 2 new API tests (total 156 pass, 14 suites), Playwright quote flow extended (24 pass).

**Not done**
- Invoice stays a DRAFT: someone in Books must review and issue it. Invoice due date is still the fixed 30 days; quote validity/terms do not carry over.
- No invoice detail page in the web UI (list only), so the link goes to the invoice list.
- If a quote is edited after sending it cannot be (drafts only); credit notes are the way to correct an issued invoice.

## Milestone 12 — CRM depth: quotes (GST quotations tied to deals): COMPLETE for the scope below

**Built**
- Tables `crm_quotes`, `crm_quote_lines`, `crm_sequences` (migration `crm_quotes`, hand-written). DB constraints: status whitelist, total = subtotal + taxes, line sanity, **at most one ACCEPTED quote per deal** (partial unique index).
- API `/crm/quotes`: list (deal/status filters, paging), create, get, edit (draft only), delete (draft only), duplicate, send, accept, reject. Numbers QT-00001 per organization.
- GST with the same integer maths as Books (`computeTotals`): CGST+SGST for same-state, IGST when the customer's state code differs. Organization state is required (clear error otherwise).
- Accepting a quote (atomic): quote SENT→ACCEPTED, deal → WON with amount = quote subtotal, sibling DRAFT/SENT quotes become SUPERSEDED, and the existing `crm.deal.won` outbox event is raised, so Books gets its draft invoice exactly as for a manually won deal. Expired quotes (validUntil passed) cannot be accepted; closed deals take no new quotes.
- Web: CRM → Quotes list with status filter, quote editor with live totals preview, quote detail (edit, mark as sent, accept/reject with note, duplicate, delete), "New quote" on open deals in the board.
- Tests: 6 new API tests, 1 new Playwright flow. Full runs: API 154/154 (14 suites), Playwright 24/24.

**Not done**
- No email/PDF delivery of quotes (needs SMTP and a PDF renderer); "Mark as sent" only records the status.
- No customer-facing accept link/portal: acceptance is recorded by the salesperson.
- No product/price-book catalogue or Inventory linkage for quote lines (free-text lines only); no discounts, no multi-currency, no quote versions beyond duplicate.
- Invoice created in Books comes from the deal amount (quote subtotal), not line-by-line.
- Still open for CRM: email/WhatsApp/calls/meetings, territories, per-record ownership restrictions, workflow rules.

## Milestone 11 — Books: bank reconciliation and period close: COMPLETE for the scope below

**Built**
- Bank statement import (`POST /books/bank/import`, up to 500 lines, signed amounts, idempotent: re-importing a file adds nothing; identical lines inside one file are all kept), `books_bank_lines` table.
- Matching a statement line to exactly one ledger line of exactly the same amount: suggestions (closest date first), manual match/unmatch, conservative auto-match (only when exactly one unclaimed candidate within 5 days), and "post entry from statement line" for bank charges/interest (posts and matches in one transaction). A ledger line can be claimed once (unique index + conditional update).
- Reconciliation summary: book balance, cleared balance, ledger items not yet on the statement, statement items not yet in the books, reconciled flag.
- Period lock (`GET/PUT /books/period-lock`, books.admin): nothing dated on or before the lock can be posted — checked in the ledger service (friendly message) and by a database trigger (backstop). Locks must be in the past; moving the lock earlier needs a reason; lock/reopen are audited and warn about unmatched statement lines.
- Web: Books → Bank reconciliation and Period close.
- Tests: 5 new API tests, 1 new Playwright flow. Full runs: API 148/148 (13 suites), Playwright 23/23 (includes the other products added in parallel).

**Not done**
- No bank feeds/OFX/MT940: statements are pasted as CSV (date,description,reference,amount in rupees).
- One-to-one matching only: no splits, no many-to-one (e.g. one deposit for three invoices), no tolerance for rounding differences.
- No opening-balance/statement-ending-balance check, no signed-off reconciliation report per statement period, and reconciling does not itself lock anything.
- Locking does not close the year (no closing entries / retained-earnings roll), does not check for draft documents dated in the period, and backdated documents that were dated inside a locked period fail when issued (integration-posted ones dead-letter and can be retried after reopening).
- Still missing in Books: recurring invoices, multi-currency, e-invoicing, GSTR formats, TDS, fixed assets, budgets, PDF/email.

## Milestone 10 — Analytics (cross-product metrics, explorer, dashboards, CSV export): COMPLETE for the scope below

**Built**
- API `/analytics/*`: `catalog`, `overview`, `query`, `export` (CSV), `dashboards` CRUD. 25 metrics over CRM, Books, Inventory, Projects, People and Desk, computed live from the product tables (no data copy). One table: `analytics_dashboards` (migration `analytics`).
- Trends (day/week/month buckets, empty buckets zero-filled, auto bucket by range, max 5 years / 400 points), breakdowns (groupBy, top 50), current-state snapshots (pipeline, receivables, payables, stock, open tickets, headcount), 30-day-vs-previous-30 overview cards.
- Saved dashboards (up to 12 widgets: number / bar / line / table), private by default, shareable by people with analytics.write.
- Web: Analytics section (Overview, Explore metrics, Dashboards, dashboard view). Charts are plain SVG/CSS; every chart has a data table. CSV download through the authenticated API.
- Tests: 7 new API tests (123 total API pass) and 1 new Playwright flow (20 total e2e pass).

**Access rules (enforced server-side)**
- Needs `analytics.read` AND the Analytics product grant. Each metric additionally needs its own product's read permission AND that product grant (an accountant with analytics + books only never sees CRM/Desk figures). Some metrics need more: billed time needs projects.write, approved leave people.write, payroll cost people.admin.
- Time logged is limited to the viewer's own entries unless they hold projects.write.
- Shared dashboards never reveal data: widgets the viewer cannot access are returned as `allowed:false` without results.
- SQL: metric definitions are fixed server-side text; only values (org, user, dates) are bound parameters; metric/groupBy/bucket are whitelisted. CSV cells starting with = + - @ are neutralised.

**Not done (honest list)**
- Metrics are fixed in code: no user-defined metrics, calculated fields, joins across products, or filters beyond groupBy/date range.
- No scheduled/emailed reports (needs SMTP), no widget drag-and-drop layout, no PDF export, no drill-down to the underlying records.
- Queries run on the live OLTP tables with existing indexes, no materialised views or caching. Fine at current scale, unmeasured on large tenants.
- Time bucketing and dates are in UTC; the fiscal-year/IST calendar is not handled.
- Hours logged is shown as minutes→"Xh Ym"; Books figures exclude GST (before-GST) except receivables/payables.
- Not built: Campaigns, WorkDrive, Sign, Forms, Automation, Creator, Mail; real SMTP still missing.

## Milestone 9 — Books completeness (credit/debit notes, bills from POs, salary payments): COMPLETE for the scope below

### Verified (executed)
- API `npm test`: **116/116** (6 new). Playwright `npm run test:e2e`: **19/19** (1 new). API `nest build`, web `tsc` and `next build` succeed.
- Covered: credit notes (CN-00001…) and debit notes (DN-00001…) against open invoices/bills with GST maths, balanced journals (Dr Sales + output GST / Cr AR; Dr AP / Cr the bill's account + input GST), outstanding = total − paid − credited honoured by payments, statuses (PARTIAL / PAID / new CREDITED), void with reversing journal and restored balance, **no over-crediting under 4 concurrent requests**, voiding an invoice with notes blocked, tenant isolation; bills raised from purchase orders (only received − returned − already-billed quantity, PO price, GST from the product, vendor auto-created from the supplier and reused, **concurrent requests bill once**, quantity released on draft delete or bill void, lines locked, **GRNI cleared instead of expensing**), debit note against a PO bill credits GRNI; GRNI report (PO-level unbilled vs ledger balance), payables aging; salary payments (finalized runs only, journal must exist, bank/cash account only, one per run, books.admin only, Dr Salaries Payable / Cr bank); **DB-level rules** (paid+credited ≤ total, billedQty ≤ receivedQty, note kind/amount CHECKs, notes undeletable and amount-immutable, salary payments immutable).

### Delivered
- DB: books_notes, books_note_lines, books_salary_payments; creditedPaise on invoices/bills; billedQty on PO lines; purchaseOrderId/poLineId on bills.
- API `/books`: credit-notes, debit-notes (list/create/get/void), purchase-orders/unbilled, bills/from-po, salary-payments (list/pay), reports/payables-aging, reports/grni. Receivables aging and dashboard now net of credit notes.
- Web: Credit notes, Debit notes, Bill from PO, Salary payments, plus Payables aging and GRNI reports; invoice/bill balances show credits.

### NOT done (do not treat as complete)
- No customer refunds or customer/vendor credit balances (a note cannot exceed the outstanding amount); no applying one note across several invoices; notes are issued immediately (no draft/approval); a credit note does not restock goods (use the Inventory customer-return flow separately) and a debit note does not move stock.
- PO bills use the PO price: no vendor-price variance, no 3-way match tolerance, no partial-quantity billing choice (all unbilled received goods are billed together), no landed cost. Stock received without a PO (direct receipts) credits GRNI but cannot be cleared by a PO bill — the GRNI report shows the difference; clear it with a manual journal.
- Salary payments book the payment only (no bank file/transfer, no per-employee payouts, no TDS/PF/ESI remittance, no part payments).
- Still missing in Books overall: bank reconciliation/statement import, recurring invoices, multi-currency, e-invoicing/e-way bills, GSTR filing formats, TDS, fixed assets/depreciation, budgets, period close/locking, PDF invoices and emailing, tax on credit-note GST reversal reporting beyond the totals.
- Amounts display in whole rupees in the web UI (pre-existing formatting); stored values are exact paise.

## Milestone 8 — Desk (support tickets, SLA, knowledge base): COMPLETE for the scope below (partial vs. full Desk spec)

### Verified (executed)
- API `npm test`: **110/110** (8 new Desk tests). Playwright `npm run test:e2e`: **18/18** (1 new Desk flow). API `nest build`, web `tsc` and `next build` succeed.
- Covered: ticket numbering (TKT-00001…), validation, role rules (read-only users cannot act and never see internal notes; SLA changes are admin-only; Desk product grant required; tenant isolation), replies emailed to the requester through the mail service (internal notes never are), first-response time recorded once, replying claims an unassigned ticket, status workflow with guard rules (cannot resolve before a reply, closed is final, reopen counted), compare-and-set transitions under concurrent requests, assignment limited to real Desk agents, queue views and search, SLA targets from policies (defaults seeded, recomputed when priority changes), breach detection, SLA/report numbers, canned replies, knowledge base draft/published visibility, **DB-level rules** (closed tickets immutable, messages append-only and blocked on closed tickets, status/resolved/closed consistency CHECKs).

### Delivered
- DB: desk_tickets, messages, sla_policies, canned, articles, sequences (CHECK constraints + triggers).
- API `/desk/*`: dashboard, reports/summary, agents, tickets (list/create/get/patch/assign/status/messages), SLA get/put, canned CRUD, knowledge-base CRUD.
- Web: Desk dashboard, ticket queue (Open/Mine/Unassigned/Past SLA/All + search + create), ticket page (conversation, reply / internal note / log customer reply, canned insert, status, priority, assignee, SLA badges), knowledge base, settings (SLA targets, canned replies), reports.

### Desk spec items NOT done (do not treat as complete)
- **No inbound channels**: no email-to-ticket, chat widget, phone, social or web form; tickets are created by agents, and customer replies are logged by hand. Outbound replies use the app's mail service, whose transport is still the dev log transport — **no real email is delivered until SMTP is configured**.
- No customer portal or public help centre (the knowledge base is internal), no attachments, no CSAT surveys, no merge/split/link of tickets, no tags/custom fields/ticket forms, no teams or round-robin/auto-assignment, no automation rules/escalations/macros beyond canned text, no business-hours or holiday calendars (SLA clocks are calendar minutes and do not pause while waiting on the customer), no breach notifications, no auto-close of resolved tickets, no time tracking or billing from tickets, no link to CRM contacts, and no live updates (pages need a refresh).

## Milestone 7 — People (HR: employees, leave, attendance, payroll): COMPLETE for the scope below (partial vs. full People spec)

### Verified (executed)
- API `npm test`: **102/102** (9 new People tests). Playwright `npm run test:e2e`: **17/17** (1 new People flow). API `nest build`, web `tsc` and `next build` succeed.
- Covered: employee numbering (EMP-0001…), sensitive-field privacy (salary/DOB/address visible only to the employee and People admins; HR with write access cannot set or change salary; colleagues get 404 and a safe directory), tenant isolation, duplicate email/login, reporting-line loop prevention, exit handling (reports move up, pending/future leave cancelled), working-day leave maths (weekends + holidays excluded, half days), balance reservation → approval → usage with a reconciling ledger, overlap rejection, **no overbooking under 4 concurrent requests**, who may decide (manager or HR; never your own unless admin; reject needs a note), cancel/return of approved future leave, adjustments that cannot drop below taken leave, idempotent yearly allocation, check-in/out rules, HR-only regularization with reasons, absent/weekend/leave classification, payroll proration for unpaid leave, redraft-while-draft, finalize-once, payslip privacy, **DB-level immutability** (leave ledger append-only, finalized payroll frozen, balance CHECKs), and Books journal (Dr Payroll Expense / Cr Salaries Payable, posted exactly once via the outbox).

### Delivered
- DB: hr_departments, employees, leave_types/balances/ledger/requests, holidays, attendance, payroll_runs/payslips, sequences (CHECK constraints + triggers).
- API `/people/*`: dashboard, me, directory, departments, employees (+exit), leave types/allocate/adjust/balances/requests/decision/cancel, holidays, attendance (check-in/out, month view, HR summary, regularize), payroll (draft/redraft/finalize/my payslips), unlinked-login picker.
- Integration: `people.payroll.finalized` outbox event → Books journal; new Books system accounts 5250 Payroll Expense and 2300 Salaries Payable.
- Web: People dashboard (check in/out), directory, employees list/detail/create/edit/exit with departments, leave (balances, request, team/all review, cancel, leave types, allocate), attendance (month view + HR summary + correction), holidays, payroll runs + payslips.

### People spec items NOT done (do not treat as complete)
- Recruitment/ATS, onboarding/offboarding checklists, performance reviews/goals, training, expense claims, shifts/rosters, geo/IP/biometric attendance, overtime, comp-off rules, leave carry-forward/encashment/accrual (balances are a flat yearly entitlement), probation/notice rules, org chart view, document storage, employee self-edit of their own profile.
- **Payroll is deliberately simple**: monthly gross ÷ working days with loss-of-pay for unpaid leave. No salary structure/components, PF/ESI/PT/TDS or any statutory computation, no bank files or payment, no payslip PDF, no reversal of a finalized run, no mid-month salary changes (the current salary is used), no arrears. **Not usable for real statutory payroll.**
- Attendance is self-reported check-in/out only; payroll does not use it (only approved unpaid leave reduces pay).
- Weekend rule is fixed to Sat/Sun; holidays are org-wide (no per-location calendars). Timezone comes from `ORG_TIMEZONE` (default Asia/Kolkata), not per org.
- Linking Projects capacity/utilization to leave and holidays is not done.

## Milestone 6 — Projects (tasks, time tracking, approval, billing): COMPLETE for the scope below (partial vs. full Projects spec)

### Verified (executed)
- API `npm test`: **93/93** (12 new Projects tests). Playwright `npm run test:e2e`: **16/16** (1 new Projects flow). API `nest build`, web `tsc` and `next build` succeed.
- Covered: visibility (non-members cannot even learn a project exists; tenant isolation), role rules (employees read-only; managers vs admins), project numbering, last-manager protection, task numbering that stays unique under 8 concurrent creates, assignee-may-only-move-own-task, comments, time validation (membership, closed projects, future dates, task/project match, **24 h/day cap enforced under 5 parallel requests**), open → submitted → approved/rejected workflow, all-or-nothing review, segregation of duties (nobody approves their own time except a Projects admin), rate snapshots at approval (member override > project default; non-billable = 0), billing that is exactly-once even with 4 concurrent requests, **invoiced time frozen in the API and by a database trigger**, Books draft invoice with the right hours/rates/GST (idempotent, reuses the client as a Books customer), retry after a failed Books delivery without double-billing, budget/utilization/summary reports, completion rules, DB CHECK constraints.

### Delivered
- DB: proj_projects, members, tasks, task_comments, time_entries, billing_batches, sequences (with CHECK constraints and an immutability trigger on invoiced time).
- API `/projects/*`: projects (PRJ-nnnnn), members (manager/member, per-person rate), tasks + comments, "my tasks", time entries, submit/review, billing (`GET/POST /projects/:id/billing|bill`), summary, utilization, dashboard, org people picker.
- Integration: `projects.time.billed` outbox event → Books customer (the project's client) + draft invoice (SAC 998311, 18% GST, quantity in hours), with the invoice linked back on the Billing tab.
- Web: Projects dashboard, project list/create, project page (overview with budget/billing KPIs, task board with status moves and comments, time, team, billing), weekly timesheet, approvals queue, utilization report. `/auth/me` user id is now used by the web app.

### Projects spec items NOT done (do not treat as complete)
- Gantt/timeline, milestones, task dependencies, subtasks, recurring tasks, labels/custom fields, file attachments, @mentions, notifications/email reminders, task time estimates vs actuals reporting beyond the board card, project templates, issue/bug tracker, kanban drag-and-drop (status moves use a select).
- Timers (start/stop), weekly timesheet grid, bulk edit; submitting is per-entry, there is no "week locked" state.
- Fixed-price/milestone billing, expenses, invoice from budget, retainer; only hourly billing. No credit/reversal if an invoiced entry was wrong (needs a Books credit note, which does not exist yet).
- Resource planning/capacity forecasts (utilization is historic only), holiday/leave awareness (needs People), cost rates / profitability (only billing rates exist), client portal.
- Project-level permissions beyond manager/member; archived projects cannot be reopened for billing corrections.

## Milestone 5 — Cross-product integration (outbox → Books): COMPLETE for the scope below

### Verified (executed)
- API `npm test`: **81/81** (6 new integration tests). Playwright `npm run test:e2e`: **15/15** (1 new cross-product flow), run repeatedly. API `nest build`, web `tsc` and `next build` succeed.
- Covered: a won CRM deal creates one Books customer + one draft invoice (18% GST on top, intra/inter-state by org state) exactly once even if the event is redelivered or the deal re-won; a second deal for the same account reuses the customer; inventory movements post journals so **the Books Inventory account always equals the stock valuation** (checked after receipts, shipments, returns, adjustments, direct issues and supplier returns); shipments post COGS and draft a sales invoice with product HSN/GST; retries with exponential backoff, dead-lettering after 5 attempts, admin visibility, tenant isolation of retry, recovery after fixing the cause; orgs without an active Books subscription are skipped; failures roll back atomically (no half-posted COGS) and never block or undo the inventory operation.
- **Bug found by the browser tests and fixed**: any failed or aborted `/auth/me` request in the app layout cleared the stored session and redirected to login, so an in-flight request aborted by navigation could log the user out. The layout now logs out only on a definitive 401 and shows a retry message for network/server errors.
- Edge case found and fixed: adding the new system accounts (Inventory, GRNI, COGS, Inventory Adjustments) to existing charts relocates a system account to the next free code if a custom account already holds the default code (previously it would have been silently skipped).

### Delivered
- **Outbox dispatcher** (`src/integration/outbox.service.ts`): in-process poller (`OUTBOX_POLL_MS`, default 2000, 0 disables), `FOR UPDATE SKIP LOCKED` claiming, each event handled in its own transaction together with its "published" flag, exponential backoff, dead-letter after 5 attempts, safe for multiple API instances.
- **Idempotency**: `integration_links` table (unique per org+key) records what each event produced.
- **Handlers** (`books-integration.service.ts`): CRM `crm.deal.won` → Books customer + draft invoice; `inventory.value` → journal (PO receipt/direct receipt: Dr Inventory Cr GRNI; supplier return: reverse; customer return: Dr Inventory Cr COGS; adjustments/direct issue: Inventory Adjustments); `inventory.so.shipped` → Dr COGS Cr Inventory + draft invoice for the shipped quantities.
- New default Books accounts: 1300 Inventory, 2050 Goods Received Not Billed, 5400 Inventory Adjustments; 5000 COGS is now a system account.
- Admin: `GET /admin/integration-events` and `POST …/:id/retry`, with an "Integration events" page (Admin menu).

### Integration items NOT done (do not treat as complete)
- Deals produce an invoice for the deal amount only — there is no CRM → Inventory sales order (deals have no product lines). Invoices are always drafts; nothing is auto-issued.
- No Books bill is created from a PO receipt; stock is credited to GRNI and **clearing GRNI against a vendor bill is a manual journal** for now. Returns and customer returns do not create credit/debit notes (there are none yet).
- Events are not back-filled: if Books is subscribed after events were delivered, earlier deals/movements are not replayed. Warehouse transfers have no accounting effect (single inventory account).
- Inventory partners, CRM accounts and Books parties are linked one-way (CRM/Inventory → Books) through `integration_links`; edits to the source record are not synced afterwards. Only Books is a consumer so far; the dispatcher is in-process (no Redis/queue broker, no external webhooks).
- Existing historical inventory (before this milestone) was never valued into Books.

## Milestone 4 — Inventory (stock ledger + orders): COMPLETE for the scope below (partial vs. full Inventory spec)

### Verified (executed)
- API `npm test`: **75/75** (17 new Inventory tests). Playwright `npm run test:e2e`: **14/14** (1 new Inventory flow). API `nest build`, web `tsc` and `next build` succeed.
- Covered: weighted-average valuation (value conserved, no rounding residue when emptied), parallel issues can never overdraw (8 concurrent → exactly 3 succeed), multi-line operations roll back atomically, transfers conserve qty and value, batch FEFO issuing that skips expired batches, batch identity/expiry preserved through transfers, serial uniqueness/exact-count/issue-once/re-receive, PO and SO lifecycles with gapless numbers, partial receipt/shipment, over-receipt blocked even under concurrency, returns at original cost, reorder → draft PO, reports reconcile (valuation = sum of levels, ledger sum = level), permissions, tenant isolation.
- **Database-enforced integrity** (migration `inventory`): stock qty/value never negative (CHECK), batch levels never negative, PO/SO line quantity bounds (received ≤ ordered, returned ≤ received), and the stock movement ledger is append-only (UPDATE/DELETE rejected by trigger) — verified with raw SQL that bypasses the app.
- UI bug found by the browser test and fixed: shared `Modal` could not scroll, so tall forms were unusable on short screens.

### Delivered
- DB: inv_categories, products, warehouses, partners, stock_levels, batches/batch_levels, serials, moves (immutable), purchase orders/lines, sales orders/lines, sequences.
- API `/inventory/*`: products (SKU/barcode unique, batch/serial tracking, GST/HSN, reorder level/qty, soft delete, barcode/SKU lookup), categories, warehouses, suppliers/customers, direct receipts/issues/transfers/adjustments (adjust = admin only, reason required), purchase orders (draft → placed → partial → received, return to supplier, cancel), sales orders (draft → confirmed → partial → fulfilled, customer returns, cancel), stock ledger, reports (valuation, stock summary, reorder, expiring), dashboard.
- Web: Inventory dashboard, products, stock (with receive/issue/transfer/adjust dialogs), warehouses, partners, purchase/sales orders (list, multi-line create, detail with place/confirm/receive/ship/return/cancel), stock ledger, reports (with one-click draft PO from reorder).

### Inventory spec items NOT done (do not treat as complete)
- FIFO/LIFO costing (only weighted average), stock-take/cycle-count sheets, bin/rack locations, product variants/kits/bundles, unit-of-measure conversion, price lists.
- Barcode *scanning/printing* (lookup by barcode exists; no label printing or camera scan), CSV import/export, product images, stock reservations/allocations against open sales orders (shipping checks stock at ship time only), backorders, drop-shipping, landed cost, supplier price history, auto-generated reorder POs on a schedule.
- Integrations: shipping a sales order does **not** yet create a Books invoice or COGS journal, receiving a PO does not create a Books bill/inventory-asset journal, and CRM deals do not create sales orders. The Books ↔ Inventory link is the next integration to build through the outbox.
- Partners are inventory-local (not shared with Books parties or CRM accounts). Orders cannot be edited after placing/confirming; payments/prices on orders carry no tax.
- Warehouse transfers are instantaneous (no in-transit state).

## Milestone 3 — Books (accounting core + GST): COMPLETE for the scope below (partial vs. full Books spec)

### Verified (executed)
- API `npm test`: **58/58** (17 new Books tests). Playwright `npm run test:e2e`: **13/13** (2 new Books flows). Both builds succeed.
- Covered: GST maths (CGST/SGST vs IGST, integer rounding), invoice/bill lifecycle with gapless numbering, ledger postings, partial/full payments, overpayment + concurrent-payment protection (6 parallel payments → only 2 succeed), void via reversing entry, manual journals, reports reconciling (TB balanced, balance sheet balanced, GST net payable, GL running balance, AR aging), date filters, tenant isolation, permissions.
- **Database-enforced integrity** (migration `journal_integrity`): one-sided lines CHECK; deferred trigger rejects unbalanced entries at commit; posted journal entries/lines are immutable (UPDATE/DELETE rejected) — verified by raw-SQL tests that bypass the app.

### Delivered
- DB: books_accounts, parties, invoices(+lines), bills(+lines), payments, expenses, journal entries/lines, sequences; Organization.stateCode.
- API `/books/*`: chart of accounts (default Indian COA, custom accounts), customers/vendors (GSTIN format + state validation), invoices & bills (draft → issue/approve → paid, edit/delete drafts only), payments received/made, expenses, manual journal + reversal, reports (trial balance, P&L, balance sheet, general ledger, receivables aging, GST summary), dashboard.
- Money is integer paise; amounts capped at ₹10,000 crore so JSON numbers are exact; totals are always computed server-side.
- Web: Books dashboard, invoices/bills (list, line-item form with live tax preview, detail with issue/pay/void), customers, vendors, payments, expenses, chart of accounts, journal (+manual entry), reports; Organization settings page (GSTIN/state); `/auth/me` now returns org GSTIN/state.

### Books spec items NOT done (do not treat as complete)
- Estimates, quotations, sales orders, recurring invoices, credit notes, debit notes, purchase orders.
- Bank accounts management/import and bank reconciliation; multi-currency; TDS; GST returns filing (GSTR-1/3B export), e-invoicing/e-way bill, reverse charge, cess; HSN/GST master data; invoice PDF/email; item catalogue (lines are free-form).
- Period close / fiscal-year lock; opening balances import; cash-flow statement; edit of parties in UI (API supports PATCH); inter-product integrations (CRM→Books customer/quote from won deals — the `crm.deal.won` outbox event is still unconsumed; Books→Inventory; Projects→Books).
- Bills allow a single expense account per bill; payments cannot be reversed/deleted (a correcting journal is needed); manual-journal reversal is the only unposting path besides voiding unpaid documents.

## Milestone 2b — Auth/Admin UI + CRM UI completion: COMPLETE

### Verified (executed)
- API: `npm test` → **41/41** pass (added resend-verification).
- Browser: `npm run test:e2e` (Playwright, Edge) → **11/11** pass against a real API + Postgres (test DB `globalminds_test`) + production web build: register/login/logout, weak-password validation, protected-route redirect, forgot/reset password, email verification (+ banner), MFA enrol + login with TOTP, invitation accept + restricted nav, custom role, product deactivation, API key, CRM custom field → lead → edit → activity → convert → win deal → dashboard, account related records, deals board stage move, CSV import.

### Delivered
- Public pages: forgot password, reset password, verify email, accept invitation; "Forgot password?" link; email links now carry the web URL (`/reset-password?token=…`).
- Security page: MFA setup with QR code + manual key, enable/disable, session list/revoke. Verification banner + `POST /auth/resend-verification`.
- Admin UI: users (manage roles/products, suspend, invite, pending invitations), roles (view, create custom with own-permission checkboxes, delete), product activation, API keys (shown once).
- CRM UI: record detail pages for leads/contacts/accounts/deals (fields, custom fields, edit, delete, convert, stage change, activity timeline, related contacts/deals on accounts), custom-field admin page, custom fields in all create/edit forms, closed records read-only.
- E2E-only mailbox endpoint `/__test/mail`, registered only when `ENABLE_TEST_MAILBOX=true` (app refuses to boot with it in production).

### Still open (unchanged from before unless noted)
- Email delivery is still the log transport (needs SMTP credentials). SSO not built; email verification is not enforced at login.
- Edit forms cannot clear a field (blank = unchanged). Tokens in browser storage (see TECHNICAL_DECISIONS #8). No dark theme / shared `packages/ui`. Responsive layout only lightly checked (no mobile nav). No component-level (React Testing Library) tests.
- All earlier CRM gaps (email/WhatsApp/calls/meetings, territories, custom modules, record-level ownership) remain.

## Milestone 2 — CRM core: COMPLETE for the scope below (partial vs. full CRM spec)

### Verified (executed)
- `npm test`: **40/40 pass** (26 auth/admin + 14 CRM) on real PostgreSQL. A test caught a real bug (DTO `undefined` fields overwriting existing values on update/rescoring) — fixed.
- `nest build` / `next build` succeed. Browser-verified: created a lead in the UI (score 55), converted it (account+contact+deal created), moved the deal to WON on the board; `crm.deal.won` outbox event confirmed in DB.

### Delivered
- DB (migration `crm`): crm_accounts, crm_contacts, crm_leads, crm_deals, crm_activities, crm_custom_fields (all org-scoped, soft-delete, indexed).
- API `/crm/*` (Swagger `/docs`): CRUD + search/filter/sort/pagination for leads, contacts, accounts, deals; lead scoring (rule-based) and conversion (transactional); lead assignment (direct/round-robin); deal stages with LOST-reason rule and WON outbox event; pipeline + weighted forecast; activities/tasks (call/meeting/note/task) linked to records, complete/overdue; custom fields (text/number/date/boolean, required) validated on writes; CSV import (validation report, 5000-row cap) and export (formula-injection safe); dashboard aggregates. Permissions `crm.read/write/admin` + product-access guard.
- Web: CRM dashboard, leads (search, filter, paging, create, convert, delete, import/export), contacts, accounts, deals kanban (stage change), activities. Shared `components/ui.tsx` (Modal, FormModal, DataTable, Kpi, useList).

### CRM spec items NOT done (do not treat as complete)
- Email integration, WhatsApp, call management telephony, meeting scheduling/calendar sync (need provider credentials / not built).
- Territory management, workflow automation (belongs with Automation product), custom *modules*, CRM-specific role UI, per-record ownership restrictions (all crm.read users see all records), edit/detail pages in the UI (API supports them), custom-field admin UI, contact/account detail timelines in UI, UI e2e tests (Playwright).
- Converted-deal → Books integration (event is emitted; no consumer yet).


## Milestone 1 — Foundation + Central Auth & Admin core: COMPLETE (backend + minimal web UI)

Repository was empty at start; this is the first milestone.

### Verified (actually executed)
- `npm test` (apps/api): **26/26 e2e tests pass** against real PostgreSQL 18 (registration, Argon2id, login, lockout, refresh rotation + reuse detection, logout, reset, email verify, MFA, invitations, RBAC, last-admin guard, product (de)activation, audit, API keys, tenant isolation, forged tokens).
- `nest build` + `next build` succeed; API served from `dist/` returns `/health` ok, Swagger at `/docs`, Helmet headers present.
- Browser check: login as seeded demo owner → dashboard shows real counts from the DB and 14 products.

### Not done / honest gaps
- **Docker Compose is written but untested** (no Docker on this machine). Local Postgres uses `embedded-postgres` (`npm run db:start`). Redis, MinIO not used yet.
- Email: only a log transport; real SMTP needs `SMTP_*` credentials (not wired).
- SSO (OIDC/SAML) not implemented. Email-verification is not enforced at login.
- Web UI: login, register, dashboard, product switcher, users & invitations, audit log only. No invite-accept page, password-reset page, MFA setup page, roles/products/API-key admin screens, dark theme, shared `packages/ui` components yet (UI uses Tailwind directly).
- `apps/admin`, `services/*`, `packages/*` are empty placeholders. Playwright and React Testing Library tests not written. No refresh-token cookie use from the web app (tokens kept in storage; see TECHNICAL_DECISIONS.md).
- Product modules (CRM … Mail), integrations, outbox worker: **not started**. Only the `outbox_events` table exists.
- 14 business products + Admin (the "15th") — Admin is the central panel, not a catalog product.

## M11 — Campaigns (email marketing, templates, segments, send, tracking, analytics): COMPLETE for the scope below

**Built**
- DB (migration `campaigns`): `campaign_campaigns`, `campaign_templates`, `campaign_segments`, `campaign_segment_members`, `campaign_sends`, `campaign_events`, `campaign_sequences` (all org-scoped, indexed); reverse relations on `crm_contacts`.
- API `/campaigns/*`: campaigns CRUD + send + analytics; templates CRUD (single default enforced); segments CRUD + member refresh computed from CRM contacts via JSON conditions; event tracking beacon (`POST /campaigns/events/track`, public). Guards: `campaigns.read/write/admin` + `campaigns` product grant; tenant isolation; completed/sending campaigns immutable; a template in use cannot be deleted; a segment in use cannot be deleted.
- Web: campaigns list/create/detail (status badges, send, delete), templates, segments (with refresh), analytics (KPIs + per-campaign table); sidebar + product switcher entries.
- Tests: 12 new API e2e tests (135 total API pass) and 1 new Playwright flow (21 total e2e pass). `nest build`, `next build` succeed.

**Access rules (enforced server-side)**
- Needs `campaigns.{read,write,admin}` AND the Campaigns product grant. Tenant isolation via JWT org + active membership (shared platform guard).

**Not done (honest list)**
- Real email delivery (SMTP not wired; send marks sends as SENT and records SENT events), open/click tracking pixels are accepted but not yet embedded in emails, scheduling (scheduledAt stored but not honored by a scheduler), A/B testing, automation/nurture journeys, unsubscribe handling, conversion tracking, CRM contact sync beyond segment membership.

## M12 — WorkDrive (document management: folders, files, versions, shares, activity): COMPLETE for the scope below

**Built**
- DB (migration `workdrive`): `wd_folders` (hierarchical), `wd_files`, `wd_file_versions` (immutable version history), `wd_shares`, `wd_activity`, `wd_sequences` (all org-scoped, indexed).
- API `/workdrive/*`: folders CRUD (create/rename/move/delete with non-empty guard), files CRUD + upload (versioning: same name = new version) + download, shares CRUD (share file or folder with org user, VIEWER/EDITOR roles), activity log, search. Guards: `workdrive.{read,write,admin}` + `workdrive` product grant; tenant isolation.
- Web: WorkDrive file/folder list with breadcrumb navigation, folder entry, file detail (versions, shares, activity, download), upload form, share form; sidebar + product switcher entries.
- Tests: 8 new API e2e tests (143 total API pass) and 1 new Playwright flow (22 total e2e pass). `nest build`, `next build` succeed.

**Access rules (enforced server-side)**
- Needs `workdrive.{read,write,admin}` AND the WorkDrive product grant. Tenant isolation via JWT org + active membership (shared platform guard).

**Not done (honest list)**
- Real file storage (MinIO not wired; `storageKey` is recorded but files are not actually stored/retrieved from object storage), document preview, real-time collaboration, team folders beyond org-wide sharing, file restore from version, search across full text content.

## M13 — Flow cron scheduling (FLOW-06): COMPLETE

**Built**
- `schedule.interval` trigger: time-based flows that run on a configurable interval (1–525600 minutes).
- `FlowDef.cron` and `FlowDef.nextRunAt` fields (migration `20261224050000_flow_cron`).
- `FlowService.enqueueScheduled()`: called from the outbox poll loop, creates PENDING flow runs for due scheduled flows and advances `nextRunAt`.
- Scheduled flows re-check owner permissions on every run; only `notify` and `webhook` actions are allowed (no record-dependent actions like `crm_task`, `desk_ticket`, `project_task`).
- Placeholder validation rejects `{{field}}` in scheduled flow actions (no record data available).
- Validation: cron interval must be a positive integer between 1 and 525600 minutes.
- Tests: 2 new API e2e tests (cron schedules run on interval + skip when inactive; scheduled flows reject record-only actions).

**Access rules**
- Scheduled flows need `automation.write` (the trigger's own product permission is not checked since there's no record). Notify recipients need the trigger's product permission.

**Not done**
- Cron expression parsing (only fixed-minute intervals supported).
- No UI for scheduling flows yet (API only).
