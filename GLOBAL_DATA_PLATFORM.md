# Data platform

## Today
One PostgreSQL database serves both work and reporting. CRM has duplicate detection and merge.
CSV import and export on several records, a whole-organization JSON export, and custom metrics.
No warehouse, pipelines, catalog, lineage, quality rules, masking or retention schedule.

## Sources of truth
CRM: sales relationships. Books: money. Inventory: stock and products. People: employees.
Billing: subscriptions. Commerce: online orders. Customers still exist separately in CRM, Books,
Inventory, Desk and Commerce; a shared customer identity is the first master-data task.

## Order
1. Shared customer identity. 2. Retention and anonymization for personal data. 3. A read replica for
reporting. 4. A warehouse only when measured reporting load calls for one.
