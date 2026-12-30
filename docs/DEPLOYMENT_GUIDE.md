# Deployment

- Vercel demo: [deployment/VERCEL.md](deployment/VERCEL.md). Demo only: uploads are temporary and background jobs run daily.
- Long-running host: `docker-compose.prod.yml` and `infrastructure/` exist but have **never been built or run**.

## Upgrading
1. Back up the database (`node scripts/backup.mjs`, needs `pg_dump`; never tested).
2. Deploy the API. `vercel-build` applies migrations; elsewhere run `npx prisma migrate deploy` in `apps/api`.
3. Deploy the web app.
4. Check `GET /health`.

Migration `20261224120000_compliance` only adds tables and one permission, granted to the Organization Admin role of existing organizations.

## Cold starts
On serverless hosting the first request after a quiet period took about 11 seconds for `/health` on the demo (measured once, 2026-12-23). The web app now explains the wait and the sign-in page warms the API. A long-running host removes it.

## Backups

`npm run backup` (or `node scripts/backup.mjs <folder>`) writes the database and uploaded files to `backups/<time>/`. Then
`node scripts/backup.mjs verify backups/<time>` restores into a temporary database, compares row and
file counts, and drops it (the database user needs permission to create databases).

It needs PostgreSQL client tools at least as new as the server (`PG_BIN` to choose them). Backups hold
business data unencrypted: copy them off the machine to encrypted storage.
