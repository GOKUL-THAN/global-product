# Vercel demo deployment

For demos only. Uploaded files are temporary, and background jobs run after changes plus once a day.
Use a host with a long-running server and a persistent disk for real data.

## 1. Database
Create a PostgreSQL database (for example Neon, from the Vercel project's Storage tab). Copy two connection strings:
the pooled one and the direct (unpooled) one.

## 2. API project (Root Directory `apps/api`)
Settings -> Environment Variables:

| Name | Value |
|---|---|
| `DATABASE_URL` | pooled connection string |
| `DIRECT_URL` | direct connection string, used to apply migrations during the build |
| `JWT_ACCESS_SECRET` | random, 32+ characters |
| `JWT_REFRESH_SECRET` | a different random value, 32+ characters |
| `CRON_SECRET` | a third random value; Vercel sends it to `/cron/tick` |
| `WEB_ORIGIN` | the web project's address, without a trailing slash |
| `COOKIE_PATH` | `/api/auth` |

A random value in PowerShell:

```powershell
$b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

Then redeploy. The build applies database migrations. Check `/health`.

## 3. Web project (same repository, Root Directory `apps/web`)

| Name | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `/api` |
| `API_PROXY_TARGET` | `https://global-product-api.vercel.app` |

Deploy, then make sure the API's `WEB_ORIGIN` matches the web address and redeploy the API if it changed.

## Limits
- Uploads are capped at 4 MB and can disappear at any time (WorkDrive, Sign, ticket attachments).
- Time-based work (billing, mail retries, overdue ticket alerts, scheduled flows) runs once a day.
- Rate limits are per instance, and proxied visitors can share one limit.
- Preview deployments of the API also run migrations: give Preview its own database, or set the variables for Production only.
