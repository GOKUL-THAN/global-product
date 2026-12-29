# Global Minds Business Suite
Multi-tenant SaaS suite (modular monolith: NestJS API + Next.js web, PostgreSQL, Prisma). **Status: not production ready.** [PROGRESS.md](PROGRESS.md) is the only current status file; [OWNER_ACTIONS.md](OWNER_ACTIONS.md) lists what needs the owner.

## Products delivered
Global CRM, Global Books, Global Inventory, Global Projects, Global People, Global Desk, Global Campaigns, Global WorkDrive, Global Sign, Global Analytics, plus Global Admin (central control). Centralized authentication, multi-tenancy, RBAC, product switching, cross-product outbox integration, and dashboards over live data.

## Run locally (Node 22+)
```
npm install
npm run db:start            # terminal 1: local PostgreSQL on :54329 (leave running)
cp .env.example apps/api/.env
npm run db:migrate          # terminal 2
npm run db:seed             # demo org "Acme Demo Pvt Ltd" (local-dev password)
npm run dev                 # API  http://localhost:4000  (Swagger /docs)
npm run dev:web             # Web  http://localhost:3000
npm test                    # API tests (creates DB globalminds_test)
npm run test:parallel       # the same API tests in three parts at once
npm run build               # API + web production build
npm run test:e2e            # Playwright e2e (Edge) — builds, starts Postgres/API/web itself
```

Stop: Ctrl+C in each terminal.

## Test accounts (seed, local-dev only)
`owner@acme-demo.test`, `sales@acme-demo.test`, `accounts@acme-demo.test`, `hr@acme-demo.test`, `support@acme-demo.test`, `employee@acme-demo.test` — password from `SEED_DEMO_PASSWORD`; without it the seed generates a random one and prints it once. No password is kept in the source.

## Notes
- Docker Compose (`docker-compose.yml`) is written but unverified (no Docker on the dev machine); use `npm run db:start` for local Postgres.
- Email uses a log transport until `SMTP_*` credentials are provided. Single sign-on (OpenID Connect) has only been tested with a local stand-in.
- Uploaded files are stored in `.data/files` (`STORAGE_DIR`); back them up with the database. Signing links appear in the API console until SMTP exists.
- Architecture: `docs/architecture/SYSTEM_ARCHITECTURE.md`. Status and gaps: `PROGRESS.md`.

## Phase 6 additions
Expense claims, Recruit, payroll components and Forms. After pulling, run `npx prisma migrate deploy` in `apps/api`. Browser tests: `npm run test:e2e`.

## Integrations and public pages
- API keys: Admin → API keys; send `Authorization: Bearer gmk_…`. Webhooks: Admin → Webhooks.
- Public pages: `/help/{org-slug}`, `/careers/{org-slug}`, plus quote, file and rating links created inside the app.
- Production files (unverified): `docker-compose.prod.yml`, `infrastructure/`. Backup (needs PostgreSQL client tools): `npm run backup`; check it restores: `node scripts/backup.mjs verify <folder>`.
