# Architecture overview (M1)
Modular monolith: `AuthModule`/`AdminModule` today, one Nest module per product later, communicating via domain events (transactional outbox table already present) — never via another module's tables.
Request path: Helmet → throttler → JwtAuthGuard (JWT + live session + ACTIVE membership) → PermissionsGuard (permission keys, product access) → controller → service (all queries scoped by token org).
Data: see `apps/api/prisma/schema.prisma`. Permissions are `<product>.<read|write|admin>` and `admin.*`.
Auth: see TECHNICAL_DECISIONS.md #4. Full docs set is tracked in TASK_TRACKER.md.
