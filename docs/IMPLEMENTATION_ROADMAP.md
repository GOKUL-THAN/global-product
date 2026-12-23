# Implementation roadmap — 2026-12-23
The full request is many months of engineering. Order, each step tested before the next:

1. **Foundation:** commit to git; cookie-held refresh tokens (done today); search across all products; queue for mail with retries and delivery log; S3 adapter, virus scanning, file cleanup; branches.
2. **Deployability:** Dockerfiles, Nginx/TLS, CI, backup and restore (needs Docker on a machine to verify).
3. **Money paths:** quote PDF/email/acceptance → sales order → reservation → invoice → payment; then payment gateway (needs keys).
4. **Statutory:** GST returns, TDS, payroll statutory. Needs a chartered accountant / payroll adviser to confirm current rules.
5. **Product depth:** one product at a time from the tracker.
6. **Realtime, AI depth, SSO, mobile polish.**
