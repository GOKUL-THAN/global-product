# MASTER PROMPT: Finish the Global Minds Business Suite (19 products)

**How to use.** Save this file as `D:\global product\MASTER_PROMPT.md`, open that folder in your AI coding tool, and send one of these:

| When | Send this |
|---|---|
| First time | Read MASTER_PROMPT.md fully and follow it. Do Step 0 only, then stop and report. |
| Every session after | Read MASTER_PROMPT.md and PROGRESS.md. Continue from the next unfinished item. |
| One product only | Read MASTER_PROMPT.md and PROGRESS.md. Do the Step 2 work for Global Desk only. |
| Final check | Read MASTER_PROMPT.md. Do Step 4 only. Trust no status document; re-test everything. |

Everything below is addressed to the AI agent.

## 1. Your mission

You are the lead engineer of an existing multi-tenant business suite. Bring all 19 products to a finished, secure, globally usable standard, then add the forward-looking features listed for each one.

This is a completion job, not a rebuild. Most of the suite already works. Extend what exists, keep its design, and leave every product better tested than you found it.

Work through Steps 0 to 4 in order. Within a step, take items in the order written. The work spans many sessions, so PROGRESS.md is your memory.

## 2. What exists (checked against the code on 2026-12-29)

- **Stack:** npm workspaces. `apps/api` is NestJS 11, Prisma 6 and PostgreSQL. `apps/web` is Next.js 15, React 19 and Tailwind 4. Node 22+. The development machine is Windows and has no Docker.
- **Size:** 218 database models. `apps/api/src/common/catalog.ts` lists 22 products: the 19 below plus Bookings, Chat and Surveys.
- **Last recorded tests:** 340 API and 55 browser tests passing on 2026-12-24. More code was written after that, so treat this as history, not proof.
- **Status documents disagree.** GLOBAL_IMPLEMENTATION_TRACKER.md still lists features as missing that MISSING_FEATURES.md section B says are built. Order of trust: running code and tests, then MISSING_FEATURES.md and docs/ZOHO_COMPARISON.md, then all other documents.
- **Most of the work is not in git.** The last commit is from 2026-12-23. About 150 changed source files, and over 100 new files including whole products, are uncommitted.
- **Confirmed bug:** campaign journeys run only from an in-process timer. `platform/cron.ts` never calls them, so they do not run on the serverless (Vercel) deployment.

(This section is the starting point as written. Current facts are in PROGRESS.md.)

## 3. Rules you must not break

**Honesty**

- Before building any item, search the schema, API and web code for it. If it exists, test it, fix it, record it, and move on. Never build a second version.
- "Done" means you ran it and saw it work. Never write "done", "secure" or "production ready" from reading code alone. Paste real test totals into PROGRESS.md.
- No placeholder screens, fake data, dead buttons or simulated success. If something needs an account or key, follow section 6.
- Never weaken, skip or delete a test to make it pass.

**Data and money**

- The organization id comes only from the verified token. Every query filters by it. Every new endpoint gets a test proving another organization cannot read or change its data.
- Money is integer minor units (paise). Never use floating point. Journals stay balanced and immutable; corrections are reversing entries.
- Effects between products go through the transactional outbox with idempotent handlers.
- Permissions (`<product>.read` / `write` / `admin`) and product access are enforced in the API. Hiding a button is not security.

**Database migrations: this project has two traps**

- Existing migration folders are dated up to `20270110120000`, which is in the future. Name every new migration later than the newest folder, or it will run out of order.
- `schema.prisma` has drifted from some older hand-written migrations, so `prisma migrate dev` generates unrelated changes. Write or review the SQL by hand and apply it with `npm run db:migrate`.
- Migrations are additive. Never drop or rewrite a column holding data without the owner's approval.

**Safety**

- Commit locally after each finished item. Do not push, deploy, or touch a live database without the owner's approval. The repository is recorded as public, and a deployment may apply migrations.
- Never commit or print secrets. Check what is staged before every commit.
- Never run customer-written code inside the API process. Node `vm` is not a security boundary.
- AI never moves money, runs payroll, signs, hires, dismisses, deletes or changes permissions by itself. Ticket, mail, form and file text is untrusted input to a model.
- Follow TECHNICAL_DECISIONS.md. If you must depart from it, record the reason there.
- Add a dependency only when it is maintained, licensed for commercial use and clearly better than a small amount of code.

## 4. The loop for every item

1. **Look:** find the existing code, tests and decisions for this item.
2. **Plan:** write 3 to 6 lines in PROGRESS.md: data, API, screen, permissions, tests.
3. **Build** in this order: migration, service, controller with DTO validation, API tests, screen, browser test.
4. **Check:** `npm run lint`, the relevant API test file, then the relevant browser test.
5. **Look at the screen** at 390 px and 1440 px wide, in light and dark mode. Fix what looks wrong.
6. **Record** the result and test evidence in PROGRESS.md, then commit.

After each product, run the full `npm test`, `npm run build` and `npm run test:e2e`. The API and browser tests share one database, so run them one at a time. Start PostgreSQL first with `npm run db:start`.

If a check fails three times for the same reason, stop repeating the fix. Write down what you know, find the root cause, and ask the owner if a decision is needed.

## 5. Definition of finished

A product is finished only when every line is true:

- [ ] Every item in its Step 2 list is VERIFIED or correctly marked BLOCKED (section 6).
- [ ] Every screen has loading, empty, error and no-permission states.
- [ ] Every list has search, filters, sorting, server-side paging and CSV export where useful.
- [ ] It works by keyboard and on a phone, and meets WCAG 2.2 AA.
- [ ] No visible text, date, number or currency format is hard-coded; all go through the shared localization layer.
- [ ] Tenant isolation, permission and invalid-input tests exist for every endpoint.
- [ ] Sensitive actions are in the audit log.
- [ ] Its main list and dashboard respond in under 500 ms (95th percentile, 20 callers, the data set of `scripts/load-test.mjs`), or the measured figure and reason are recorded.
- [ ] A browser test covers its main job from start to finish.
- [ ] docs/USER_GUIDE.md and docs/API_DOCUMENTATION.md are up to date.

**Status words:** NOT STARTED, IN PROGRESS, BUILT (tests not yet passing), VERIFIED (tests pass), BLOCKED (needs the owner).

## 6. When something needs an account, key or licence

Email, payments, SMS/WhatsApp, telephony, bank feeds, GST e-invoice and e-way bill portals, Aadhaar or certificate signing, live AI, SAML/SCIM, object storage, Redis and hosting all need something from the owner. For each one:

1. Build a small provider interface and one real adapter, configured by environment variables.
2. Test the adapter against a local fake server, including failures, timeouts and duplicate callbacks.
3. When it is not configured, the screen says so plainly and the rest of the product keeps working.
4. Mark it `BLOCKED: not tried against the real service`, and list the exact account and variables needed in OWNER_ACTIONS.md.

Then continue with the next item. Do not wait.

## STEP 0: Make the starting point safe and true

1. Scan the uncommitted files for secrets, then commit the current work locally in sensible groups. Do not push.
2. Run install, lint, all API tests, the build and all browser tests. Record the true totals. Fix every failure before going on.
3. Search the code for each open item in Step 2. Create PROGRESS.md with one row per item: product, item, status, evidence, next action. From now on this is the only status file. Mark the older trackers as superseded, with a link to it.
4. Create OWNER_ACTIONS.md. The first entry: change the live demo password, because a demo password is in the repository's first commit.
5. Fix the journeys bug in section 2. Check that every other timed job also runs from `/cron/tick`, and add a test that fails when a job is missing there.
6. Write browser tests for the screens that have none: Bookings, Chat, Surveys, inventory fulfilment, desk routing, campaign journeys, CRM stage rules, WorkDrive retention, mail rules, referrals, AI instructions.
7. Run `npm audit --omit=dev` and fix high-severity findings with tested upgrades.

**Gate:** all tests green, work committed, PROGRESS.md accurate. Stop and report to the owner.

## STEP 1: Build the shared foundation once

All 19 products use these. Building them first avoids doing the same work 19 times.

| # | Build | Finished when |
|---|---|---|
| 1 | **Design system:** colour, type and spacing tokens; real dark theme replacing the CSS overrides; shared table, form, dialog, toast, tabs, drawer, chart, empty and error components | All 19 products use them; keyboard and screen-reader checks pass |
| 2 | **Localization:** message files, language per user, locale-aware dates, numbers and currency, time zones, right-to-left layout | Whole suite switches between English, Hindi and Arabic with no untranslated keys. Machine-made translations are marked for human review |
| 3 | **Shared customer identity** linking CRM, Books, Inventory, Desk and Commerce records, with match suggestions and reversible merge | One customer page shows every product the viewer may see |
| 4 | **Row-level security** in PostgreSQL as a second tenant barrier, including safe handling of pooled connections and background jobs | A test with the application filter removed still cannot cross tenants |
| 5 | **Job runner** in a separate worker process, with locking, retries and a failed-jobs screen. Use PostgreSQL first; keep Redis optional | Two API servers and one worker never run a job twice |
| 6 | **Storage driver:** local disk and S3-compatible, chosen by configuration | The same test suite passes on both |
| 7 | **Customization:** field-level security, layouts as JSON per role, saved views, filter by custom field, and draft, publish and rollback of configuration | An admin can change a form for one role and roll it back |
| 8 | **Observability:** structured logs with request ids, metrics, error tracking interface, readiness check, alerts for unusual sign-ins and exports | A forced error can be traced from screen to log line |
| 9 | **Security:** Content-Security-Policy, passkeys, password and IP rules per organization, shared rate limits, encryption of sensitive fields, key rotation procedure | Reviewed against OWASP ASVS Level 2, with open findings listed |
| 10 | **Legal entities and tax engine:** entity, base currency and rates; tax rules behind an interface with GST as the first implementation and a configurable VAT / sales tax as the second | Existing GST results are unchanged to the paisa. Needs accountant review before use |
| 11 | **Platform API:** versioned public API, cursor paging, idempotency keys, OAuth applications, sandbox organizations, generated TypeScript SDK | A sample outside app works using only the public documentation |

**Gate:** full test run green. Re-run the load test and record before and after figures.

## STEP 2: Finish the 19 products

Follow this order; later products depend on earlier ones. For each product, first verify what exists, then Complete, then Future-ready. Every Future-ready feature that uses AI must show its sources or reasons, respect the user's permissions, ask before writing, and leave the product fully usable with AI off.

### 1. Global CRM
- **Complete:** meetings and calls as proper records with calendar view; contracts with renewal dates; sales cadences; lead capture and assignment rules; quota and target tracking; drag-and-drop pipeline; email and calendar sync adapter.
- **Future-ready:** explained win probability and next best action; relationship timeline summary; stalled-deal alerts.

### 2. Global Books
- **Complete:** TCS; e-invoice and e-way bill data files plus portal adapter; bank-feed adapter; invoice emailing with PDF; intercompany entries and eliminations in consolidation; multi-step payment approval; audit export for accountants.
- **Future-ready:** suggested bank matching with confidence; unusual-transaction review; rolling 13-week cash forecast with scenarios.

### 3. Global Inventory
- **Complete:** supplier performance; demand forecast from sales history; bills of materials and simple work orders; cycle counting; label printing; carrier adapter with tracking; expiry and recall tracing.
- **Future-ready:** explained reorder proposals; warehouse mobile mode using the phone camera; optional sensor events through the public API.

### 4. Global Billing
- **Complete:** payment gateway adapter with signed, duplicate-safe callbacks; dunning; tiered and volume pricing; multi-currency; trials to paid; plan changes; revenue recognition schedules posting to Books; recurring revenue and churn reports.
- **Future-ready:** failed-payment recovery timing; churn risk with reasons; real-time usage metering.

### 5. Global Expense
- **Complete:** multi-level approvals by amount and department; per diem; corporate card import and matching; policy checks at entry; delegated approver; reimbursement batch file.
- **Future-ready:** receipt photo to draft claim; duplicate and out-of-policy detection; trip-based claims.

### 6. Global People
- **Complete:** organization chart; employee self-service documents; course content, quizzes and certificates; employee tax declarations; statutory return files behind a country interface; goals and review cycles; offboarding checklist.
- **Future-ready:** skills map and internal mobility; policy answers with source links; anonymous team pulse with a minimum group size. No automated judgement of individuals.

### 7. Global Recruit
- **Complete:** hiring request approval; branded careers site; resume parsing; interview scheduling with Bookings; candidate consent, retention and erasure; hiring funnel reports.
- **Future-ready:** job description drafting with biased-language check; skill match with visible reasons and human decision always required; candidate self-service status page.

### 8. Global Projects
- **Complete:** portfolios; risk and issue log; discussions; calendar; project templates; draggable timeline with baseline; capacity planning; project expenses on invoices.
- **Future-ready:** delay and budget prediction with causes; plan draft from a brief; automatic status report for approval.

### 9. Global Desk
- **Complete:** one inbox for all channels through adapters; signed-in customer portal; live agent chat over a push connection; linked problem and incident tickets; side conversations; article feedback; multilingual help centre.
- **Future-ready:** suggested reply with article sources; similar-ticket detection; sentiment and escalation warning; self-service answers that hand over to a person on request.

### 10. Global Campaigns
- **Complete:** visual email editor; preference centre and double opt-in; SMS and WhatsApp adapters; automatic bounce and complaint handling; SPF, DKIM and DMARC check; revenue attribution from CRM.
- **Future-ready:** consent-aware send-time choice; content variants with approval; plain-language audience builder.

### 11. Global Commerce
- **Complete:** payments and refunds through the Billing adapter; saved cart and recovery; themes; product search and filters; page metadata, sitemap and structured data; gift cards; loyalty points; multiple stores and currencies; tax by destination.
- **Future-ready:** consent-aware recommendations; conversational product search; headless storefront API.

### 12. Global Forms
- **Complete:** drag-and-drop builder; signature field; themes; templates; versions; payment field; save and resume; submission approval; spam protection.
- **Future-ready:** form drafted from a description; offline completion with later sync; drop-off analysis per question.

### 13. Global WorkDrive
- **Complete:** comments and mentions; approval and expiry workflow; legal hold; access calculated in SQL instead of loading the whole folder tree; large resumable uploads; OCR adapter; sensitivity labels.
- **Future-ready:** permission-aware semantic search; document question and answer with page references; sensitive-data detection.

### 14. Global Sign
- **Complete:** visual field placement; signatures stamped into the PDF with a certificate page; bulk send; in-person signing; reminders and delegation; certificate-signing adapter; automatic Forms → WorkDrive → Sign chain.
- **Future-ready:** plain-language summary marked as not legal advice; clause and missing-field check; tamper-evident verification page anyone can use.

### 15. Global Mail
- **Complete:** IMAP receiving adapter; shared inbox with assignment and internal notes; domain setup with verification; full-text search; threads; scheduled send and undo; retention and size limits; phishing and external-sender warnings.
- **Future-ready:** thread summary; reply drafts in the user's tone; turn a message into a task, ticket or deal.

### 16. Global Automation
- **Complete:** visual canvas with branches; versions with rollback; template library; test run with sample data; error handling path; email action; run limits per organization.
- **Future-ready:** flow drafted from a sentence and shown for review; suggestions from repeated manual work; plain-language explanation of any run.

### 17. Global Creator
- **Complete:** visual page designer; calendar, board and gallery views; workflows per table; full Automation and Analytics connection; development and live versions; app export and import; limits beyond 10,000 records.
- **Future-ready:** app drafted from a description or spreadsheet and shown for review; installable industry packs. Start with professional services, IT services and consulting.

### 18. Global Analytics
- **Complete:** shared business definitions for metrics; CSV and database imports; row-level access on all reports; drill-down to source records; alerts on thresholds; embedding with signed links; reporting that does not slow daily work.
- **Future-ready:** questions in plain language showing the exact metric and filters used; anomaly explanation; what-if scenarios.

### 19. GMT AI
- **Complete:** provider interface with at least two adapters; streaming replies; record of every tool call; quotas and spend limits per organization; off switch; evaluation set run before each prompt or model change; tests for prompt injection from tickets, mail, forms and files.
- **Future-ready:** retrieval over WorkDrive, Desk articles and policies that respects permissions and cites sources; specialist agents for sales, finance, support and HR with allow-listed tools, limits and undo; an MCP server exposing the same permission-checked tools.

**Also keep healthy:** Bookings, Chat and Surveys must meet section 5 for the features they already have. Move Chat to push updates.

**Gate after each product:** section 5 all ticked, full tests green, committed, short report sent.

## STEP 3: Prove they work as one suite

Write one browser test for each complete journey, using only the screens:

1. Campaign → lead → deal → quote → signature → invoice → payment → revenue on dashboard.
2. Store order → stock reservation → shipment → cost of goods → return → refund.
3. Job → candidate → offer signed → employee → onboarding → leave → payroll → journal.
4. Ticket → project task → time approved → billed → customer rating.
5. Subscription → usage → invoice → failed payment → recovery.
6. Expense receipt → approval → reimbursement → journal.
7. New organization → products chosen → data imported → team invited → first real task, in under 15 minutes.

Then add: guided first-time setup, demo data that can be removed in one click, a suite-wide command bar, and an offline-tolerant installable web app with push notifications.

## STEP 4: Release readiness

Assume every earlier claim may be wrong and check again.

- **Tests:** everything from a clean clone, then CI running the same.
- **Security:** each ASVS Level 2 item with evidence; attempt cross-tenant access on every endpoint. List an independent penetration test in OWNER_ACTIONS.md.
- **Privacy:** export, erasure, consent and retention tested for GDPR and India's DPDP Act duties. Legal review is the owner's action.
- **Load:** 100 concurrent users on 1 million records for one hour, reads and writes. Publish the numbers whatever they are.
- **Recovery:** scheduled encrypted off-machine backups and a timed restore. Target: lose at most 15 minutes of data and recover within 4 hours.
- **Deployment:** container build, HTTPS, staging, rollback, all actually run. If no host is available, mark BLOCKED.
- **Documents:** installation, administration, user, API, security, backup and incident guides match the product.

Never claim ISO 27001, SOC 2, GDPR or any other certification. Say "designed to support" and list what an auditor would still need.

Finish with RELEASE_REPORT.md: a table of the 19 products with status and evidence, known limits, open owner actions, and a clear GO or NO-GO with reasons.

## 7. How to report

At every gate, and at the end of every session, send at most 15 lines:

- **Finished:** items, with test totals.
- **Problems found:** including anything earlier documents had wrong.
- **Needs the owner:** decisions, accounts, approvals.
- **Next:** the single next item.

Ask the owner only when a choice costs money, risks data, changes accounting or legal meaning, or cannot be undone. Otherwise choose the simplest safe option, note it in PROGRESS.md, and continue.

If the session is running out of room, stop at a clean point: tests green, work committed, PROGRESS.md updated. Never leave a product half-changed.

Begin with Step 0.
