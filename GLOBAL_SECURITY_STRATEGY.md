# Security strategy

## In place
- Password sign-in with rotating httpOnly refresh cookie; TOTP two-factor, can be required per organization.
- OpenID Connect single sign-on.
- Role-based permissions checked on the server; product access; record scoping in CRM and projects.
- Audit log, API keys, rate limiting, input validation that rejects unknown properties.

## Missing
| Item | Note |
|---|---|
| SAML, SCIM | Enterprise identity |
| Attribute-based rules, general field-level security | Creator has per-field flags only |
| Database row-level security | See GLOBAL_MASTER_ARCHITECTURE.md |
| Alerts on unusual sign-ins, exports, privilege changes | Audit data exists; nothing watches it |
| SIEM export, secret and key rotation procedure | |
| External penetration test | Not done |

## Open risk
A demo password is in the public repository's first commit. Change the live demo password.

A security command center should follow the alerting, not precede it.

## Standards
No certification or audit against ISO 27001, SOC 2, GDPR, the DPDP Act or NIST is claimed. The
Compliance product can record policies, risks, incidents and privacy requests as evidence.
