# Global Minds Business Suite — System Architecture

_Describes what is in the repository on 2026-12-23. Anything marked **planned** is not built._

## 1. Repository analysis
| Area | State |
|---|---|
| Built | Central auth and Admin, CRM, Books, Inventory, Projects, People, Desk, Campaigns, Analytics, WorkDrive, Sign (each partial against the full spec; see `TASK_TRACKER.md`) |
| Not started | Forms, Automation, Creator, Mail |
| Size | Modular monolith API, one web app, PostgreSQL migrations, API and browser test suites |
| Empty placeholders | `apps/admin`, `services/`, `packages/*`, `infrastructure/*` |
| Version control | Git repository with no commits yet |

## 2. Architecture
```
Browser ──> Next.js web (:3000) ──REST + JWT──> NestJS API (:4000) ──Prisma──> PostgreSQL
Signer (no login) ──> /sign-document ──link token──┘        │
                                                            ├─> StorageService ──> local disk
                                                            └─> outbox_events ──> in-process dispatcher ──> Books
```
- **Modular monolith.** One folder per domain under `apps/api/src`. Shared concerns (guards, audit, mail, storage) are in `src/common`.
- **Module boundaries.** Cross-product writes go through the transactional outbox. Known exceptions: Analytics reads product tables directly (read-only), and Campaigns reads CRM contacts to build segments.
- **Differences from the requested stack:** no shadcn/ui, TanStack Query, Zustand, WebSockets, Redis or MinIO in use. Admin is part of `apps/web`, not a separate app.

## 3. Roadmap
1. Forms (public forms, file upload through `StorageService`, responses, export).
2. Automation (triggers from outbox events, actions, execution history, webhooks).
3. Real SMTP transport (needs provider credentials); unlocks delivery for Sign, Campaigns, Desk and auth mail.
4. Mail and Creator.
5. Platform hardening: Redis-backed rate limiting and queues, S3/MinIO storage driver, malware scanning, backups.
6. Shared UI package, dark theme, mobile navigation.
7. Deployment: verified Docker images, Nginx with TLS, CI, security review.

## 4. Folder structure
```
apps/api/      src/<domain>/, prisma/ (schema, migrations, seed), test/
apps/web/      src/app/ (routes), src/components/, src/lib/
tests/e2e/     Playwright flows
scripts/       local PostgreSQL launcher
docs/          architecture and other documentation
.data/         local database and uploaded files (git-ignored)
```

## 5. Dependencies
API: NestJS 11, Prisma 6, `@node-rs/argon2`, jsonwebtoken, otplib, class-validator, helmet, throttler, multer (via platform-express).
Web: Next.js 15, React 19, Tailwind 4, qrcode. Tests: Jest, Supertest, Playwright (Edge).

## 6. Local infrastructure
Node 22+ and `embedded-postgres` on port 54329. `docker-compose.yml` defines PostgreSQL, Redis and MinIO but has never been run (no Docker on the development machine) and has no API or web containers.

Settings for files: `STORAGE_DIR` (default `.data/files`), `MAX_UPLOAD_MB` (default 25). Database and file directory must be backed up together.

## 7. Database architecture
- One schema, shared by all tenants; every tenant table has `organizationId`. UUID keys.
- Table prefixes give domain namespaces: `crm_`, `books_`, `inv_`, `proj_`, `hr_`, `desk_`, `campaign_`, `analytics_`, `wd_`, `sign_`.
- Money is integer paise (`BigInt`).
- Integrity that must not depend on application code is in the database: balanced journals, append-only ledgers and audit trails, frozen records, partial unique indexes.
- **Not done:** PostgreSQL row-level security. Isolation relies on every query filtering by organization.

## 8. Security architecture
- Argon2id passwords, TOTP MFA (secrets encrypted with AES-256-GCM), rotating refresh tokens with reuse detection, per-request session check.
- Global guards: rate limit, JWT, permissions plus product grant. The organization comes only from the signed token.
- Uploads: size limit, type detected from content, executables blocked, server-generated keys, downloads sent as attachments.
- Public signing: 256-bit random link token, stored only as a hash, rotated on reminder.
- **Known gaps:** web tokens live in browser storage; no SSO; email verification not enforced at login; no malware scanning; no application-level encryption of files at rest; TLS, secrets management, backups and DPDP processes (consent, erasure, breach notice) are not implemented.
