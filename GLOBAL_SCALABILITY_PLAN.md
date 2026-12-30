# Scalability and reliability plan

**One short load test has been run (below). No capacity in users is known.**

## Limits visible in the code
- Scheduled jobs run inside the API process, so two API servers would repeat them.
- Uploads are stored on local disk.
- No shared cache or queue; events use a database outbox.
- Some lists and reports load up to thousands of rows and aggregate in the application.

## Order of work
1. Backups: `npm run backup`, then `node scripts/backup.mjs verify <folder>` restores into a temporary
   database and compares row and file counts. Tried on a near-empty PostgreSQL 17 database (2026-12-24).
   Still needed: scheduling, off-machine encrypted copies, point-in-time recovery, a timed restore of
   real-sized data, and PostgreSQL 18 client tools for the local dev database. Proposed targets to agree:
   recovery point 15 minutes (point-in-time recovery), recovery time 4 hours.
2. Load test with seeded data (for example 100 users, 1 million records); record slow queries.
3. Add the indexes and pagination that test shows are needed.
4. Run jobs in one separate worker, then add API instances behind a load balancer.
5. Object storage for uploads; connection pooling.
6. Metrics, logs, traces and alerts.

Read replicas, partitioning, caching, event streaming and service splitting wait for measurements
that call for them. Docker Compose, Nginx and CI files exist and have never been run.

## First load test (2026-12-24)
`node scripts/load-test.mjs`. AMD Ryzen 5 5500U with Radeon Graphics, 12 threads, 16 GB, with the load generator,
API and PostgreSQL all on that one machine, one API process. Made-up data for the organization tested:
100,000 contacts, leads and tickets and ledger entries, 50,000 invoices, 20,000 products; a second
organization holds as much again. Each address was called for 5 seconds. Failed requests: 0.

95th percentile response time in milliseconds, before and after the two fixes:

| Address | 1 user before | 1 user after | 20 before | 20 after |
|---|---|---|---|---|
| `/auth/me` | 41 | 50 | 104 | 143 |
| `/crm/dashboard` | 335 | 296 | 1661 | 1521 |
| `/crm/leads?page=1&pageSize=15` | 80 | 94 | 261 | 272 |
| `/crm/leads?page=500&pageSize=15` | 85 | 95 | 234 | 328 |
| `/crm/leads?q=Lead123` | 257 | 244 | 2282 | 2071 |
| `/crm/contacts?page=1&pageSize=15` | 209 | 204 | 907 | 1138 |
| `/crm/contacts/duplicates` | 509 | 536 | 3681 | 5308 |
| `/desk/dashboard` | 222 | 84 | 409 | 688 |
| `/desk/tickets?page=1&pageSize=20&view=all` | 213 | 231 | 1055 | 1349 |
| `/desk/tickets?view=all&q=number%20999` | 241 | 236 | 2548 | 2395 |
| `/inventory/products?page=1&pageSize=15&q=Product%2099` | 77 | 79 | 259 | 379 |
| `/inventory/dashboard` | 1018 | 52 | 7452 | 212 |
| `/books/invoices?page=1&pageSize=15` | 105 | 154 | 263 | 331 |
| `/books/dashboard` | 374 | 558 | 1651 | 1813 |
| `/books/reports/trial-balance` | 251 | 276 | 1298 | 1498 |
| `/books/reports/receivables-aging` | 2392 | 498 | 19563 | 1888 |
| `/search?q=Last42` | 500 | 465 | 1525 | 1620 |
| `/analytics/overview` | 1165 | 1166 | 3263 | 3802 |
| `/executive/summary` | 1142 | 365 | 8830 | 4938 |

Fixed: receivables ageing and the stock figures on two dashboards now add up in the database.
Each figure comes from a single 5-second run. Addresses whose code did not change moved by up to about
50% between the two runs, so only the large differences mean anything.
Still slow with 20 callers: analytics overview, executive summary, CRM duplicate finder and searches.
Under that load the background event job sometimes could not get a database connection; it retries.

What this does not show: capacity in users, behaviour over hours, writes, stock or payroll data, or a
production server.

## Size tiers and scenarios in the brief
The tiers (1–50, 50–500, 500–10,000 and 10,000+ users) are targets. None is measured.

| Scenario | State |
|---|---|
| 1. 25 subsidiaries, five countries | Cannot pass: no company groups |
| 2. 20,000 employees | Not tested; SSO exists, no SCIM |
| 3. Private cloud deployment | Not tested |
| 4. Customized CRM | Partly: fields yes; layouts and configuration versions no |
| 5. Company-wide AI analysis | Not tested |
| 6. 100,000 business events | Not tested; outbox has idempotency and retry |
