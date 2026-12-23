# Architecture (as built) — 2026-12-23
Modular monolith: one API process, one web app, one PostgreSQL database.

```
Browser ── Next.js (3000) ── REST/JSON ── NestJS API (4000) ── PostgreSQL
                                             ├─ local disk object storage
                                             ├─ SMTP (when configured)
                                             └─ Anthropic API (when configured)
```
## Request path
Rate limit → `JwtAuthGuard` (token, live session, active membership) → `PermissionsGuard` (permission, product access, optional verified email) → validation (unknown fields rejected) → service (record-level rules) → Prisma.

## Modules
`apps/api/src/<product>`; shared code in `common/` (access, audit, notifications, mail, storage, sequences). Products talk through services for reads and through the transactional outbox (`integration/`) for effects.

## Not present
Redis, job queue, separate workers, WebSocket/SSE, API versioning, request tracing, central logging, metrics. The web app does not use Shadcn, TanStack Query, React Hook Form, Zod or Recharts.
