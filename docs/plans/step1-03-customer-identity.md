# Step 1 item 3: customer identity

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

PLAN: Step 1 item 3, shared customer identity (NOT STARTED, PROGRESS.md:52). From reading code only; nothing run or changed. Paths are under D:\global product.
EXISTS (apps\api\src unless noted)
- Five separate records in apps\api\prisma\schema.prisma: CrmAccount/CrmContact/CrmLead, BooksParty (kind CUSTOMER|VENDOR), InvPartner (CUSTOMER|SUPPLIER), ComShopper. Desk has none (DeskTicket.requesterEmail); guest ComOrder has only email/phone. No shared customer model.
- integration_links already records certain links: crm.account:<id> and crm.contact:<id> -> BooksParty (integration\books-integration.service.ts:98), inv.partner:<id> -> BooksParty (:194, commerce\commerce.ts:439), com.customer:<state>:<email> -> InvPartner (commerce.ts:431).
- Reuse: crm\crm.service.ts duplicates (:289), destructive contact merge (:309), private-record scope (:38); desk\desk.service.ts:84 customerHistory by email; search\search.ts per-product gating; apps\web\src\components\{duplicates,support-history}.tsx.
- Defect: crm\sales.ts:56 reuses an InvPartner by NAME, so crm.quote.so links are not proof of identity.
DATA MODEL (migration 20270111120000_customer_identity, hand-written, additive; all rows carry organizationId)
- Customer(id, mergedIntoId?, createdAt). Store no name/email: derive them from records the viewer may see, so nothing leaks.
- CustomerLink(customerId, sourceType CRM_ACCOUNT|CRM_CONTACT|CRM_LEAD|BOOKS_PARTY|INV_PARTNER|COM_SHOPPER|EMAIL, sourceKey text, method, createdById?); unique(org, sourceType, sourceKey). EMAIL covers Desk/guest-only people.
- CustomerMerge(survivorId, mergedId, movedLinkIds, createdById, createdAt, undoneById?, undoneAt?). CustomerDismissal(customerA, customerB; ordered, unique).
- Product records are never edited, which makes merge reversible: merge moves links, undo moves them back. Undo newest first; links added later stay with the survivor.
- Auto-link only on the integration_links keys above (not quote.so). Email, phone (last 10 digits), GSTIN and normalized name only SUGGEST. Guest/shopper email is unverified.
- CRM contacts roll up into their account's customer unless linked elsewhere. Desk tickets and guest orders are matched live by lower(email) of linked records.
API (new apps\api\src\customers\, registered in app.module.ts)
- GET /customers (search, filter, sort, server paging, CSV); GET /customers/:id (sections, 20 rows each plus totals, money as string paise).
- GET /customers/suggestions; POST /customers/suggestions/dismiss; POST /customers/merge; POST /customers/merges/:id/undo; POST/DELETE /customers/:id/links; POST /customers/reconcile (idempotent backfill, admin.organization.manage, advisory lock).
- GET /customers/by-record?type&id for "Open customer" links.
PERMISSIONS
- No new product or @RequireProduct (so API keys are refused). The service requires at least one of crm/books/inventory/desk/commerce with BOTH productsFor access and <p>.read.
- Each section needs that pair; CRM also applies privateRecords ownerId scope. Hidden sections are omitted entirely (no counts). A customer with no visible record is 404 and absent from list, search, CSV and suggestions.
- Merge, undo, link, unlink: <p>.write for every product with a record on either side, and all those records visible. Audit each action.
SCREEN (apps\web\src)
- app\(app)\customers\page.tsx (list, Suggestions tab) and [id]\page.tsx: header, one card per permitted product linking to the record, merge history with Undo, link/unlink.
- Loading/empty/error/no-permission states; 390 and 1440 px, light and dark. Nav entry in lib\nav.ts; "Open customer" on app\(app)\crm\[entity]\[id]\page.tsx and Books/Inventory/Desk/Commerce records.
TESTS
- apps\api\test\customers.e2e-spec.ts: other org gets 404 on every endpoint; role matrix per section; private CRM records; missing write on one side gives 403; merge/undo restores exactly; chained and concurrent merges; reconcile twice changes nothing; outbox replay; soft-deleted sources; invalid input.
- tests\e2e\customers.spec.ts: create in several products, accept suggestion, see page, undo; restricted user sees fewer cards.
ORDERED STEPS
1. Write the 3-6 line plan in PROGRESS.md. 2. Schema, SQL, npm run db:migrate. 3. Source registry (one adapter per type: load, visibility, keys) and reconcile.
4. Outbox event customer.record.changed written in the same transaction at each creation site: crm.service.ts (create, lead convert :148, import :279, merge), books.service.ts:86, books-integration.service.ts:52, inventory.service.ts:103, crm\sales.ts:57, commerce.ts:320 and :435. Idempotent handler in integration\outbox.service.ts. CSV import uses createMany without ids, so switch to createManyAndReturn.
5. Read API with permission filtering and its tests. 6. Suggestions, merge, undo, link, dismiss and tests. 7. Screens, nav, record links, browser test.
8. Email-matched read-only cards for Billing (BooksParty id), Projects (proj.client link), Bookings, Sign, Campaigns, to meet "every product" (decision 1). 9. Lint, full tests, build, e2e, API docs and user guide, commit.
- Parallel work: freeze steps 2-3 first; section adapters, their tests and screen cards can then be split. schema.prisma, app.module.ts, outbox.service.ts and nav.ts need one owner each. API and browser tests share one database, so run them one at a time.
RISKS
- A missed creation site leaves records unlinked; reconcile is the safety net and needs a test per source.
- New outbox events also reach flows and webhooks, and may break existing tests that count events.
- Shared addresses (accounts@, family phone) cause false suggestions, and email matching can show one ticket under two customers: flag it on the page.
- EMAIL links hold personal data: include them in any erasure handling. Suggestion queries need trigram/expression indexes and a load check (under 500 ms p95).
- Merged CRM contacts are soft-deleted: repoint or ignore their links. Step 4 row-level security must cover the four new tables.
OWNER DECISIONS (recommended default)
1. Does "every product" include more than the five named? Yes, do step 8.
2. Unit of a customer: company with contacts rolled up (recommended) or each person separately.
3. Who may merge: write in every affected product (recommended) or admins only.
4. Auto-merge on exact email or GSTIN? No, suggest only. 5. Include CRM leads and vendors/suppliers? Leads yes, vendors no.
Critical files for implementation
- D:\global product\apps\api\prisma\schema.prisma
- D:\global product\apps\api\src\integration\outbox.service.ts
- D:\global product\apps\api\src\integration\books-integration.service.ts
- D:\global product\apps\api\src\search\search.ts (permission-filtering pattern)
- D:\global product\apps\web\src\lib\nav.ts
