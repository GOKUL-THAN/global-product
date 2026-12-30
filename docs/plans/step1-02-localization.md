# Step 1 item 2: localization

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

**Localization plan** (paths under D:\global product; nothing edited or run; line count and totals come from grep, so treat them as approximate)
**What exists: no i18n.** `apps/web/src/app/layout.tsx` hardcodes `lang="en"`. No message files, language preference or RTL. PROGRESS.md marks it NOT STARTED.
- Web: ~164 pages plus `components/`, all English inline, including label maps (`lib/nav.ts`, `lib/inv-orders.ts`). `inr()` is in `components/ui.tsx`; other files build their own `en-IN` formatters or call bare `toLocale*()`. About 160 `text-left`/`text-right` uses, few `ml-`/`pl-`, ~37 lines with arrows.
- API: ~1149 `new XException('...')` sites (~929 distinct), no exception filter (`src/setup.ts`). Text also comes from `common/notification.service.ts`, `common/mail.service.ts`, DTO messages and validator defaults.
- Time zone: only org-level `analytics_settings.timeZone` (`analytics/analytics.service.ts:69`). `billing/billing.ts`, `books/recurring.ts`, `desk/desk.service.ts`, `people/{people.service,hr-extras}.ts` use env `ORG_TIMEZONE`, default Asia/Kolkata.
- `common/pdf.ts` is Latin-1 Helvetica: Hindi, Arabic and ₹ print as `?`.
**Schema** `apps/api/prisma/migrations/20270111120000_localization` (check no other Step 1 agent took the name): nullable `locale` and `timeZone` on `users` and `organizations`, plus `schema.prisma`. Backfill org zone from `analytics_settings`; keep the old column. No money changes.
**API**
- `/auth/me` returns both preferences; add `PUT /auth/me/preferences` (self only). Org defaults go in `platform/workspace.ts` (`admin.organization.manage`, audited). Validate locale in en/hi/ar and zone via `Intl`.
- One `orgTimeZone()` helper: organization, then env, then Asia/Kolkata. Analytics reads and writes the same field.
- Global exception filter translating by English source text, with `{placeholder}` templates, chosen from `Accept-Language`. No service edits; body shape and English output unchanged. Catalogs `src/i18n/{hi,ar}/<module>.json`.
- Notifications and mail: translate at creation in the recipient's locale, else the org's.
**Web** (no new dependency: `Intl` plus ~80 lines; record in TECHNICAL_DECISIONS.md)
- `lib/i18n.tsx`: `t(key, params)`, `Intl.PluralRules`, lazy locale loading, provider keyed by locale that sets `lang`/`dir`. A small head script avoids wrong direction on load. Guests: picker, then browser language.
- `lib/format.ts`: money, number, date, time in the user's locale and zone. Date-only values stay UTC. `inr()` keeps its signature. `en` maps to `en-IN`.
- `messages/{en,hi,ar}/<namespace>.json`, one namespace per chunk, all pre-created and registered by the foundation.
- English values must equal today's text exactly, including raw enum codes such as `ISSUED`, because e2e tests select by it.
- Never call `t()` at module level. Use `ms/me/ps/pe/start/end`; mirror arrows; charts, codes and emails stay `dir="ltr"`; user content `dir="auto"`.
- Review marking: every hi/ar string counts as machine-made until listed, with a hash of its English source, in `messages/review/<locale>/<namespace>.json`.
**Order and chunks** (no two agents share a file)
0. **Foundation, one agent, first:** migration, API preferences, filter and loader, `i18n`/`format`, `lib/api.ts` header, root and app layouts, `ui.tsx`, `nav.ts`, `lib/me.tsx`, language/zone picker, `globals.css` (add `border-e` to the dark overrides), `scripts/i18n-check.mjs`, glossary for Hindi and Arabic.
1. **Web extraction, 13 agents in parallel**, each owning its route folders, the components only they use, and its namespaces:
   - W1 auth pages, `page.tsx`, dashboard, insights, `global-search`, `notification-bell`, manifest, `offline.html`
   - W2 public pages (`book c careers f file help offer order p project quote rate shop sign-document subscription survey unsubscribe`)
   - W3 crm, `quote-editor` | W4 books, billing, `doc-form`, `notes` | W5 inventory, commerce, `lib/inv-orders.ts`
   - W6 people, expense, `employee-extras`, `my-details` | W7 recruit, projects, `project-planning`, `task-files`
   - W8 desk, chat, bookings, surveys, `desk-*` | W9 mail, campaigns | W10 workdrive, sign, forms and their components
   - W11 analytics, ai, `executive`, `charts`, `table-report`, `breakdown` | W12 admin, settings, compliance | W13 automation, creator, `flow-builder`, `creator-*`
   - Foundation assigns leftovers (`custom-fields`, `duplicates`, `feature`, `support-history`) to one owner each.
2. **API, 4 agents in parallel with step 1:** A1 catalogs for books, billing, inventory, commerce, expense; A2 the other modules' catalogs; A3 notification and mail text (`notification.service.ts`, `mail.service.ts` and their callers); A4 the zone helper in the five server files and analytics. A3 and A4 overlap in `billing`, `desk` and `people`, so run A4 after A3.
3. **Verification, one agent, last:** full API and e2e runs, a new `tests/e2e/localization.spec.ts`, fixes, PROGRESS.md with real totals.
**Tests**
- API: preference validation; one user or organization cannot read or change another's settings; translated and default-English errors; template and validator messages; notification in the recipient's language; business dates in a non-India zone.
- `i18n-check`: key and placeholder parity, Arabic plural forms, every used key exists, every exception literal is catalogued, and a TypeScript-AST scan finds no hardcoded JSX text, labels, `alert`/`confirm` or bare `toLocale*`.
- Playwright: visit every route in hi and ar; check `dir`, no missing keys, no stray English (allow user data and codes), no horizontal overflow; screenshots; language persists after re-login.
**Risks**
- Step 1 item 1 (design system) rewrites the same pages. Do not run both in parallel on them; finish design system first, or localize after it. Any other Step 1 agent touching pages, `ui.tsx`, `layout.tsx`, `schema.prisma` or `setup.ts` also conflicts.
- A clean scan does not prove "no untranslated keys": server-built text (product names, metric labels, CSV headers, stored notifications, custom-metric `₹` strings) needs the route walk. Old notifications stay English.
- Changing an org's zone shifts attendance, billing and recurring day boundaries around the switch.
- Parallel agents will translate terms inconsistently without the glossary. Parallel e2e runs need separate ports and databases.
**Owner decisions** (recommended default in brackets)
1. PDFs in Hindi/Arabic need embedded fonts and text shaping [keep PDFs English for now; record it as a gap against "whole suite"].
2. Arabic digits [Western, `ar-u-nu-latn`].
3. Who reviews translations, especially legal, payroll and tax wording [ship marked as machine-made; a human reviews later].
4. Emails to outside customers [organization's default language].
5. Hindi number grouping and currency [Indian grouping; ₹ stays the base currency].
### Critical Files for Implementation
- D:\global product\apps\web\src\components\ui.tsx
- D:\global product\apps\web\src\app\(app)\layout.tsx
- D:\global product\apps\web\src\lib\api.ts
- D:\global product\apps\api\src\setup.ts
- D:\global product\apps\api\prisma\schema.prisma
