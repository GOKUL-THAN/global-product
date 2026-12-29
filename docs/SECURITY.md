# Security

This describes controls present in the code. It is not a penetration test and does not claim the application is secure or compliant with any standard.

## Controls
- Passwords: Argon2id; 10+ characters with upper case, lower case and a digit.
- Lockout: 5 wrong passwords (sign-in or password change) lock the account for 15 minutes.
- Password change: needs the current password, ends every other session, voids unused reset links.
- Sessions: short-lived JWT plus rotating refresh token in an httpOnly, SameSite=Strict cookie; reuse revokes the whole session family; each request re-checks the session.
- MFA: TOTP, secret encrypted with AES-256-GCM.
- Authorization: global guards for authentication, permission and product; every query is scoped by organization in the service layer. There is **no database row-level security**.
- Rate limiting: per instance, stricter on sign-in routes.
- Headers: helmet on the API. The web app sets no Content-Security-Policy yet.
- Uploads: type detected from content, executables blocked, optional ClamAV.
- Outbound webhooks: private addresses blocked.
- Audit log of sensitive actions; people can see their own sign-in activity.

## Known weaknesses
- The access token is in `sessionStorage`, so script injection would expose it for its lifetime.
- No Content-Security-Policy on the web app.
- `MFA_ENCRYPTION_KEY` falls back to `JWT_REFRESH_SECRET`. Set it separately before first use; changing whichever key is in use makes enrolled MFA secrets unreadable.
- A locked account returns a different message from a wrong password, which reveals that the account exists.
- Until 2026-12-23 the seed script contained a default password, and it remains in the history of a public repository. **Treat it as public**: change it on every deployment that was seeded with it.
- No IP allow-list, device management, or configurable password policy.
- No external security test or load test.

## Dependencies
Run `npm audit --omit=dev` before each release.

## Reporting a problem
Contact the repository owner privately; do not open a public issue.

## Organization MFA requirement
An administrator who has enrolled can require two-factor authentication for everyone. Until a member enrols, the API refuses their requests except enrolment, their own account information and sign-out. It applies to password and single sign-on sessions alike. **API keys are not covered**: they are separate credentials, so review existing keys when turning this on.
