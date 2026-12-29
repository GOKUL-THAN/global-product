# User guide

Each product has its own section in the left menu; you see only those your role and product access allow.

## Dashboard
Figures for this month, this quarter or the financial year (from 1 April), compared with the same stretch of the previous period. Click a card to open the underlying records. "Needs attention" lists overdue invoices and tasks, missed SLA times, low stock, and changes of more than 25% (expenses up or revenue down). Revenue and expenses come from the ledger, so drafts are not counted.

## Security
**Security** in the menu: turn on two-factor sign-in, change your password (your other sessions are signed out), end sessions, and review recent sign-in activity.

## Compliance
- Everyone: read published policies and select **I have read this**; report an incident and follow your own reports.
- Organization admins: write and publish policies (publishing a change asks everyone to read it again), see acknowledgement history, keep the risk register (score = likelihood × impact, 15+ is high) and export it, update incidents, and track privacy requests.

Closing a privacy request records the outcome; it does not change or delete data elsewhere. These records support compliance work but are not a certification.

## Time zones, dates and money

- **My time zone** (Security page): dates and times are shown to you in this zone. Left empty, the organization's zone is used, and failing that your device's.
- **Organization time zone** (Workspace page, organization administrators; also saved from Analytics settings): decides what counts as "today" for new documents, attendance, billing, recurring documents, quote and offer expiry, ageing and support business hours. Left empty, the server default applies (`ORG_TIMEZONE`, Asia/Kolkata).
- Dates read like "5 Jan 2027" and money uses Indian grouping. A due date or holiday is a calendar day and reads the same in every zone.
- **Bookings**: opening hours belong to a named time zone, so they follow daylight saving. Visitors see free times in their own zone. Services created earlier with a UTC offset other than India's keep the fixed offset until you edit and save them.

## Customer 360 (one customer across products)

Open **Customer 360** in the menu. Each entry is one customer, gathered from CRM accounts, contacts and leads, Books customers, Inventory customers, shop accounts and orders, and Desk tickets. You see it if you can read at least one of CRM, Books, Inventory, Desk or Commerce, and only the parts your access allows.

- **Automatic grouping.** CRM contacts sit with their account. A Books customer that the suite created from a CRM or Inventory record sits with that record. Tickets and guest orders are matched by email address.
- **Suggested matches** lists customers that share a GSTIN, email, phone number or name. Nothing is merged on its own. Choose **Keep this and merge**, or **Not the same customer**.
- **Merge, move, separate.** On a customer page you can merge another customer in, move one record to another customer, or separate a record. Merges can be undone from **Merge history**, newest first. Product records themselves are never changed.
- You need write access to every product that holds records of the customers involved.
- Vendors and suppliers are not listed.
- A shared address (for example accounts@) can show the same ticket under two customers; the page says so.

Open a customer from a CRM account, contact or lead, a Books or Inventory customer, a ticket or an online order with **Open customer**.

## Books: company, tax system and exchange rates

**Needs accountant review before real use.**

Books, then Company & tax. Each organization has one company (legal entity). It starts as an Indian GST company in INR; GSTIN and state stay under Admin, Organization.

- A Books administrator can change the company to VAT or sales tax with another base currency (two-decimal currencies only) until the first document or journal entry exists. After that both are fixed.
- VAT and sales tax companies set up tax codes: a code, a total rate and optional components (for example state and city). To change a rate, add the same code again with the date it applies from. Documents use the rate in force on their issue date.
- Prices exclude tax. Each line is rounded on its own, half up, and each component separately.
- VAT paid on bills is recorded as tax to claim. Sales tax paid on bills is part of the cost.
- Exchange rates (base currency per one unit) are used when no rate is typed on a document. A typed rate wins.
- The tax summary on the same screen shows tax on sales, tax to claim and the net for a month. It is not a tax return.

Not available to VAT and sales tax companies: GSTR-3B, GSTR-1, the GST summary, quotes, subscription billing and the online store. Invoices drafted from won deals, shipments and time billing carry no tax until you pick a code on each line.

The "all companies" report refuses to add up companies with different base currencies.
