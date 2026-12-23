# Known issues and gaps
_Last reviewed 2026-12-23. Per-product gaps are listed in ../TASK_TRACKER.md and ../DEVELOPMENT_STATUS.md._

## Against the product specification
- **Partial:** Payroll (configurable components, but no statutory computation, returns, per-employee structures, payment files or reversal). Expense (single currency, no mileage, policy limits or advances). Recruit (no offer letters or candidate email; no department picker or job editing in the UI). Forms (no file fields, editing after creation, CAPTCHA or spam filtering beyond rate limiting).
- **Stack not yet adopted:** Redis and a job queue (outbox is polled in-process), Shadcn/UI, TanStack Query, React Hook Form, Zod, Recharts.
- **Core platform:** no branches; search has no index or paging; dark mode is applied through CSS overrides rather than component styles; no system-theme option; notifications are polled every 30 s.
- **Testing:** no frontend component tests.
- **Production readiness:** Docker Compose unverified (no Docker on the dev machine); Nginx, CI and backup files exist but have never been run; no certificates or rollback procedure.

## Security and behaviour
- The access token is in sessionStorage; web and API must be on the same site for the refresh cookie.
- A code entered at the very end of a 30-second TOTP window is rejected. One browser test run failed at the MFA sign-in and passed on two reruns; this is the likely, unconfirmed, cause.
- Mail delivery needs SMTP settings; without them system mail is only logged. Never tested against a real provider. Sending happens inside the request (campaigns included): add a queue before real campaigns (an unsubscribe link is now included). With SMTP on, open registration lets anyone trigger invitations or campaigns from your address.
- Uploaded files are not malware-scanned; no S3 driver; stored objects are not removed with their records.
- WorkDrive access is computed in memory from the organization's whole folder tree on each request; this needs a SQL or cached approach for very large drives.
- WorkDrive: a share can only be given to individual users, not to departments or roles.
- Campaign event tracking is a public endpoint keyed by campaign and contact ids; before real delivery it needs signed per-recipient tokens.
- Payroll rates and ceilings are entered by the organization and must be verified by a payroll adviser.
- Schema drift: `schema.prisma` differs from some earlier hand-written migrations (campaign contact foreign keys, JSON vs JSONB columns, the WorkDrive folder index). `prisma migrate dev` would generate unrelated changes; review generated SQL.
- Flow: no email action (needs real SMTP and abuse limits), schedules, delays or branching. CSV lead import raises no events. A public form can start a flow, so a busy or abused form creates that many tasks or tickets (only the per-address submit rate limit applies). Run history is kept indefinitely.
- Billing: records and invoices only; it does not collect money. Changing quantity applies from the next period with no proration. Voiding or deleting a subscription invoice in Books does not rebill that period. A run catches up at most 12 periods per subscription. A new plan price does not move existing subscriptions, and there is no screen to change their price.
- Commerce: orders are unpaid and unreserved, so stock can run short between order and shipping. No shipping charge, images or order emails. Shopper details are not verified; there is no CAPTCHA, so a determined script can fill the open-order limit (500) and block new orders until staff reject them. Shopper personal data has no retention or deletion tool.
- Creator: tables are limited to 10,000 records; link pickers and CSV export show names only for the newest 1,000 linked records; CSV export stops at 5,000 rows. Values of removed fields stay in the database. Creator data is not connected to Flow or Analytics.
- GMT AI: never run against the real Claude API. Business data used in answers is sent to Anthropic; there is no per-organization consent switch beyond product access. Conversations are stored until the user deletes them. Replies are not streamed. No token or cost tracking.
- Mail: cannot receive from outside; no attachments or HTML; mail has no retention or size limits.
- Public links (quote, file, rating): anyone holding the link can use it until it expires or is revoked. Accepting a quote records a typed name, not a verified identity. Shared files are not virus-scanned.
- Webhooks check the resolved address before sending; a hostname that changes its DNS answer between check and connection is not fully excluded.
- API keys work on product routes only, never on admin or AI routes.
- Webhooks are delivered by an in-process poller.
