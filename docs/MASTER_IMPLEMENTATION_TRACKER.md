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
| CRM-10 | CRM | territories | — | — | — | — | NOT STARTED |
| CRM-11 | CRM | record rules | — | — | — | — | NOT STARTED |
| CRM-12 | CRM | quote print/PDF and customer link (no email) | yes | yes | yes | pass | IMPLEMENTED |
| CRM-13 | CRM | price books | — | — | — | — | NOT STARTED |
| CRM-14 | CRM | multi-currency | — | — | — | — | NOT STARTED |
| CRM-15 | CRM | won deal → sales order | — | — | — | — | NOT STARTED |
| BOOK-01 | Books | ledger | yes | yes | yes | pass | VERIFIED |
| BOOK-02 | Books | GST invoices/bills | yes | yes | yes | pass | VERIFIED |
| BOOK-03 | Books | payments | yes | yes | yes | pass | VERIFIED |
| BOOK-04 | Books | notes | yes | yes | yes | pass | VERIFIED |
| BOOK-05 | Books | reconciliation (CSV) | yes | yes | yes | pass | VERIFIED |
| BOOK-06 | Books | period lock | yes | yes | yes | pass | VERIFIED |
| BOOK-07 | Books | reports | yes | yes | yes | pass | VERIFIED |
| BOOK-08 | Books | recurring | — | — | — | — | NOT STARTED |
| BOOK-09 | Books | multi-currency | — | — | — | — | NOT STARTED |
| BOOK-10 | Books | GSTR/e-invoice/e-way | — | — | — | — | BLOCKED (provider/credentials) |
| BOOK-11 | Books | TDS | — | — | — | — | NOT STARTED |
| BOOK-12 | Books | assets | — | — | — | — | NOT STARTED |
| BOOK-13 | Books | budgets (monthly, against actuals) | yes | yes | yes | pass | VERIFIED |
| BOOK-14 | Books | cash flow | yes | yes | yes | pass | VERIFIED |
| BOOK-15 | Books | PDF via browser print (no email) | — | yes | — | none | IMPLEMENTED |
| BOOK-16 | Books | OFX/MT940 | — | — | — | — | NOT STARTED |
| INVE-01 | Inventory | stock ledger | yes | yes | yes | pass | VERIFIED |
| INVE-02 | Inventory | weighted average | yes | yes | yes | pass | VERIFIED |
| INVE-03 | Inventory | batch/serial | yes | yes | yes | pass | VERIFIED |
| INVE-04 | Inventory | warehouses | yes | yes | yes | pass | VERIFIED |
| INVE-05 | Inventory | PO/SO | yes | yes | yes | pass | VERIFIED |
| INVE-06 | Inventory | reorder | yes | yes | yes | pass | VERIFIED |
| INVE-07 | Inventory | FIFO/LIFO | — | — | — | — | NOT STARTED |
| INVE-08 | Inventory | variants/kits/UoM | — | — | — | — | NOT STARTED |
| INVE-09 | Inventory | bins | — | — | — | — | NOT STARTED |
| INVE-10 | Inventory | stock-take | yes | yes | yes | pass | VERIFIED |
| INVE-11 | Inventory | reservations | — | — | — | — | NOT STARTED |
| INVE-12 | Inventory | barcode print/scan | — | — | — | — | NOT STARTED |
| INVE-13 | Inventory | product CSV import/export | yes | yes | yes | pass | VERIFIED |
| INVE-14 | Inventory | images | — | — | — | — | NOT STARTED |
| INVE-15 | Inventory | price lists | — | — | — | — | NOT STARTED |
| PEOP-01 | People | employees | yes | yes | yes | pass | VERIFIED |
| PEOP-02 | People | departments | yes | yes | yes | pass | VERIFIED |
| PEOP-03 | People | leave | yes | yes | yes | pass | VERIFIED |
| PEOP-04 | People | attendance | yes | yes | yes | pass | VERIFIED |
| PEOP-05 | People | holidays | yes | yes | yes | pass | VERIFIED |
| PEOP-06 | People | payroll components | yes | yes | yes | pass | VERIFIED |
| PEOP-07 | People | statutory PF/ESI/PT/TDS | — | — | — | — | NOT STARTED |
| PEOP-08 | People | payslips | — | — | — | — | NOT STARTED |
| PEOP-09 | People | payouts | — | — | — | — | NOT STARTED |
| PEOP-10 | People | shifts | — | — | — | — | NOT STARTED |
| PEOP-11 | People | performance | — | — | — | — | NOT STARTED |
| PEOP-12 | People | onboarding | — | — | — | — | NOT STARTED |
| PEOP-13 | People | documents | — | — | — | — | NOT STARTED |
| PROJ-01 | Projects | projects | yes | yes | yes | pass | VERIFIED |
| PROJ-02 | Projects | board | yes | yes | yes | pass | VERIFIED |
| PROJ-03 | Projects | time | yes | yes | yes | pass | VERIFIED |
| PROJ-04 | Projects | approval | yes | yes | yes | pass | VERIFIED |
| PROJ-05 | Projects | hourly billing | yes | yes | yes | pass | VERIFIED |
| PROJ-06 | Projects | timeline with milestones (not a draggable Gantt) | yes | yes | yes | pass | IMPLEMENTED |
| PROJ-07 | Projects | dependencies | yes | yes | yes | pass | VERIFIED |
| PROJ-08 | Projects | subtasks | yes | yes | yes | pass | VERIFIED |
| PROJ-09 | Projects | timers | yes | yes | yes | pass | VERIFIED |
| PROJ-10 | Projects | fixed/milestone billing | — | — | — | — | NOT STARTED |
| PROJ-11 | Projects | portal | — | — | — | — | NOT STARTED |
| DESK-01 | Desk | tickets | yes | yes | yes | pass | VERIFIED |
| DESK-02 | Desk | replies | yes | yes | yes | pass | VERIFIED |
| DESK-03 | Desk | SLA | yes | yes | yes | pass | VERIFIED |
| DESK-04 | Desk | canned replies | yes | yes | yes | pass | VERIFIED |
| DESK-05 | Desk | knowledge base | yes | yes | yes | pass | VERIFIED |
| DESK-06 | Desk | overdue alerts | yes | yes | yes | pass | VERIFIED |
| DESK-07 | Desk | auto-close | yes | yes | yes | pass | VERIFIED |
| DESK-08 | Desk | email-to-ticket | — | — | — | — | NOT STARTED |
| DESK-09 | Desk | chat | — | — | — | — | NOT STARTED |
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
| CAMP-06 | Campaigns | queue | — | — | — | — | NOT STARTED |
| CAMP-07 | Campaigns | signed tracking tokens | — | — | — | — | NOT STARTED |
| CAMP-08 | Campaigns | bounces | — | — | — | — | NOT STARTED |
| CAMP-09 | Campaigns | A/B | — | — | — | — | NOT STARTED |
| CAMP-10 | Campaigns | drip | — | — | — | — | NOT STARTED |
| CAMP-11 | Campaigns | SMS/WhatsApp | — | — | — | — | BLOCKED (provider/credentials) |
| ANAL-01 | Analytics | metric explorer | yes | yes | yes | pass | VERIFIED |
| ANAL-02 | Analytics | dashboards | yes | yes | yes | pass | VERIFIED |
| ANAL-03 | Analytics | CSV | yes | yes | yes | pass | VERIFIED |
| ANAL-04 | Analytics | custom metrics | — | — | — | — | NOT STARTED |
| ANAL-05 | Analytics | joins | — | — | — | — | NOT STARTED |
| ANAL-06 | Analytics | PDF | — | — | — | — | NOT STARTED |
| ANAL-07 | Analytics | schedules | — | — | — | — | NOT STARTED |
| ANAL-08 | Analytics | newer products' metrics | yes | yes | yes | pass | IMPLEMENTED |
| WORK-01 | WorkDrive | files | yes | yes | yes | pass | VERIFIED |
| WORK-02 | WorkDrive | versions | yes | yes | yes | pass | VERIFIED |
| WORK-03 | WorkDrive | folder access rules | yes | yes | yes | pass | VERIFIED |
| WORK-04 | WorkDrive | activity | yes | yes | yes | pass | VERIFIED |
| WORK-05 | WorkDrive | S3 | — | — | — | — | NOT STARTED |
| WORK-06 | WorkDrive | malware scan | — | — | — | — | NOT STARTED |
| WORK-07 | WorkDrive | preview | — | — | — | — | NOT STARTED |
| WORK-08 | WorkDrive | public links | yes | yes | yes | pass | VERIFIED |
| WORK-09 | WorkDrive | full-text search | — | — | — | — | NOT STARTED |
| WORK-10 | WorkDrive | role/department sharing | — | — | — | — | NOT STARTED |
| SIGN-01 | Sign | sequential signing | yes | yes | yes | pass | VERIFIED |
| SIGN-02 | Sign | audit trail | yes | yes | yes | pass | VERIFIED |
| SIGN-03 | Sign | verification | yes | yes | yes | pass | VERIFIED |
| SIGN-04 | Sign | PDF field placement/stamping | — | — | — | — | NOT STARTED |
| SIGN-05 | Sign | parallel | — | — | — | — | NOT STARTED |
| SIGN-06 | Sign | certificate/Aadhaar signing | — | — | — | — | BLOCKED (provider/credentials) |
| SIGN-07 | Sign | inbox | — | — | — | — | NOT STARTED |
| FORM-01 | Forms | builder | yes | yes | yes | pass | VERIFIED |
| FORM-02 | Forms | public forms | yes | yes | yes | pass | VERIFIED |
| FORM-03 | Forms | submissions → CRM | yes | yes | yes | pass | VERIFIED |
| FORM-04 | Forms | file fields | — | — | — | — | NOT STARTED |
| FORM-05 | Forms | edit after publish | — | — | — | — | NOT STARTED |
| FORM-06 | Forms | conditions | — | — | — | — | NOT STARTED |
| FORM-07 | Forms | pages | — | — | — | — | NOT STARTED |
| FORM-08 | Forms | CAPTCHA | — | — | — | — | NOT STARTED |
| FLOW-01 | Flow | event triggers | yes | yes | yes | pass | VERIFIED |
| FLOW-02 | Flow | conditions | yes | yes | yes | pass | VERIFIED |
| FLOW-03 | Flow | actions | yes | yes | yes | pass | VERIFIED |
| FLOW-04 | Flow | run history | yes | yes | yes | pass | VERIFIED |
| FLOW-05 | Flow | webhook action (no email action) | yes | yes | — | none | IMPLEMENTED |
| FLOW-06 | Flow | cron | — | — | — | — | NOT STARTED |
| FLOW-07 | Flow | delays | — | — | — | — | NOT STARTED |
| FLOW-08 | Flow | branches | — | — | — | — | NOT STARTED |
| FLOW-09 | Flow | canvas | — | — | — | — | NOT STARTED |
| BILL-01 | Billing | plans | yes | yes | yes | pass | VERIFIED |
| BILL-02 | Billing | subscriptions | yes | yes | yes | pass | VERIFIED |
| BILL-03 | Billing | invoicing run | yes | yes | yes | pass | VERIFIED |
| BILL-04 | Billing | gateways | — | — | — | — | BLOCKED (provider/credentials) |
| BILL-05 | Billing | proration | — | — | — | — | NOT STARTED |
| BILL-06 | Billing | usage | — | — | — | — | NOT STARTED |
| BILL-07 | Billing | coupons | — | — | — | — | NOT STARTED |
| BILL-08 | Billing | portal | — | — | — | — | NOT STARTED |
| COMM-01 | Commerce | public store | yes | yes | yes | pass | VERIFIED |
| COMM-02 | Commerce | cart | yes | yes | yes | pass | VERIFIED |
| COMM-03 | Commerce | orders | yes | yes | yes | pass | VERIFIED |
| COMM-04 | Commerce | payment | — | — | — | — | NOT STARTED |
| COMM-05 | Commerce | reservation | — | — | — | — | NOT STARTED |
| COMM-06 | Commerce | shipping | — | — | — | — | NOT STARTED |
| COMM-07 | Commerce | discounts | — | — | — | — | NOT STARTED |
| COMM-08 | Commerce | images | — | — | — | — | NOT STARTED |
| COMM-09 | Commerce | accounts | — | — | — | — | NOT STARTED |
| COMM-10 | Commerce | returns | — | — | — | — | NOT STARTED |
| CREA-01 | Creator | custom apps | yes | yes | yes | pass | VERIFIED |
| CREA-02 | Creator | tables | yes | yes | yes | pass | VERIFIED |
| CREA-03 | Creator | fields | yes | yes | yes | pass | VERIFIED |
| CREA-04 | Creator | records | yes | yes | yes | pass | VERIFIED |
| CREA-05 | Creator | formulas | yes | yes | yes | pass | VERIFIED |
| CREA-06 | Creator | page/report designer | — | — | — | — | NOT STARTED |
| CREA-07 | Creator | scripts | — | — | — | — | NOT STARTED |
| CREA-08 | Creator | imports | — | — | — | — | NOT STARTED |
| CREA-09 | Creator | field permissions | — | — | — | — | NOT STARTED |
| EXPE-01 | Expense | claims | yes | yes | yes | pass | VERIFIED |
| EXPE-02 | Expense | receipts | yes | yes | yes | pass | VERIFIED |
| EXPE-03 | Expense | approval → Books | yes | yes | yes | pass | VERIFIED |
| EXPE-04 | Expense | OCR | — | — | — | — | NOT STARTED |
| EXPE-05 | Expense | limits | — | — | — | — | NOT STARTED |
| EXPE-06 | Expense | mileage | — | — | — | — | NOT STARTED |
| EXPE-07 | Expense | advances | — | — | — | — | NOT STARTED |
| EXPE-08 | Expense | currency | — | — | — | — | NOT STARTED |
| RECR-01 | Recruit | jobs | yes | yes | yes | pass | VERIFIED |
| RECR-02 | Recruit | candidates | yes | yes | yes | pass | VERIFIED |
| RECR-03 | Recruit | interviews | yes | yes | yes | pass | VERIFIED |
| RECR-04 | Recruit | hire → People | yes | yes | yes | pass | VERIFIED |
| RECR-05 | Recruit | public careers page | yes | yes | yes | pass | VERIFIED |
| RECR-06 | Recruit | offers | — | — | — | — | NOT STARTED |
| RECR-07 | Recruit | candidate email | — | — | — | — | NOT STARTED |
| RECR-08 | Recruit | job editing UI | — | — | — | — | NOT STARTED |
| MAIL-01 | Mail | folders | yes | yes | yes | pass | VERIFIED |
| MAIL-02 | Mail | compose | yes | yes | yes | pass | VERIFIED |
| MAIL-03 | Mail | reply | yes | yes | yes | pass | VERIFIED |
| MAIL-04 | Mail | drafts | yes | yes | yes | pass | VERIFIED |
| MAIL-05 | Mail | SMTP send | yes | yes | yes | pass | VERIFIED |
| MAIL-06 | Mail | IMAP | — | — | — | — | BLOCKED (provider/credentials) |
| MAIL-07 | Mail | attachments | — | — | — | — | NOT STARTED |
| MAIL-08 | Mail | HTML | — | — | — | — | NOT STARTED |
| MAIL-09 | Mail | signatures | — | — | — | — | NOT STARTED |
| MAIL-10 | Mail | labels | — | — | — | — | NOT STARTED |
| GMTA-01 | GMT AI | permission-limited tools | yes | yes | yes | pass | VERIFIED |
| GMTA-02 | GMT AI | confirm-before-write | yes | yes | yes | pass | VERIFIED |
| GMTA-03 | GMT AI | never run against the real API | — | — | — | — | NOT STARTED |
| GMTA-04 | GMT AI | streaming | — | — | — | — | NOT STARTED |
| GMTA-05 | GMT AI | opt-in switch | — | — | — | — | NOT STARTED |
| GMTA-06 | GMT AI | token tracking | — | — | — | — | NOT STARTED |
| GMTA-07 | GMT AI | most product tools | — | — | — | — | NOT STARTED |

## Platform
| ID | Feature | Status |
|---|---|---|
| PLAT-01 | Global search (permission-filtered, ranked, keyboard, recent) — no index or paging | IMPLEMENTED |
| PLAT-02 | Dark mode, mobile menu | VERIFIED |
| PLAT-03 | System theme, brand colours, product launcher | NOT STARTED |
| PLAT-04 | Refresh token in httpOnly cookie (access token stays in sessionStorage) | VERIFIED |
| PLAT-05 | Optional enforced email verification | VERIFIED |
| PLAT-06 | Branches | NOT STARTED |
| PLAT-07 | Mail queue, templates, delivery log | NOT STARTED |
| PLAT-08 | Real SMTP delivery | BLOCKED (credentials) |
| PLAT-09 | OIDC / SAML | NOT STARTED |
| PLAT-10 | Realtime (SSE/WebSocket) | NOT STARTED |
| PLAT-11 | Redis + BullMQ | NOT STARTED |
| PLAT-12 | Shared packages and UI library | NOT STARTED |
| PLAT-13 | S3, malware scan, file cleanup | NOT STARTED |
| PLAT-14 | Docker, Nginx, CI, backups (files written, never built or run) | IMPLEMENTED |
| PLAT-15 | Component, security and load tests | NOT STARTED |
| PLAT-16 | Scoped, expiring API keys usable on product routes | VERIFIED |
| PLAT-17 | Signed outbound webhooks with retries and private-address blocking | VERIFIED |
