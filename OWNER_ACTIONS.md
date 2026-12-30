# What only the owner can do

Newest facts are in [PROGRESS.md](PROGRESS.md). Never paste a password or key into this file, a chat or git.

## Do now

1. **Change the live demo password.** The repository's first commit (`6e74814`, file `apps/api/prisma/seed.ts`)
   contains the old default demo password, and the repository is recorded as public. Later commits removed it, but
   history keeps it. On every live deployment, change the password of each `@acme-demo.test` account, or remove the
   demo organization, and sign out all its sessions.
2. **Decide how often background jobs should run on Vercel.** `apps/api/vercel.json` calls `/cron/tick` once a day
   (00:30 UTC). Webhooks, flows, scheduled campaigns, journeys and SLA alerts therefore wait up to a day there. Choose
   one: a Vercel plan that allows frequent schedules, an outside scheduler that calls `/cron/tick` with `CRON_SECRET`,
   or an always-running host (`render.yaml` describes one). The first and last cost money.
3. **Approve a push.** All work is committed on the local branch `finish-suite` and exists only on this computer. A push
   to a branch connected to Vercel may deploy, and the API build applies database migrations. Take a database backup first.

## Accounts and keys needed later

Adapters can be written and tested against local stand-ins first. Only what is marked "exists" can be configured today;
the other variable names will be added here when each adapter is built.

| Need | For | Variables |
|---|---|---|
| Outgoing mail server | All email | exists: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` |
| Claude API key | GMT AI, receipt reading, reply drafts. Never run against the real service | exists: `ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_DAILY_LIMIT` |
| OpenID Connect provider | Single sign-on. Tested only with a local stand-in | exists: set per organization on the Admin screen; `API_PUBLIC_URL` |
| ClamAV server | Virus scanning of uploads | exists: `CLAMAV_HOST`, `CLAMAV_PORT` |
| Payment gateway account | Billing, Commerce, Forms | not built |
| SMS and WhatsApp provider | Campaigns, Desk | not built |
| Telephony provider | CRM and Desk calls | not built |
| Bank feed provider | Books | not built |
| GST e-invoice and e-way bill access | Books | not built |
| Aadhaar or certificate signing provider | Sign | not built |
| IMAP mailbox and a mail domain | Mail | not built |
| SAML / SCIM identity provider | Admin | not built |
| S3-compatible bucket | File storage | not built |
| Redis | Optional | not built |
| Host with a domain and certificates | Staging and production | - |

## Check after the next deployment

- If the live system has ever run without a mail server, its logs may hold working password-reset, invitation and signing links. Restrict or clear those logs. Set up `SMTP_HOST` and `MAIL_FROM` so that these messages are actually delivered.

## Reviews by a qualified person

- Accountant: GST, reverse charge, cess, GSTR-3B, TDS, and later TCS and the second tax system.
- Payroll adviser: statutory rates and ceilings, which each organization enters itself.
- Lawyer: privacy duties (GDPR, India's DPDP Act), signing, terms.
- Independent penetration test before release.
