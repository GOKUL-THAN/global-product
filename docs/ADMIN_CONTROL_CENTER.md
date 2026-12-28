# Admin Control Center

Centralised monitoring and control of the Student and Teacher portals, built on the existing
Next.js + Prisma + JWT stack.

## What it adds

| Area | Where |
|---|---|
| Analytics dashboard (users, logins, attendance, assignments, exams, performance, health) | `/admin` (`components/admin/ControlCenter.tsx`, `lib/adminAnalytics.ts`) |
| Student / teacher monitoring with alert flags | `/admin/monitoring`, `GET /api/admin/monitoring` |
| Per-user dashboard view, edit, status/role, unlock, sign-out-everywhere, delete | `/admin/users/[id]`, `/api/admin/users/[id]` (+ `/actions`) |
| Create teacher accounts (as well as students) | `/admin/users`, `POST /api/admin/users` |
| Searchable, filterable, exportable audit log | `/admin/audit-logs`, `GET /api/admin/audit-logs[/export]` |
| Security centre: suspicious IPs, locked accounts, notifications | `/admin/security`, `/api/admin/alerts` |
| Teacher change approvals | `/admin/approvals`, `POST /api/teacher/change-requests`, `/api/admin/change-requests` |

## Audit log

Every record stores user id and role, action, entity, previous and new value, timestamp, IP,
device/browser and status (`SUCCESS`, `FAILURE`, `DENIED`). Recorded: sign-in, sign-out, failed and
blocked sign-ins, lockouts, account create/update/delete, role and status changes,
attendance, assignment create/grade/submit, exam submission, profile updates, exports.
Secrets (passwords, tokens) are redacted before writing. `src/lib/db.ts` rejects any
update or delete of `AuditLog` rows, and no API exposes one.

## Security controls

- RBAC enforced in every API through `requirePermission` (new permissions: `monitoring:read`,
  `security:manage`, `approvals:review`). Only a Super Admin can touch admin accounts, change roles,
  delete accounts; nobody can change their own role or status.
- Lockout after `LOGIN_MAX_ATTEMPTS` (5) failed sign-ins for `LOGIN_LOCKOUT_MINUTES` (15).
- No authenticator-app (two-factor) step: sign-in uses a password only.
- Admin sessions are server-side records: `ADMIN_SESSION_HOURS` (12) absolute, `ADMIN_IDLE_MINUTES` (60)
  idle timeout, revocable, and revoked on logout.
- `ADMIN_ALLOWED_IPS` (comma separated) restricts the admin host to listed addresses.
- State-changing API calls with a cross-site `Origin` are rejected (middleware).
- Admin and public sign-in remain separated by hostname (`admin.*` or `ADMIN_HOSTS`).

## Database

New columns on `User`, `Session`, `AuditLog` and a new `ChangeRequest` table are additive. They were
applied with `IF NOT EXISTS` SQL because the live database has `Enquiry` columns that
`schema.prisma` does not define, so `prisma db push` would drop them. Reconcile that drift before
using `db push` on this database.

## Not covered by application code

- Backups and point-in-time recovery: use the database provider's (Neon) backup/restore.
- Encryption at rest and in transit: provided by Neon and Vercel (TLS).
