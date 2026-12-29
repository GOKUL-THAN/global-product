# Step 1 item 9: security

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

STEP 9 SECURITY PLAN (read-only; nothing changed or run). Paths are under D:\global product; api = apps/api/src, web = apps/web/src.
EXISTS: Argon2id (api/common/crypto.util.ts:5); AES-256-GCM (:12-23) for MFA seeds, SSO client secret, webhook secrets, queued mail; 5-fail/15-min lockout; rotating refresh cookie with reuse detection; per-request session and requireMfa checks (common/guards.ts:28-39); TOTP; OIDC+PKCE; helmet (setup.ts:13); in-memory throttler (app.module.ts:124); per-org attendance IP list only (people/people.service.ts:364-368).
GAPS, fix first:
1. MFA guesses never count toward lockout (auth/auth.service.ts:84). Only the per-IP throttle limits them. mfa/enable and mfa/disable only have the global limit (auth.controller.ts:66-67). TOTP codes can be replayed.
2. One encryption key, no key id, falls back to JWT_REFRESH_SECRET or even '' (crypto.util.ts:12), so rotation is impossible. decrypt does not fix the GCM tag length (:19-23).
3. Refresh rotation is not atomic (auth.service.ts:117): two concurrent refreshes can both get tokens. No absolute session lifetime (:98).
4. No CSP on the web app (apps/web/next.config.mjs:5-9, no middleware). The access token sits in sessionStorage (web/lib/api.ts:6-7).
5. No passkeys and no org IP rules. Password rule is fixed (auth/dto.ts:3); shoppers need only 8 characters (commerce/commerce.ts:62,68). No breached-password check.
6. Rate limits are per process and keyed on req.ip with trust proxy 1 (setup.ts:18). Behind the Vercel /api rewrite (docs/deployment/VERCEL.md:36) req.ip may be the proxy's. Unverified, and it blocks IP rules.
7. Plaintext: HrEmployee bankAccount/bankIfsc (schema.prisma:1143-1144; used in people/hr-extras.ts:81,86,114,123-126), plus dob, personalPhone, address.
8. Account existence leaks at register (auth.service.ts:29) and lockout (:75). Also check: signing and tracking HMACs reuse JWT_ACCESS_SECRET (forms/forms.ts:52, campaigns/tracking.ts:10, unsubscribe.ts:9); SSO state uses the refresh secret (sso.ts:108).
ORDERED STEPS (each with its tests; API e2e in apps/api/test, browser in tests/e2e):
S1 Auth fixes. Count MFA failures; store last TOTP step; conditional updateMany on refresh; add absolute lifetime (Session.familyStartedAt); throttle mfa routes and invitations/accept.
   Tests: lockout by bad codes, replay refused, parallel refresh yields one success.
S2 Keyring. Format v1.<kid>.iv.tag.ct; ENCRYPTION_KEYS plus active id; legacy blobs still decrypt; 16-byte tag enforced; AAD = table/column/row id for new values; required in production (common/env.ts).
   Add scripts/rotate-keys.mjs (idempotent, batched, dry run) over mfaSecret, SsoConfig.clientSecret, webhook secretEnc, mail payload and S3 columns. Write docs/KEY_ROTATION.md: encryption, JWT, HMAC and provider keys, plus compromise case.
   Rotating JWT_ACCESS_SECRET breaks outstanding form, unsubscribe and tracking signatures: give HMACs their own current+previous keys and keep the old value as previous.
   Tests: unit spec for legacy, tamper, truncated tag, unknown kid; e2e rotate then MFA login.
S3 Field encryption. Encrypt bank account, IFSC and personal phone/address; decrypt only in service; backfill script; then drop plaintext. dob stays plain if queried (check first) and is listed as open.
   Tests: raw row is ciphertext; payslip still shows last 4; payout CSV correct.
S4 Client IP and shared limits. TRUST_PROXY env per host, verified on each deployment. New Prisma table rate_limits and a ThrottlerStorage using one atomic INSERT ... ON CONFLICT DO UPDATE; prune in platform/cron.ts. No Redis needed.
   Add per-account keys (email hash) on login, forgot and MFA, not only per IP. Choose fail-closed for auth routes.
   Tests: two app instances share a count; spoofed X-Forwarded-For ignored.
S5 Org password policy (min length >= 10, breached/common list, history optional). Apply at change, reset, invite, register. A user in several orgs gets the strictest. Do not add forced expiry. Tests per path.
S6 Org IP allow-list (CIDR, IPv4/IPv6, node:net BlockList). Enforce in JwtAuthGuard after membership (guards.ts:37), in the apiKey path (:50-63), and at login, refresh, switchOrg and SSO.
   Refuse saving a list that excludes the admin's current IP; document a break-glass script; audit changes. Public customer links stay unrestricted.
   Tests: each entry path, IPv4-mapped addresses, lockout prevention.
S7 Passkeys. Add @simplewebauthn/server and /browser; tables webauthn_credentials and single-use expiring challenges (DB, not memory); RP ID/origin from WEB_ORIGIN.
   Require userVerification; passkey satisfies requireMfa (update guards.ts:38, auth.service me and mfaDisable). Require recent password or MFA to add or remove; revoke and audit.
   Decide how SSO refusal (sso.ts finish) and policy checks treat passkey users. UI in web/app/(app)/settings/security and login.
   Tests: virtual authenticator via CDP in Playwright (Edge); e2e for challenge reuse, wrong origin, counter regression.
S8 CSP. web/middleware.ts with per-request nonce: default-src 'self'; script-src 'self' 'nonce-..' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src blob:; connect-src 'self' plus API origin; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'.
   Exception: /chat/[key] is embedded on customer sites (components/desk-channels.tsx:19), so it needs its own frame-ancestors. Nonces force dynamic rendering. Dev needs 'unsafe-eval'.
   Also set nosniff, Referrer-Policy (tokens are in URLs), Permissions-Policy (keep geolocation=self for check-in), HSTS. Start Report-Only, then enforce.
   Test PDF previews in blob iframes (file-preview.tsx:30, sign-document page), the service worker, and Swagger /docs under helmet. Fail browser tests on any CSP violation.
S9 Review. docs/ASVS_L2.md with pass/fail/NA and evidence per requirement; pin the ASVS version (4.0.3 or 5.0 number chapters differently). Update SECURITY.md, SECURITY_AUDIT.md, ENVIRONMENT_VARIABLES.md, PROGRESS.md.
DEPENDENCIES: S2 before S3; S4 before S6 and before trusting any limit; S8 is independent; S9 last. S1, S2, S8 can run in parallel. schema.prisma, auth.service.ts and guards.ts are shared, so give each one owner.
DEPLOY: set new keys before the code ships. render.yaml, docker-compose.prod.yml, set-vercel-env.ps1 and playwright.config.ts need the new env vars. Back up before the backfill.
ASVS AREAS LIKELY STILL OPEN after this (from my knowledge of ASVS, not a full audit):
- Uploads: no mandatory malware scanning. Dependencies: npm audit findings listed in SECURITY_AUDIT.md (not rechecked).
- Access control: no database row-level security; API keys bypass MFA.
- Session: token readable by script in sessionStorage; no idle timeout; shopper token in localStorage (web/app/shop/[slug]/page.tsx:27).
- Data protection and logging: most business data and backups unencrypted; no tamper-evident or exported logs, no alerting.
- Communications and config: HTTPS/production setup never run; DNS rebinding on webhooks; unsigned tracking ids (listed in audit, not rechecked); secrets in env, no vault.
- Verification: no external penetration test or load test; CI has never run and lacks browser tests (.github/workflows/ci.yml).
### Critical Files for Implementation
- D:\global product\apps\api\src\auth\auth.service.ts
- D:\global product\apps\api\src\common\crypto.util.ts
- D:\global product\apps\api\src\common\guards.ts
- D:\global product\apps\api\prisma\schema.prisma
- D:\global product\apps\web\next.config.mjs (with new apps\web\src\middleware.ts)
