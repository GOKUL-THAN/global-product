# Master architecture

Written 2026-12-24.

## As built
- Modular monolith: `apps/api` (NestJS, Prisma, PostgreSQL) and `apps/web` (Next.js, React, Tailwind).
- One organization id on every business record, taken from the token, never from the request.
- Permissions enforced in the API (`<product>.read / write / admin`), plus product activation per organization.
- Cross-product effects go through a transactional outbox with idempotent handlers and retry.
- Money is stored as integer paise; journals are balanced and immutable at database level.

## Record ownership
CRM owns sales relationships, Books accounting, Inventory stock, People employees, Billing
subscriptions, Commerce storefront orders. Links between them are kept in `IntegrationLink`.
There is no single shared customer record across CRM, Books, Inventory, Desk and Commerce yet.

## Next, in order
1. Shared customer identity (links across the five customer records), because more integrations depend on it.
2. Job queue (Redis) in place of in-process timers, before running more than one API server.
3. Object storage for uploaded files, and removal of files with their records.
4. Full-text search index.
5. Database row-level security as a second tenant barrier.

Services will not be split out until a measured load or team reason appears.

## Tenancy
### Today
- One PostgreSQL database, shared by all tenants. A tenant is an `Organization`.
- Records carry `organizationId`; services filter by it. Isolation is enforced in application code
  and covered by end-to-end tests, not by the database.
- Registration provisions a tenant. One person can belong to several and switch between them.
- Per tenant: roles, products, audit log, branding, AI settings, webhooks, API keys, SSO.

### Recommendation
Keep the shared database. Schema or database per tenant multiplies migration and operating cost and
is justified only by a customer's contract or residency rule.

Next, in order:
1. PostgreSQL row-level security as a second barrier behind the application filters.
2. Per-tenant storage quotas and rate limits.
3. A dedicated deployment (same code, own database) for customers who require isolation.

## Layers in the 2035 brief
| Layer | State |
|---|---|
| Business applications | 19 products present; gaps in GLOBAL_IMPLEMENTATION_TRACKER.md |
| Platform services | Identity, admin, search, notifications, webhooks, workflow exist inside the monolith; marketplace and observability do not |
| Intelligence | One assistant and rule-based insights |
| Infrastructure | Single-server deployment files; nothing distributed |
| Extensibility | Creator, custom fields, API keys, webhooks |
