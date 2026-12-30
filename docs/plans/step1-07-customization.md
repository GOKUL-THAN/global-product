# Step 1 item 7: customization

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

## Plan: Step 1 item 7, customization (from reading the code; nothing run or changed). A = D:\global product\apps\api\src, W = D:\global product\apps\web\src

**What exists**
- `A\common\fields.ts`: 11 field types, defaults, showWhen, validation. Reuse it unchanged.
- `A\common\custom-fields.ts`: values for invoice/product/ticket/employee in `custom_values`. CRM lead/contact/account/deal keep values in a `custom` JSON column; definitions share `crm_custom_fields`.
- Menu: `Organization.menu` through `PUT /workspace/menu`, unversioned. Web forms: `A\forms\forms.ts` has its own field JSON and edits live.
- Missing: field security, layouts, saved views, custom-field filters, config versions. `AiPromptVersion` is the only versioning precedent.

**Data model** (new migration sorting after `20270110120000_*`)
- `ConfigVersion{org, number, status DRAFT|PUBLISHED, doc Json, basedOn, note, createdBy, publishedBy, publishedAt}`; append only, one draft per org (partial unique index), active = highest published.
- `doc = {schema:1, entities:{lead:{access:{roleId:{fieldKey:'hidden'|'read'}}, layouts:{default|roleId:{sections:[{title,fields:[{key,width}]}]}}}}, rolePriority:[roleId]}`.
- `SavedView{org, entity, name, ownerId?, roleId?, columns, filters, sort}`, outside draft/publish.
- Rules: unlisted = editable; several roles = most permissive (like permissions, so warn in the UI); ORG_ADMIN cannot be restricted; key by role id; required core fields (names) cannot be hidden; layout = first of the user's roles in rolePriority.
- Proposed scope: security for custom fields on all 8 record types plus optional core columns on the 4 CRM types. Core books/inventory/desk/people columns come later (owner to confirm). Menu and web forms stay unversioned for now.

**Enforcement** (one `common/field-policy.ts`: `for(user, entity)`, `redact`, `assertWritable`, `assertQueryable`; hidden beats layout; fail closed)
1. `A\crm\crm.service.ts`: redact list/get/create/update/merge/duplicates, and nested contact/account names on deals. Reject q, sort, filter and `source/status/stage` params on hidden fields (they leak by matching). Filter `listFields`.
2. Writes: reject hidden or read-only keys; preserve their stored values. Today `setValues` replaces all current keys and CRM `update` keeps only deleted-field keys, so a restricted edit would wipe hidden data. Skip "required" for uneditable fields; evaluate showWhen on merged values. Cover import, convert, merge, stage change.
3. `custom-fields.ts`: fields, values, columns, `customColumns`, exportCsv (core CSV cells too), and the caller in `A\inventory\stocktake.ts`. CRM `exportCsv` drops hidden columns.
4. `A\search\search.ts`: drop hidden fields from the OR clauses, titles and subtitles.
5. Reports: `A\analytics\analytics.service.ts` (`usable`: hide metrics and groupBy built on hidden fields; cache key includes config version), `executive.ts`, `A\insights\insights.ts` (deals), CRM dashboard/pipeline/forecast. Custom metrics, scheduled emails and PDF go through analytics; test that.
6. AI: `A\ai\tools.ts` goes through services; `insights.deals` needs step 5. Add the config version to `accessKey` in `A\ai\ai.ts`, or old chats keep showing hidden values.
7. Other exits: `A\platform\workspace.ts` exportAll (raw dump: mask `custom`, `custom_values`, core columns), `A\automation\triggers.ts` (apply the flow owner's policy), `A\desk\desk.service.ts` customerHistory (matches by contact email), campaign segments and journeys. Quotes carry their own copy of amounts: document as not covered. API keys already resolve to their creator.

**Filter by custom field**: `filter=[{key,op,value}]`, at most 10, typed against definitions. CRM uses Prisma JSON path (check case-insensitive support in the installed version); the other 4 resolve ids from `custom_values` inside each list service. Add an index after measuring.

**API and screens**
- `/config`: GET active/draft, PUT draft, POST validate, publish (with expected base version), versions, rollback/:n (copies old doc into a new published version). Guard with existing `admin.organization.manage`; audit each. `GET /config/effective/:entity` for forms. CRUD `/views` (role views need that permission).
- `/admin/customization`: entity and role pickers, field-access matrix, section/field ordering with up/down buttons (as in menu-settings), preview as role, publish with diff, history with rollback.
- `W\app\(app)\crm\[entity]\[id]\page.tsx` and the four CRM lists: render from the effective layout; saved-view picker and filter bar. Update `W\lib\crm-meta.ts` and `W\components\custom-fields.tsx`; invoice/ticket/product/employee lists get filters and views.

**Tests**
- Unit: policy merge across roles, layout choice, doc validation, redaction.
- API e2e (new `test\field-security.e2e-spec.ts`): put a sentinel value in a hidden field and assert it is absent from every GET, CSV, search, analytics, PDF, org export, AI tool result and API-key call; filter/sort/q rejected; restricted edit preserves it; read-only write refused.
- e2e `config.e2e-spec.ts`: draft has no effect, publish applies, stale publish refused, rollback restores, other org isolated, non-admin refused.
- Browser `D:\global product\tests\e2e\customization.spec.ts`: admin changes one role's lead form, that user sees it, another role does not, admin rolls back (the done condition).

**Ordered steps** (each ends green)
1. Migration, types, doc validator, policy service with unit tests (freeze this contract before splitting work).
2. Draft/publish/rollback API and e2e.
3. CRM read/write/export enforcement.
4. Custom-value entities.
5. Search, analytics, insights, AI, org export, automation, campaigns (parallel after step 1, one owner per file).
6. Filters, then saved views.
7. Admin screen, layout rendering, browser test; update PROGRESS.md row 7.

**Risks**
- A missed exit is the main one: keep the sentinel sweep, and add new endpoints to it. Raw SQL and `include` bypass any Prisma-level filter.
- Indirect leaks remain: lead score (from email/phone), totals, copies in quotes, sent mail, webhook history.
- "Most permissive" means an extra role lifts a restriction.
- Rollback restores configuration, not data; drop references to deleted fields or roles and report them.
- Policy lookup on every request: cache by version id, never by time, since there are several API instances.

### Critical Files for Implementation
- D:\global product\apps\api\src\common\custom-fields.ts
- D:\global product\apps\api\src\crm\crm.service.ts
- D:\global product\apps\api\prisma\schema.prisma
- D:\global product\apps\api\src\analytics\analytics.service.ts
- D:\global product\apps\web\src\app\(app)\crm\[entity]\[id]\page.tsx
