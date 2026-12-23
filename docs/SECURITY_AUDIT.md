# Security audit — 2026-12-23
A code review by the developer, not an independent penetration test.

## In place
Argon2id passwords; account lockout; TOTP MFA; refresh rotation with reuse detection; session revocation checked per request; tenant id taken only from the token; role permissions; audit log; Helmet on the API; strict input validation; in-memory rate limits; upload type detected from content, executables blocked; parameterised SQL.

Browser sessions: the refresh token is an httpOnly, SameSite=Strict cookie and is left out of responses to the web origin. The 15-minute access token remains in sessionStorage, so injected script could use it while the page is open. The web app and API must be served from the same site.

## Open
| Severity | Finding |
|---|---|
| High | No malware scanning of uploads |
| High | `npm audit`: 5 high, 1 moderate, through Next (postcss) and Prisma (deepmerge-ts, effect). The offered fixes are major upgrades (Next 16, Prisma 8), not yet done or tested |
| High | Production/HTTPS configuration is written but never run |
| Medium | No row-level security behind application tenant filtering |
| Medium | MFA secrets and business data are not encrypted per field |
| Medium | Campaign tracking endpoint accepts unsigned campaign/contact ids |
| Medium | Open registration can send mail from your domain once SMTP is on |
| Medium | No Content-Security-Policy on the web app |
| Medium | Rate limits reset on restart and are not shared between servers |
| Low | No SIEM export, data retention or erasure workflows (DPDP Act obligations are not met) |
| Low | No OIDC/SAML |
| Medium | Public quote, file and rating links are bearer links (hashed at rest) |
| Low | Webhook target check does not pin the resolved address (DNS rebinding) |
