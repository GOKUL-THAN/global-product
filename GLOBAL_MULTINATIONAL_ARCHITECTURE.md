# Multinational architecture

## Today
Each organization has one country, currency and GST identity. Branches label employees and warehouses.
Invoices and bills can be in foreign currency, booked in INR. A group is several unconnected organizations.

## Needed, in order
1. Legal entity as a first-class record that every journal, document and tax setting refers to.
2. A company group linking organizations, with access granted entity by entity, never by default.
3. Per-entity base currency and exchange rates.
4. Intercompany documents that post on both sides, then matching and elimination entries.
5. Consolidated statements.
6. Country tax and payroll rules behind an interface; GST becomes the first implementation.
7. Time zones and translated interface.

Steps 1 to 6 change accounting records and need an accountant's sign-off before they are built.
None is started.
