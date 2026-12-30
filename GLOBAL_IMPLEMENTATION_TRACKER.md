> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](PROGRESS.md). This page is kept as history and may be wrong.

# Implementation tracker

Updated 2026-12-24. No product covers the whole brief, so each is PARTIALLY COMPLETED. API tests: 340 of 340 passing in 54 suites; 55 browser tests passing. Permissions follow the pattern `<product>.read / write / admin`; endpoints are in docs/API_DOCUMENTATION.md and tables in apps/api/prisma/schema.prisma.

| Product | Status | Not yet implemented |
|---|---|---|
| CRM | PARTIALLY COMPLETED | Meetings/calls as their own records, contracts, sales cadences, enrichment, email/WhatsApp/telephony sync, stage-entry rules, territory hierarchy, custom modules and layouts |
| Books | PARTIALLY COMPLETED | GSTR-3B, TDS/TCS, cess, reverse charge, e-invoice and e-way bill, bank feeds, split matching, refunds, landed cost, multi-company consolidation |
| Inventory | PARTIALLY COMPLETED | Reservations, in-transit transfers, backorders, drop-ship, demand forecasting beyond restock hints, supplier performance |
| People | PARTIALLY COMPLETED | Org chart view, training, encashment, comp-off, payroll reversal, statutory returns and tax declarations |
| Projects | PARTIALLY COMPLETED | Portfolios and programmes, risks, discussions, calendar, critical path, drag-and-drop board, task attachments, templates |
| Desk | PARTIALLY COMPLETED | Departments/teams, escalation rules, custom ticket fields, omnichannel beyond email/widget/portal |
| Campaigns | PARTIALLY COMPLETED | SMS/WhatsApp, landing pages, drip campaigns and journeys, attribution |
| Analytics | PARTIALLY COMPLETED | Data connectors and imports, ETL, warehouse, row-level security, embedding, PDF export, natural-language questions without an AI key |
| Sign | PARTIALLY COMPLETED | Signature fields stamped into the PDF, parallel signing options to be confirmed, certificate-based authentication |
| WorkDrive | PARTIALLY COMPLETED | Comments, version comparison, approvals, retention and expiry, full-text/semantic search, OCR |
| Forms | PARTIALLY COMPLETED | Drag-and-drop builder, signature field, themes, templates, payments, custom domains, versioning |
| Automation | PARTIALLY COMPLETED | Drag-and-drop canvas, parallel branches, delayed steps, templates, version history |
| Creator | PARTIALLY COMPLETED | Page designer, custom functions, public forms, per-field permissions, environments and versioning |
| Mail | PARTIALLY COMPLETED | Receiving external mail (IMAP), domains, rules, shared mailboxes, aliases, rich-text editor |
| Expense | PARTIALLY COMPLETED | Corporate card feeds, multi-level approvals, receipt OCR without an AI key |
| Recruit | PARTIALLY COMPLETED | Hiring approval step, recruitment campaigns, referral tracking, resume parsing and matching |
| Billing | PARTIALLY COMPLETED | Payment collection, dunning, tiered pricing, multi-currency, revenue recognition |
| Commerce | PARTIALLY COMPLETED | Payments and refunds, persistent cart and recovery, SEO, themes, gift cards, loyalty, multi-store, marketplace |
| AI | PARTIALLY COMPLETED | Agent builder and marketplace, RAG and vector search, more than one model provider, prompt versions, evaluation, quotas, MCP |

Detailed build list and external blockers: MISSING_FEATURES.md.

## Enterprise requirements
Status: NOT STARTED · PARTIALLY COMPLETED · VERIFIED (automated tests pass)

| Requirement | Status | Evidence or blocker |
|---|---|---|
| App name and menu customization | VERIFIED | `test/menu.e2e-spec.ts`, `tests/e2e/gap-screens.spec.ts` |
| Custom modules | PARTIALLY COMPLETED | `test/creator.e2e-spec.ts`; no layouts or dashboards |
| Custom fields | PARTIALLY COMPLETED | `test/custom-fields.e2e-spec.ts`, `test/custom-values.e2e-spec.ts`; CRM, invoices, products, tickets, employees. Columns and CSV export for the last four. No formulas, lookups, field security or filtering by field |
| Custom layouts | NOT STARTED | |
| Custom code sandbox | NOT STARTED | Needs an isolated runtime |
| Branding and white label | PARTIALLY COMPLETED | Colour and name; no logo or domains |
| Organization hierarchy, intercompany | NOT STARTED | Branches only; needs accounting rules |
| Multi-tenancy | PARTIALLY COMPLETED | Shared database; no row-level security |
| Scale and reliability | PARTIALLY COMPLETED | `scripts/backup.mjs` restore check run by hand; one short read-only load test; no scheduled backups |
| Workflow engine | PARTIALLY COMPLETED | `test/automation.e2e-spec.ts`; no visual branching or versions |
| AI platform | PARTIALLY COMPLETED | `test/ai.e2e-spec.ts`; needs a real provider |
| Industry solutions | NOT STARTED | |
| Integrations | PARTIALLY COMPLETED | Third-party connectors need accounts |
| Data governance | PARTIALLY COMPLETED | `test/compliance.e2e-spec.ts` |
| Security | PARTIALLY COMPLETED | No SAML, SCIM or alerting; no external test |
| Analytics | PARTIALLY COMPLETED | `test/analytics.e2e-spec.ts` |
| Developer platform | PARTIALLY COMPLETED | API docs, keys, webhooks |
| Mobile | PARTIALLY COMPLETED | Responsive web; no native apps |
| Marketplace | NOT STARTED | |
| Globalization | PARTIALLY COMPLETED | India only for tax |
| External portals | PARTIALLY COMPLETED | Link-based customer views only |
| Operations monitoring | NOT STARTED | Health check only |
| Future technology | NOT STARTED | Not evaluated |
