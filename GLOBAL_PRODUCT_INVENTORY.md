# Product inventory

Generated 2026-12-24. Page counts come from the web app, operation counts from the running API.

| Product | Route | Route exists | Pages | API operations | Own API test files |
|---|---|---|---|---|---|
| CRM | `/crm/dashboard` | yes | 13 | 61 | crm-quotes.e2e-spec.ts, crm.e2e-spec.ts |
| Books | `/books/dashboard` | yes | 22 | 77 | books-notes.e2e-spec.ts, books-recon.e2e-spec.ts, books.e2e-spec.ts |
| Inventory | `/inventory/dashboard` | yes | 13 | 72 | inventory.e2e-spec.ts |
| People | `/people/dashboard` | yes | 13 | 58 | people.e2e-spec.ts |
| Projects | `/projects/dashboard` | yes | 6 | 39 | projects.e2e-spec.ts |
| Desk | `/desk/dashboard` | yes | 6 | 32 | desk-extras.e2e-spec.ts, desk.e2e-spec.ts |
| Campaigns | `/campaigns` | yes | 5 | 18 | campaigns.e2e-spec.ts |
| Analytics | `/analytics/overview` | yes | 6 | 23 | analytics.e2e-spec.ts, executive.e2e-spec.ts |
| Sign | `/sign` | yes | 4 | 23 | sign.e2e-spec.ts |
| WorkDrive | `/workdrive` | yes | 3 | 23 | workdrive.e2e-spec.ts |
| Forms | `/forms` | yes | 2 | 7 | covered by shared suites |
| Automation | `/automation` | yes | 3 | 10 | automation.e2e-spec.ts |
| Creator | `/creator` | yes | 2 | 15 | creator.e2e-spec.ts |
| Mail | `/mail` | yes | 1 | 15 | mail.e2e-spec.ts |
| Expense | `/expense` | yes | 3 | 19 | covered by shared suites |
| Recruit | `/recruit` | yes | 3 | 21 | covered by shared suites |
| Billing | `/billing` | yes | 3 | 15 | billing.e2e-spec.ts |
| Commerce | `/commerce` | yes | 2 | 13 | commerce.e2e-spec.ts |
| AI | `/ai` | yes | 1 | 11 | ai.e2e-spec.ts |

## Shared platform

| Shared part | State |
|---|---|
| Launcher (Global One) | Dashboard with favourites and recently used; no custom app arrangement or quick-create |
| Admin | Organization, users, invitations, roles, products, audit log, API keys, webhooks; no teams or device management |
| Identity | Password, TOTP MFA (can be required), sessions, OIDC sign-on; no SAML, SCIM or ABAC |
| Connect | API keys, webhooks with retry, integration event admin; no catalogue of external apps |
| Search | Permission-aware search and command shortcut; no full-text index, semantic search or history |
| Notifications | In-app with live updates, system email when SMTP is set; per-module muting; no push, SMS or WhatsApp |
| Marketplace | Not built |
