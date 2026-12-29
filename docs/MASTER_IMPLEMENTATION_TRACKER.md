> **Superseded on 2026-12-29.** The only current status file is [PROGRESS.md](../PROGRESS.md). This page is kept as history and may be wrong.

# Master implementation tracker
Statuses: NOT STARTED, IN PROGRESS, IMPLEMENTED, TESTING, VERIFIED, BLOCKED. VERIFIED means automated tests ran and passed; it does not mean tried against real external services.

| ID | Product | Feature | Backend | Frontend | Database | Tests | Status |
|---|---|---|---|---|---|---|---|
| CRM-01 | CRM | leads | yes | yes | yes | pass | VERIFIED |
| CRM-02 | CRM | contacts | yes | yes | yes | pass | VERIFIED |
| CRM-03 | CRM | accounts | yes | yes | yes | pass | VERIFIED |
| CRM-04 | CRM | deals | yes | yes | yes | pass | VERIFIED |
| CRM-05 | CRM | activities | yes | yes | yes | pass | VERIFIED |
| CRM-06 | CRM | custom fields | yes | yes | yes | pass | VERIFIED |
| CRM-07 | CRM | quotes | yes | yes | yes | pass | VERIFIED |
| CRM-08 | CRM | CSV | yes | yes | yes | pass | VERIFIED |
| CRM-09 | CRM | email/WhatsApp/telephony/calendar | — | — | — | — | BLOCKED (provider/credentials) |
| CRM-10 | CRM | territories | yes | yes | yes | api | IMPLEMENTED |
| CRM-11 | CRM | record rules | yes | yes | yes | api | IMPLEMENTED |
| CRM-12 | CRM | quote print/PDF and customer link (no email) | yes | yes | yes | pass | IMPLEMENTED |
| CRM-13 | CRM | price books | yes | yes | yes | api | IMPLEMENTED |
| CRM-14 | CRM | multi-currency | yes | yes | yes | api | IMPLEMENTED |
| CRM-15 | CRM | won deal → sales order | yes | yes | yes | api | IMPLEMENTED |
| BOOK-01 | Books | ledger | yes | yes | yes | pass | VERIFIED |
| BOOK-02 | Books | GST invoices/bills | yes | yes | yes | pass | VERIFIED |
| BOOK-03 | Books | payments | yes | yes | yes | pass | VERIFIED |
| BOOK-04 | Books | notes | yes | yes | yes | pass | VERIFIED |
| BOOK-05 | Books | reconciliation (CSV) | yes | yes | yes | pass | VERIFIED |
| BOOK-06 | Books | period lock | yes | yes | yes | pass | VERIFIED |
| BOOK-07 | Books | reports | yes | yes | yes | pass | VERIFIED |
| BOOK-08 | Books | recurring | yes | yes | yes | api | IMPLEMENTED |
| BOOK-09 | Books | multi-currency | yes | yes | yes | api | IMPLEMENTED |
| BOOK-10 | Books | GSTR/e-invoice/e-way | — | — | — | — | BLOCKED (provider/credentials) |
| BOOK-11 | Books | TDS | yes | yes | yes | api | IMPLEMENTED |
| BOOK-12 | Books | assets | yes | yes | yes | api | IMPLEMENTED |
| BOOK-13 | Books | budgets (monthly, against actuals) | yes | yes | yes | pass | VERIFIED |
| BOOK-14 | Books | cash flow | yes | yes | yes | pass | VERIFIED |
| BOOK-15 | Books | PDF via browser print (no email) | — | yes | — | none | IMPLEMENTED |
| BOOK-16 | Books | OFX/MT940 | yes | yes | yes | api | IMPLEMENTED |
| INVE-01 | Inventory | stock ledger | yes | yes | yes | pass | VERIFIED |
| INVE-02 | Inventory | weighted average | yes | yes | yes | pass | VERIFIED |
| INVE-03 | Inventory | batch/serial | yes | yes | yes | pass | VERIFIED |
| INVE-04 | Inventory | warehouses | yes | yes | yes | pass | VERIFIED |
| INVE-05 | Inventory | PO/SO | yes | yes | yes | pass | VERIFIED |
| INVE-06 | Inventory | reorder | yes | yes | yes | pass | VERIFIED |
| INVE-07 | Inventory | FIFO/LIFO | yes | yes | yes | api | IMPLEMENTED |
| INVE-08 | Inventory | variants/kits/UoM | yes | yes | yes | api | IMPLEMENTED |
| INVE-09 | Inventory | bins | yes | yes | yes | api | IMPLEMENTED |
| INVE-10 | Inventory | stock-take | yes | yes | yes | pass | VERIFIED |
| INVE-11 | Inventory | reservations | yes | yes | yes | api | IMPLEMENTED |
| INVE-12 | Inventory | barcode print/scan | yes | yes | yes | api | IMPLEMENTED |
| INVE-13 | Inventory | product CSV import/export | yes | yes | yes | pass | VERIFIED |
| INVE-14 | Inventory | images | yes | yes | yes | api | IMPLEMENTED |
| INVE-15 | Inventory | price lists | yes | yes | yes | api | IMPLEMENTED |
| PEOP-01 | People | employees | yes | yes | yes | pass | VERIFIED |
| PEOP-02 | People | departments | yes | yes | yes | pass | VERIFIED |
| PEOP-03 | People | leave | yes | yes | yes | pass | VERIFIED |
| PEOP-04 | People | attendance | yes | yes | yes | pass | VERIFIED |
| PEOP-05 | People | holidays | yes | yes | yes | pass | VERIFIED |
| PEOP-06 | People | payroll components | yes | yes | yes | pass | VERIFIED |
| PEOP-07 | People | statutory PF/ESI/PT/TDS | yes | yes | yes | api | IMPLEMENTED |
| PEOP-08 | People | payslips | yes | yes | yes | api | IMPLEMENTED |
| PEOP-09 | People | payouts | yes | yes | yes | api | IMPLEMENTED |
| PEOP-10 | People | shifts | yes | yes | yes | api | IMPLEMENTED |
| PEOP-11 | People | performance | yes | yes | yes | api | IMPLEMENTED |
| PEOP-12 | People | onboarding | yes | yes | yes | api | IMPLEMENTED |
| PEOP-13 | People | documents | yes | yes | yes | api | IMPLEMENTED |
| PROJ-01 | Projects | projects | yes | yes | yes | pass | VERIFIED |
| PROJ-02 | Projects | board | yes | yes | yes | pass | VERIFIED |
| PROJ-03 | Projects | time | yes | yes | yes | pass | VERIFIED |
| PROJ-04 | Projects | approval | yes | yes | yes | pass | VERIFIED |
| PROJ-05 | Projects | hourly billing | yes | yes | yes | pass | VERIFIED |
| PROJ-06 | Projects | timeline with milestones (not a draggable Gantt) | yes | yes | yes | pass | IMPLEMENTED |
| PROJ-07 | Projects | dependencies | yes | yes | yes | pass | VERIFIED |
| PROJ-08 | Projects | subtasks | yes | yes | yes | pass | VERIFIED |
| PROJ-09 | Projects | timers | yes | yes | yes | pass | VERIFIED |
| PROJ-10 | Projects | fixed/milestone billing | yes | yes | yes | api | IMPLEMENTED |
| PROJ-11 | Projects | portal | yes | yes | yes | api | IMPLEMENTED |
| DESK-01 | Desk | tickets | yes | yes | yes | pass | VERIFIED |
| DESK-02 | Desk | replies | yes | yes | yes | pass | VERIFIED |
| DESK-03 | Desk | SLA | yes | yes | yes | pass | VERIFIED |
| DESK-04 | Desk | canned replies | yes | yes | yes | pass | VERIFIED |
| DESK-05 | Desk | knowledge base | yes | yes | yes | pass | VERIFIED |
| DESK-06 | Desk | overdue alerts | yes | yes | yes | pass | VERIFIED |
| DESK-07 | Desk | auto-close | yes | yes | yes | pass | VERIFIED |
| DESK-08 | Desk | email-to-ticket | yes | yes | yes | api | IMPLEMENTED |
| DESK-09 | Desk | chat | yes | yes | yes | api | IMPLEMENTED |
| DESK-10 | Desk | public help centre and rating page (no customer login) | yes | yes | yes | pass | IMPLEMENTED |
| DESK-11 | Desk | attachments | yes | yes | yes | pass | VERIFIED |
| DESK-12 | Desk | merge | yes | yes | yes | pass | VERIFIED |
| DESK-13 | Desk | auto-assignment (no teams) | yes | yes | yes | pass | IMPLEMENTED |
| DESK-14 | Desk | business hours | yes | yes | yes | pass | VERIFIED |
| DESK-15 | Desk | CSAT | yes | yes | yes | pass | VERIFIED |
| CAMP-01 | Campaigns | segments | yes | yes | yes | pass | VERIFIED |
| CAMP-02 | Campaigns | campaigns | yes | yes | yes | pass | VERIFIED |
| CAMP-03 | Campaigns | send | yes | yes | yes | pass | VERIFIED |
| CAMP-04 | Campaigns | open/click records | yes | yes | yes | pass | VERIFIED |
| CAMP-05 | Campaigns | unsubscribe link | yes | yes | yes | pass | VERIFIED |
| CAMP-06 | Campaigns | queue | yes | yes | yes | api | IMPLEMENTED |
| CAMP-07 | Campaigns | signed tracking tokens | yes | yes | yes | api | IMPLEMENTED |
| CAMP-08 | Campaigns | bounces | yes | yes | yes | api | IMPLEMENTED |
| CAMP-09 | Campaigns | A/B | yes | yes | yes | api | IMPLEMENTED |
| CAMP-10 | Campaigns | drip | yes | yes | yes | api | IMPLEMENTED |
| CAMP-11 | Campaigns | SMS/WhatsApp | — | — | — | — | BLOCKED (provider/credentials) |
| ANAL-01 | Analytics | metric explorer | yes | yes | yes | pass | VERIFIED |
| ANAL-02 | Analytics | dashboards | yes | yes | yes | pass | VERIFIED |
| ANAL-03 | Analytics | CSV | yes | yes | yes | pass | VERIFIED |
| ANAL-04 | Analytics | custom metrics | yes | yes | yes | api | IMPLEMENTED |
| ANAL-05 | Analytics | joins | yes | yes | yes | api | IMPLEMENTED |
| ANAL-06 | Analytics | PDF | yes | yes | yes | api | IMPLEMENTED |
| ANAL-07 | Analytics | schedules | yes | yes | yes | api | IMPLEMENTED |
| ANAL-08 | Analytics | newer products' metrics | yes | yes | yes | pass | IMPLEMENTED |
| WORK-01 | WorkDrive | files | yes | yes | yes | pass | VERIFIED |
| WORK-02 | WorkDrive | versions | yes | yes | yes | pass | VERIFIED |
| WORK-03 | WorkDrive | folder access rules | yes | yes | yes | pass | VERIFIED |
| WORK-04 | WorkDrive | activity | yes | yes | yes | pass | VERIFIED |
| WORK-05 | WorkDrive | S3 | — | — | — | — | NOT STARTED |
| WORK-06 | WorkDrive | malware scan | yes | yes | yes | api | IMPLEMENTED |
| WORK-07 | WorkDrive | preview | yes | yes | yes | api | IMPLEMENTED |
| WORK-08 | WorkDrive | public links | yes | yes | yes | pass | VERIFIED |
| WORK-09 | WorkDrive | full-text search | yes | yes | yes | api | IMPLEMENTED |
| WORK-10 | WorkDrive | role/department sharing | yes | yes | yes | api | IMPLEMENTED |
| SIGN-01 | Sign | sequential signing | yes | yes | yes | pass | VERIFIED |
| SIGN-02 | Sign | audit trail | yes | yes | yes | pass | VERIFIED |
| SIGN-03 | Sign | verification | yes | yes | yes | pass | VERIFIED |
| SIGN-04 | Sign | PDF field placement/stamping | — | — | — | — | NOT STARTED |
| SIGN-05 | Sign | parallel | yes | yes | yes | api | IMPLEMENTED |
| SIGN-06 | Sign | certificate/Aadhaar signing | — | — | — | — | BLOCKED (provider/credentials) |
| SIGN-07 | Sign | inbox | yes | yes | yes | api | IMPLEMENTED |
| FORM-01 | Forms | builder | yes | yes | yes | pass | VERIFIED |
| FORM-02 | Forms | public forms | yes | yes | yes | pass | VERIFIED |
| FORM-03 | Forms | submissions → CRM | yes | yes | yes | pass | VERIFIED |
| FORM-04 | Forms | file fields | yes | yes | yes | api | IMPLEMENTED |
| FORM-05 | Forms | edit after publish | yes | yes | yes | api | IMPLEMENTED |
| FORM-06 | Forms | conditions | yes | yes | yes | api | IMPLEMENTED |
| FORM-07 | Forms | pages | yes | yes | yes | api | IMPLEMENTED |
| FORM-08 | Forms | CAPTCHA | yes | yes | yes | api | IMPLEMENTED |
| FLOW-01 | Flow | event triggers | yes | yes | yes | pass | VERIFIED |
| FLOW-02 | Flow | conditions | yes | yes | yes | pass | VERIFIED |
| FLOW-03 | Flow | actions | yes | yes | yes | pass | VERIFIED |
| FLOW-04 | Flow | run history | yes | yes | yes | pass | VERIFIED |
| FLOW-05 | Flow | webhook action (no email action) | yes | yes | — | none | IMPLEMENTED |
| FLOW-06 | Flow | cron | yes | yes | yes | api | IMPLEMENTED |
| FLOW-07 | Flow | delays | yes | yes | yes | api | IMPLEMENTED |
| FLOW-08 | Flow | branches | yes | yes | yes | api | IMPLEMENTED |
| FLOW-09 | Flow | canvas | — | — | — | — | PARTIAL (diagram view; no drag-and-drop) |
| BILL-01 | Billing | plans | yes | yes | yes | pass | VERIFIED |
| BILL-02 | Billing | subscriptions | yes | yes | yes | pass | VERIFIED |
| BILL-03 | Billing | invoicing run | yes | yes | yes | pass | VERIFIED |
| BILL-04 | Billing | gateways | — | — | — | — | BLOCKED (provider/credentials) |
| BILL-05 | Billing | proration | yes | yes | yes | api | IMPLEMENTED |
| BILL-06 | Billing | usage | yes | yes | yes | api | IMPLEMENTED |
| BILL-07 | Billing | coupons | yes | yes | yes | api | IMPLEMENTED |
| BILL-08 | Billing | portal | yes | yes | yes | api | IMPLEMENTED |
| COMM-01 | Commerce | public store | yes | yes | yes | pass | VERIFIED |
| COMM-02 | Commerce | cart | yes | yes | yes | pass | VERIFIED |
| COMM-03 | Commerce | orders | yes | yes | yes | pass | VERIFIED |
| COMM-04 | Commerce | payment | — | — | — | — | BLOCKED (payment provider) |
| COMM-05 | Commerce | reservation | yes | yes | yes | api | IMPLEMENTED |
| COMM-06 | Commerce | shipping | yes | yes | yes | api | IMPLEMENTED |
| COMM-07 | Commerce | discounts | yes | yes | yes | api | IMPLEMENTED |
| COMM-08 | Commerce | images | yes | yes | yes | api | IMPLEMENTED |
| COMM-09 | Commerce | accounts | yes | yes | yes | api | IMPLEMENTED |
| COMM-10 | Commerce | returns | yes | yes | yes | api | IMPLEMENTED |
| CREA-01 | Creator | custom apps | yes | yes | yes | pass | VERIFIED |
| CREA-02 | Creator | tables | yes | yes | yes | pass | VERIFIED |
| CREA-03 | Creator | fields | yes | yes | yes | pass | VERIFIED |
| CREA-04 | Creator | records | yes | yes | yes | pass | VERIFIED |
| CREA-05 | Creator | formulas | yes | yes | yes | pass | VERIFIED |
| CREA-06 | Creator | page/report designer | — | — | — | — | PARTIAL (table reports only) |
| CREA-07 | Creator | scripts | — | — | — | — | NOT BUILT (running user-written code is not offered) |
| CREA-08 | Creator | imports | yes | yes | yes | api | IMPLEMENTED |
| CREA-09 | Creator | field permissions | yes | yes | yes | api | IMPLEMENTED |
| EXPE-01 | Expense | claims | yes | yes | yes | pass | VERIFIED |
| EXPE-02 | Expense | receipts | yes | yes | yes | pass | VERIFIED |
| EXPE-03 | Expense | approval → Books | yes | yes | yes | pass | VERIFIED |
| EXPE-04 | Expense | OCR | yes | yes | yes | api | IMPLEMENTED |
| EXPE-05 | Expense | limits | yes | yes | yes | api | IMPLEMENTED |
| EXPE-06 | Expense | mileage | yes | yes | yes | api | IMPLEMENTED |
| EXPE-07 | Expense | advances | yes | yes | yes | api | IMPLEMENTED |
| EXPE-08 | Expense | currency | yes | yes | yes | api | IMPLEMENTED |
| RECR-01 | Recruit | jobs | yes | yes | yes | pass | VERIFIED |
| RECR-02 | Recruit | candidates | yes | yes | yes | pass | VERIFIED |
| RECR-03 | Recruit | interviews | yes | yes | yes | pass | VERIFIED |
| RECR-04 | Recruit | hire → People | yes | yes | yes | pass | VERIFIED |
| RECR-05 | Recruit | public careers page | yes | yes | yes | pass | VERIFIED |
| RECR-06 | Recruit | offers | yes | yes | yes | api | IMPLEMENTED |
| RECR-07 | Recruit | candidate email | yes | yes | yes | api | IMPLEMENTED |
| RECR-08 | Recruit | job editing UI | yes | yes | yes | api | IMPLEMENTED |
| MAIL-01 | Mail | folders | yes | yes | yes | pass | VERIFIED |
| MAIL-02 | Mail | compose | yes | yes | yes | pass | VERIFIED |
| MAIL-03 | Mail | reply | yes | yes | yes | pass | VERIFIED |
| MAIL-04 | Mail | drafts | yes | yes | yes | pass | VERIFIED |
| MAIL-05 | Mail | SMTP send | yes | yes | yes | pass | VERIFIED |
| MAIL-06 | Mail | IMAP | — | — | — | — | BLOCKED (provider/credentials) |
| MAIL-07 | Mail | attachments | yes | yes | yes | api | IMPLEMENTED |
| MAIL-08 | Mail | HTML | yes | yes | yes | api | IMPLEMENTED |
| MAIL-09 | Mail | signatures | yes | yes | yes | api | IMPLEMENTED |
| MAIL-10 | Mail | labels | yes | yes | yes | api | IMPLEMENTED |
| GMTA-01 | GMT AI | permission-limited tools | yes | yes | yes | pass | VERIFIED |
| GMTA-02 | GMT AI | confirm-before-write | yes | yes | yes | pass | VERIFIED |
| GMTA-03 | GMT AI | never run against the real API | — | — | — | — | BLOCKED (API key) |
| GMTA-04 | GMT AI | streaming | — | — | — | — | NOT STARTED |
| GMTA-05 | GMT AI | opt-in switch | yes | yes | yes | api | IMPLEMENTED |
| GMTA-06 | GMT AI | token tracking | yes | yes | yes | api | IMPLEMENTED |
| GMTA-07 | GMT AI | most product tools | — | — | — | — | PARTIAL |

## Platform
| ID | Feature | Status |
|---|---|---|
| PLAT-01 | Global search (permission-filtered, ranked, keyboard, recent) — no index or paging | IMPLEMENTED |
| PLAT-02 | Dark mode, mobile menu | VERIFIED |
| PLAT-03 | System theme, brand colours, product launcher | IMPLEMENTED |
| PLAT-04 | Refresh token in httpOnly cookie (access token stays in sessionStorage) | VERIFIED |
| PLAT-05 | Optional enforced email verification | VERIFIED |
| PLAT-06 | Branches | PARTIAL (employees and warehouses only) |
| PLAT-07 | Mail queue, templates, delivery log | PARTIAL (queue and delivery log; no editable system templates) |
| PLAT-08 | Real SMTP delivery | BLOCKED (credentials) |
| PLAT-09 | OIDC / SAML | PARTIAL (OIDC sign-in; no SAML) |
| PLAT-10 | Realtime (SSE/WebSocket) | IMPLEMENTED (server-sent events for notifications) |
| PLAT-11 | Redis + BullMQ | NOT STARTED |
| PLAT-12 | Shared packages and UI library | NOT STARTED |
| PLAT-13 | S3, malware scan, file cleanup | PARTIAL (optional ClamAV scan) |
| PLAT-14 | Docker, Nginx, CI, backups (files written, never built or run) | IMPLEMENTED |
| PLAT-15 | Component, security and load tests | NOT STARTED |
| PLAT-16 | Scoped, expiring API keys usable on product routes | VERIFIED |
| PLAT-17 | Signed outbound webhooks with retries and private-address blocking | VERIFIED |
| PLAT-18 | Insights: cash forecast, payment and churn risk, restock and deal estimates, duplicate checks (fixed rules, not a trained model) | IMPLEMENTED |
| PLAT-19 | Organization data export (JSON; no files, mail or AI chats) | IMPLEMENTED |
| PLAT-20 | Installable web app with an offline notice (no offline use) | IMPLEMENTED |
| PLAT-21 | GSTR-1 working list (CSV; not a filing) | IMPLEMENTED |
| PLAT-22 | AI receipt reading and ticket reply drafts (tested with a stand-in model only) | IMPLEMENTED |
