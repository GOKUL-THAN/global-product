# Environment variables

Example file: [`../.env.example`](../.env.example). Never commit real values.

## API
| Name | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | yes | — | PostgreSQL connection |
| `DIRECT_URL` | Vercel | `DATABASE_URL` | Unpooled connection for migrations at build |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | yes | — | 32+ characters, different |
| `MFA_ENCRYPTION_KEY` | recommended | refresh secret | Encrypts MFA secrets |
| `ACCESS_TTL_SECONDS`, `REFRESH_TTL_DAYS` | no | 900, 7 | Token lifetimes |
| `WEB_ORIGIN` | in production | `http://localhost:3000` | Allowed browser origin, links in mail |
| `API_PUBLIC_URL` | for tracking and SSO | — | Public API address |
| `COOKIE_PATH` | behind a proxy | `/auth` | `/api/auth` when the web app proxies the API |
| `API_PORT` / `PORT` | no | 4000 | Listen port |
| `STORAGE_DIR`, `MAX_UPLOAD_MB` | no | `.data/files`, 25 | Uploads |
| `THROTTLE_LIMIT`, `AUTH_THROTTLE_LIMIT` | no | 100 per minute | Rate limits |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `MAIL_DAILY_LIMIT` | for real mail | log only | Outgoing mail |
| `MAIL_LOG_BODY` | no | off | `true` writes unsent mail, links included, to the log on a development machine. Ignored in production |
| `REQUIRE_EMAIL_VERIFICATION` | no | off | Needs working mail |
| `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_DAILY_LIMIT` | for GMT AI | off | Assistant |
| `CLAMAV_HOST`, `CLAMAV_PORT` | no | off | Upload scanning |
| `CRON_SECRET` | serverless | — | Protects `/cron/tick` |
| `OUTBOX_POLL_MS`, `BILLING_POLL_MS`, `DESK_AUTOCLOSE_DAYS` | no | see code | Background jobs |
| `ORG_TIMEZONE` | no | `Asia/Kolkata` | Business dates for organizations that have not chosen a time zone |
| `WEBHOOK_ALLOW_PRIVATE`, `ENABLE_TEST_MAILBOX` | never in production | off | Local testing only |
| `SEED_DEMO_PASSWORD` | seeding | random, printed once | Demo users' password |

## Web
| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | API address the browser calls (default `http://localhost:4000`) |
| `API_PROXY_TARGET` | Proxy `/api/*` to this address |
| `NEXT_DIST_DIR` | Build folder (used by the browser tests) |
