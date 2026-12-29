# Step 1 item 10: entities tax

Plan written by a read-only agent on 2026-12-29. Nothing in it has been built or tested; check claims against the code before relying on them.

All paths are under D:\global product\apps\api. I only read code; nothing was run or changed.
GATE: D:\global product\GLOBAL_MULTINATIONAL_ARCHITECTURE.md says these changes "need an accountant's sign-off before they are built". The task says "needs accountant review". The owner should confirm that building now and reviewing before use is acceptable.
EXISTS
- src\books\gst.ts `computeTotals(lines, intraState)`: BigInt paise, per line. 10 calls: books.service.ts:39,47; notes.service.ts:45,128; crm\quotes.service.ts:37; billing\billing.ts:281; integration\books-integration.service.ts:65,66; commerce\commerce.ts:221,238.
- No legal entity. Organization has currency (ignored by books), gstin and stateCode. Ledger, chart, numbering and period locks are per organization. Triggers make journals immutable.
- FX: the books are hard-coded INR (`=== 'INR'` in books, notes, extras, quotes, integration, expense). Foreign line rates are converted with `Math.round(ratePaise*fxRate)`; fxRate is typed per document and there is no rate table.
- Consolidation (books\extras.ts:232) adds P&L by code and name across organizations, with no currency check and no eliminations. GSTR-3B, GST summary and GSTR-1 list are GST-only.
- PRE-EXISTING BUG (read from migrations, not run): the `books_note_kind` CHECK (20261222085649) requires total = subtotal+cgst+sgst+igst and omits cess, added in 20270106. A credit or debit note with cess should fail.
DATA MODEL: additive migration 20270111120000_legal_entities_tax
- books_legal_entities(id, organizationId, name, country 'IN', baseCurrency 'INR', taxRegime 'IN_GST', taxNumber?, regionCode?, isPrimary). One primary per organization (partial unique index). Backfill one each, and create lazily for new organizations. A null taxNumber/regionCode means read Organization, so the two cannot drift.
- books_exchange_rates(entity, currency, rateDate, rate Decimal(18,6) = base per 1 foreign, source, createdById), unique(entity,currency,rateDate).
- books_tax_codes(entity, code, name, rateBps, components Json, effectiveFrom, isActive), for VAT/sales tax only.
- Nullable legalEntityId on invoices, bills, notes, quotes, journal entries. No backfill of journals: NULL means primary, so no immutability trigger is touched.
- taxRegime default 'IN_GST' and otherTaxPaise default 0 on document headers; taxCode, taxRateBps, taxBreakdown (nullable) on their lines. gstRate stays.
- Replace books_note_kind to include cessPaise+otherTaxPaise. This is the one non-additive statement.
- TAX_OUT / TAX_IN accounts are created only for non-GST entities, so GST charts do not change.
INTERFACE (new src\books\tax\)
- `TaxEngine { regime; validateRegion(code); validateLine(line); compute(lines, {sellerRegion, buyerRegion}): TaxResult; postingLines(side, totals): {systemKey, amount}[] }`
- TaxResult is today's computeTotals shape plus `other`. `engineFor(entity)` picks the engine.
- IndiaGst.compute calls the untouched computeTotals(lines, buyer === seller). Do not rewrite gst.ts.
- Configurable engine: exclusive prices, per line, half-up, one or more components from the tax code. No inclusive or compound tax in the first version.
ROUNDING TO PRESERVE
- qty = Math.round(q*1000); taxable and tax are rounded half-up per line; cess uses hundredths of a percent.
- CGST = floor(tax/2) per LINE and SGST takes the rest. Never split the header total.
- Keep the FX float rounding per line rate, and commerce's floored discount proration of tax.
- Keep each caller's region fallback: quotes treat blank as home; commerce is always intra (pass equal regions); integration reads stateCode only, not the GSTIN prefix.
GOLDEN TESTS (write and pass on unchanged code first)
- src\books\tax\gst.golden.spec.ts with literal expected values: odd-paisa tax on several lines, .5 boundaries, fractional quantity, every rate, cess, amounts near 1e12, intra and inter, plus a seeded few-thousand-case corpus with a stored digest.
- test\tax-golden.e2e-spec.ts: stored header, line and journal amounts for every path (invoice, bill, reverse charge, FX, notes, PO bill, quote to invoice, subscription, shop checkout, shipment, time billing), plus GSTR-3B and GSTR-1 output.
ORDERED STEPS
1. Golden tests, on untouched code.
2. Add the interface and IndiaGst and move the 10 calls to it. No schema change; goldens stay identical.
3. Migration, schema.prisma, the cess note test, and a migration test on a database with existing data.
4. Legal entity service: stamp legalEntityId on new rows, including LedgerService.post and reverse.
5. Rates CRUD. A stored rate is only a default when fxRate is omitted (latest on or before the document date); an explicit rate wins.
6. VAT engine, tax codes, posting keys, DTOs. GST endpoints reject taxCode and VAT entities reject gstRate. GST reports are limited to IN_GST.
7. Base currency replaces the 'INR' literals. Consolidation returns each company's currency and refuses mixed currencies until translation rules are agreed.
8. Web (doc-form, quote-editor, notes, admin organization, reports), then docs and PROGRESS.md.
Parallel work: after step 3, steps 5, 6 and 8 can be split. gst callers, schema.prisma and books.service.ts are shared, so give each one writer; 15+ concurrent writers would collide, and extra agents are better used on tests and review.
RISKS
- Missing a document-creation site (books, notes PO bill, billing, integration) leaves the entity or regime unset.
- Quote duplicate/revise and recurring templates must carry the new fields. Public share links and CSV exports need the other-tax amount.
- Draft edits must recompute under the document's stored regime; block regime or currency changes once documents exist.
- Non-2-decimal currencies (JPY, KWD) break the "paise" assumption: reject them for now.
- Separate from this step: shop checkout always uses intra-state tax and leaves shipping untaxed, so it can differ from the later invoice. Keep as is and raise with the accountant.
DECISIONS
- Owner: one entity per organization now (recommended), or several? Several also needs per-entity chart, numbering, locks and access, and should be a later step.
- Owner: which first non-GST country or regime; may an organization's base currency be other than INR now?
- Accountant: VAT rounding (per line or per invoice), inclusive pricing, recoverable input tax, reverse charge, credit-note rules.
- Accountant: rate source and date; FX revaluation; consolidation translation (closing or average) and eliminations.
- Accountant: confirm the existing GST behaviour is correct (per-line CGST/SGST split, shipping untaxed, cess on notes).
### Critical Files for Implementation
- D:\global product\apps\api\src\books\gst.ts
- D:\global product\apps\api\src\books\books.service.ts
- D:\global product\apps\api\src\books\notes.service.ts
- D:\global product\apps\api\prisma\schema.prisma
- D:\global product\apps\api\src\integration\books-integration.service.ts
