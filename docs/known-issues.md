> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](../PROGRESS.md). This page is kept as history and may be wrong.

# Known issues and gaps
_Last reviewed 2026-12-23. Per-product gaps are listed in ../TASK_TRACKER.md and ../DEVELOPMENT_STATUS.md._

## Against the product specification
- **Partial:** Payroll (statutory deductions use rates the organization enters; no statutory returns or reversal). Recruit (no careers-page branding). Creator (no page designer or scripts). Flow (diagram view only). Branches cover employees and warehouses; records are not filtered or secured by branch.
- **Stack not yet adopted:** Redis and a job queue (outbox is polled in-process), Shadcn/UI, TanStack Query, React Hook Form, Zod, Recharts.
- **Core platform:** search has no index or paging; dark mode is applied through CSS overrides; live notifications work within one API server (others fall back to 30 s polling); no editable system email templates; no SAML.
- **Testing:** no frontend component tests.
- **Production readiness:** Docker Compose unverified (no Docker on the dev machine); Nginx, CI and backup files exist but have never been run; no certificates or rollback procedure.

## Security and behaviour
- The access token is in sessionStorage; web and API must be on the same site for the refresh cookie.
- A code entered at the very end of a 30-second TOTP window is rejected. One browser test run failed at the MFA sign-in and passed on two reruns; this is the likely, unconfirmed, cause.
- Mail delivery needs SMTP settings; without them system mail is not sent and only its subject is logged. Never tested against a real provider. Campaign mail is queued; bounces are recorded by hand or import.
- Uploaded files are scanned only when a ClamAV server is configured (CLAMAV_HOST). There is no S3 driver; stored objects are not removed with their records.
- WorkDrive access is computed in memory from the organization's whole folder tree on each request; this needs a SQL or cached approach for very large drives.
- Payroll rates and ceilings are entered by the organization and must be verified by a payroll adviser.
- Schema drift: `schema.prisma` differs from some earlier hand-written migrations (campaign contact foreign keys, JSON vs JSONB columns, the WorkDrive folder index). `prisma migrate dev` would generate unrelated changes; review generated SQL.
- Flow: CSV lead import raises no events. A public form can start a flow, so a busy or abused form creates that many tasks or tickets. Run history is kept indefinitely.
- Billing: records and invoices only; it does not collect money. Voiding or deleting a subscription invoice in Books does not rebill that period. A run catches up at most 12 periods per subscription.
- Commerce: orders are unpaid; stock is checked, if the store requires it, but not reserved. Shopper accounts have no email confirmation or password reset; only orders placed while signed in appear in them. No CAPTCHA on the shop. Shopper personal data has no retention or deletion tool.
- Creator: tables are limited to 10,000 records; link pickers and CSV export show names only for the newest 1,000 linked records; CSV export stops at 5,000 rows. Values of removed fields stay in the database. Creator data is not connected to Flow or Analytics.
- GMT AI: never run against the real Claude API, including receipt reading and reply drafts. Business data, receipts and ticket text used in a request are sent to Anthropic; an administrator can turn the assistant off. Conversations are stored until deleted. Replies are not streamed. Tokens are counted, not priced.
- Mail: cannot receive from outside; no retention or size limits for mailboxes.
- Public links (quote, file, rating): anyone holding the link can use it until it expires or is revoked. Accepting a quote records a typed name, not a verified identity. Shared files are not virus-scanned.
- Webhooks check the resolved address before sending; a hostname that changes its DNS answer between check and connection is not fully excluded.
- API keys work on product routes only, never on admin or AI routes.
- Webhooks are delivered by an in-process poller.
- Single sign-on (OIDC) was tested with a local stand-in provider only. It signs in existing members of one organization; accounts in several organizations, super administrators and accounts with two-step codes use their password.
- Insights are estimates from fixed rules on your own records. Cash forecast excludes new sales and purchases; reading caps are a few thousand records per report.
- Data export reads up to 50,000 rows per record type and builds the file in memory.
- Not built: PDF signature field stamping (needs a PDF library), Redis/job queue, shared UI packages, database row-level security, S3 storage, payment gateways, WhatsApp/SMS/telephony, GST filing and e-invoice, Aadhaar/certificate signing, IMAP.
