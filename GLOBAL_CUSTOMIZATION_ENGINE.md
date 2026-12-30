# Customization engine

Rule: customization is **data**, never per-customer source code, and never evaluated as code.

## Built
- **Custom modules:** Creator (`apps/api/src/creator`). Definitions are JSON; formulas are parsed by
  a small arithmetic parser. Access per app; fields can be manager-only or read-only.
- **Custom fields:** `common/fields.ts` validates every write on the server. CRM keeps values on its records;
  invoices, products, tickets and employees (`common/custom-fields.ts`) keep them in `custom_values`.
  Employee values are for People administrators. "Required" is checked when the fields are saved, not
  when a record is created. Deleting a record leaves its values row behind.
- **Workflows:** Flow (`apps/api/src/automation`).
- **Appearance:** brand colour, app name, menu (`Organization.appName`, `Organization.menu`,
  `PUT /workspace/menu`, `apps/web/src/lib/nav.ts`).

The menu is cosmetic. Hiding a page does not remove access; permissions do that. Dashboard,
Workspace and Security cannot be hidden.

## Next
1. Filter and sort by custom field; show them in CRM lists and CRM exports. Lists and CSV export for invoices,
   products, tickets and employees are done.
2. Field-level security (role may view / edit).
3. Layouts as JSON (tabs, sections, field order) per entity and role, rendered by one form component.
4. Saved views (columns, filters, sort) per user and per role.

## Not planned yet
Running customer-written code. It needs an isolated runtime with time, memory and network limits;
a Node `vm` context is not a security boundary.

## Configuration versions
None. Changes to fields, menu and flows apply immediately and are only recorded in the audit log.
Draft, publish, approval and rollback should be designed once, over the JSON definitions, before
layouts add more of them.
