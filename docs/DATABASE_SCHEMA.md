# Database schema

The source of truth is [`../apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma) with migrations in `../apps/api/prisma/migrations`. Design notes: [DATABASE_ARCHITECTURE.md](DATABASE_ARCHITECTURE.md).

Conventions: UUID keys, `organizationId` on tenant data, money as integer paise, soft delete (`deletedAt`) on main records.

## Compliance tables
| Table | Holds | Notes |
|---|---|---|
| `compliance_policies` | Current draft or published policy | Title unique per organization |
| `compliance_policy_versions` | Text of each published version | Never updated by the application |
| `compliance_policy_acks` | Who acknowledged which version | |
| `compliance_risks` | Risk register | Likelihood and impact checked 1–5 |
| `compliance_incidents` | Incidents | |
| `compliance_incident_updates` | Incident timeline | Append-only in the application |
| `compliance_privacy_requests` | Data-principal requests | |

Known drift between `schema.prisma` and older hand-written migrations: see [known-issues.md](known-issues.md). Review SQL from `prisma migrate dev` before using it.

Migration `20261225120000_custom_field_rules` adds `options`, `defaultValue` and `showWhen` to `crm_custom_fields`.
