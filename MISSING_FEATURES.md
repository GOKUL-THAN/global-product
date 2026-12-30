> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](PROGRESS.md). This page is kept as history and may be wrong.

# What is missing (audit of 2026-12-24)

Method: searched the schema, API routes and web code for each feature. "Missing" means no
implementation was found; features already present were not all re-tested.

## A. Built on 2026-12-24 (API tests in `apps/api/test/batch3` to `batch5`)

- CRM: duplicate lead/contact finder and merge; competitor on deals.
- Commerce: product reviews, shown after staff approval.
- Notifications: each person can mute modules.
- Books: opening-balance import (CSV).
- Inventory: scheduled auto-reorder, raising purchase requests that still need approval.
- People: employees edit their own contact details; holidays per work location; monthly leave accrual.
- Projects: repeating tasks; @mentions in comments; cost per hour and margin (managers only).
- Desk: split a message into a new ticket.
- Recruit: candidate tags (talent pool) and "referred by".
- Billing: move list-price subscribers to a new plan price.
- Commerce: order confirmation email; shopper password reset and account deletion.
- Expense: warning when the same receipt file is used twice.
- Automation: optional run-history retention (`FLOW_RUN_RETENTION_DAYS`; unset keeps everything).

The new screens are clicked through in `tests/e2e/gap-screens.spec.ts`.

## B. Built from the former "still missing" list (API tests in `apps/api/test/gap-*.e2e-spec.ts`)

CRM stage rules and territory tree; GSTR-3B, reverse charge, cess, split bank match, signed-off
reconciliation, refunds and unapplied credit, consolidation; in-transit transfers, reservations,
backorders, drop-ship, landed cost; leave encashment, comp-off, geo/IP attendance, payroll reversal,
training; critical path, task files, board drag-and-drop; support teams, escalation, ticket forms;
drip journeys, landing pages; analytics time zone, caching and PDF; signing from WorkDrive;
WorkDrive text search, comparison, retention; parallel flow paths and Creator triggers; Creator
rules, pages, public forms and file fields; mail rules and group addresses; referrals; AI
instruction versions; removal of stored files with their records and a storage quota. New apps:
Bookings, Chat, Surveys. GST rules should be checked by an accountant.

Still open: see section 4 of [docs/ZOHO_COMPARISON.md](docs/ZOHO_COMPARISON.md).

## C. Needs an account, key or server from the owner

Code can be written but not verified without these: email (SMTP/IMAP), payment gateway,
SMS/WhatsApp, telephony, Claude API key, live OIDC/SAML provider and SCIM, object storage
(S3/R2), antivirus server, GST e-invoice and e-way bill portals, bank feeds, DSC/Aadhaar
eSign, Redis, a Docker/production host with domain and certificates.

## D. Separate products

See sections 2 and 3 of [docs/ZOHO_COMPARISON.md](docs/ZOHO_COMPARISON.md).
