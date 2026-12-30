# Enterprise roadmap

Written 2026-12-24 against the code. "Exists" means found in the code; it does not mean it meets
every point of the brief. The brief is a multi-year programme, so it is delivered in increments.

## Where the code stands

| Area in the brief | Today | Main gap |
|---|---|---|
| Custom modules | Creator app: tables, typed fields, links, formulas, sharing, reports | No layouts, views, workflows or dashboards per table |
| Custom fields | 11 types, defaults, required, show-when on CRM, invoices, products, tickets, employees | Other records; dependent dropdowns, formulas, field security, filtering by field, CRM list columns and export |
| Layouts | None | All of it |
| Business logic | Flow automation; arithmetic formulas. No user code runs | Sandboxed functions |
| Branding and navigation | Colour; app name; menu rename, reorder, hide | Logo, domains, email and report branding, favourites |
| Organization hierarchy | Flat branches; separate organizations | Legal entities, intercompany, consolidation |
| Multi-tenant | Shared database, organizationId on records | See GLOBAL_MASTER_ARCHITECTURE.md |
| Workflow engine | Flows, approvals, retries, schedules | Visual branching designer, parallel paths, versioning |
| AI | Assistant with permissioned tools and confirm-before-write | See GLOBAL_AI_STRATEGY.md |
| Industry solutions | None | See GLOBAL_INDUSTRY_SOLUTIONS.md |
| Integrations | REST, API keys, webhooks, OIDC sign-in | SAML, SCIM, OAuth apps, third-party connectors |
| Data governance | Compliance product, organization export, audit log | Classification, retention rules, masking, legal hold |
| Security | See GLOBAL_SECURITY_STRATEGY.md | |
| Analytics | Dashboards, custom metrics, schedules | Semantic model, warehouse, scenario planning |
| Developer platform | API docs, API keys, webhooks | SDKs, sandbox tenants, plugins |
| Mobile | Responsive web with a service worker | Native apps, push, offline data |
| Marketplace | None | All of it; needs publisher review and billing |
| Localization | GST India, currency and state settings | Languages, time zones, other tax regimes |
| Reliability and operations | Health check | See GLOBAL_SCALABILITY_PLAN.md |
| External portals | Customer-facing project, ticket, order and share links | Signed-in customer, vendor and partner portals |

## Order of work

1. **Customization:** field security, then layouts, then saved views.
2. **Structure:** legal entities and cost centres that records actually reference, before any consolidation.
3. **Operability:** backup with tested restore, separate job worker, metrics, load test.
4. **Identity:** SCIM and SAML.
5. **Industry templates** built from 1 and 2.
6. **Marketplace and developer platform**, only once extensions have a safe execution boundary.

Needs decisions or accounts from the owner: hosting target, payment and messaging providers,
AI provider, countries to support, and who reviews marketplace submissions.

## Later additions named in the brief
Chat, meetings, calendar, learning, knowledge, portal, ITSM, facilities, procurement, legal,
maintenance, quality and fleet: none started. Reuse first (Desk for ITSM and its knowledge base,
purchase requests for procurement, Sign and Compliance for legal). Commercial plans: subscription and
entitlement records exist; metering, trials, contracts and payment collection do not.
