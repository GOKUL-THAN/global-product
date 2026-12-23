# Database architecture

PostgreSQL, accessed through Prisma 6. Generated 2026-12-23 from `apps/api/prisma/schema.prisma`: 130 tables, 27 hand-written migrations.

## Rules
- Tenant tables carry `organizationId`; services filter on the value from the access token. There is no row-level security, so isolation depends on every query doing this.
- Money is `BigInt` paise. No floating point.
- Journals, closed tickets and signed requests are protected by database triggers.
- Document numbers come from per-organization sequence tables.
- Integrations use a transactional outbox (`outbox_events`) and `integration_links` for idempotency.

## Known weaknesses
- `schema.prisma` has drifted from some early migrations; review any generated SQL.
- No connection pooler, materialized views, slow-query monitoring or load test with large data.

## Tables without an organizationId column
`organizations`, `users`, `permissions`, `role_permissions`, `products`, `email_tokens`, `books_invoice_lines`, `books_bill_lines`, `books_journal_lines`, `inv_purchase_lines`, `inv_sales_lines`, `proj_members`, `proj_task_comments`, `books_note_lines`, `crm_quote_lines`, `creator_members`

These are global (users, products) or are reached only through a parent row.

## All tables
| Model | Table | Tenant column | Indexes/uniques | Foreign keys |
|---|---|---|---|---|
| Organization | organizations | no | 0 | 0 |
| User | users | no | 0 | 0 |
| OrganizationUser | organization_users | yes | 2 | 2 |
| Role | roles | yes | 2 | 1 |
| Permission | permissions | no | 0 | 0 |
| RolePermission | role_permissions | no | 0 | 2 |
| UserRole | user_roles | yes | 2 | 3 |
| Product | products | no | 0 | 0 |
| ProductAccess | product_access | yes | 2 | 3 |
| Subscription | subscriptions | yes | 1 | 2 |
| Invoice | invoices | yes | 1 | 1 |
| AuditLog | audit_logs | yes | 1 | 2 |
| Notification | notifications | yes | 1 | 2 |
| Integration | integrations | yes | 1 | 1 |
| ApiKey | api_keys | yes | 1 | 1 |
| Session | sessions | yes | 2 | 2 |
| EmailToken | email_tokens | no | 1 | 1 |
| Invitation | invitations | yes | 1 | 2 |
| OutboxEvent | outbox_events | yes | 1 | 1 |
| CrmAccount | crm_accounts | yes | 1 | 0 |
| CrmContact | crm_contacts | yes | 2 | 1 |
| CrmLead | crm_leads | yes | 2 | 0 |
| CrmDeal | crm_deals | yes | 1 | 2 |
| CrmActivity | crm_activities | yes | 2 | 0 |
| CrmCustomField | crm_custom_fields | yes | 1 | 0 |
| BooksAccount | books_accounts | yes | 2 | 0 |
| BooksParty | books_parties | yes | 1 | 0 |
| BooksInvoice | books_invoices | yes | 3 | 1 |
| BooksInvoiceLine | books_invoice_lines | no | 1 | 1 |
| BooksBill | books_bills | yes | 2 | 1 |
| BooksBillLine | books_bill_lines | no | 1 | 1 |
| BooksPayment | books_payments | yes | 1 | 2 |
| BooksExpense | books_expenses | yes | 1 | 0 |
| BooksJournalEntry | books_journal_entries | yes | 2 | 0 |
| BooksJournalLine | books_journal_lines | no | 2 | 2 |
| BooksSequence | books_sequences | yes | 0 | 0 |
| InvCategory | inv_categories | yes | 1 | 0 |
| InvProduct | inv_products | yes | 3 | 1 |
| InvWarehouse | inv_warehouses | yes | 1 | 0 |
| InvPartner | inv_partners | yes | 1 | 0 |
| InvStockLevel | inv_stock_levels | yes | 2 | 0 |
| InvBatch | inv_batches | yes | 1 | 0 |
| InvBatchLevel | inv_batch_levels | yes | 2 | 0 |
| InvSerial | inv_serials | yes | 2 | 0 |
| InvMove | inv_moves | yes | 2 | 0 |
| InvPurchaseOrder | inv_purchase_orders | yes | 2 | 0 |
| InvPurchaseLine | inv_purchase_lines | no | 1 | 1 |
| InvSalesOrder | inv_sales_orders | yes | 2 | 0 |
| InvSalesLine | inv_sales_lines | no | 1 | 1 |
| InvSequence | inv_sequences | yes | 0 | 0 |
| IntegrationLink | integration_links | yes | 1 | 0 |
| ProjProject | proj_projects | yes | 2 | 0 |
| ProjMember | proj_members | no | 2 | 1 |
| ProjTask | proj_tasks | yes | 2 | 1 |
| ProjTaskComment | proj_task_comments | no | 1 | 1 |
| ProjTimeEntry | proj_time_entries | yes | 2 | 0 |
| ProjBillingBatch | proj_billing_batches | yes | 2 | 0 |
| ProjSequence | proj_sequences | yes | 0 | 0 |
| HrDepartment | hr_departments | yes | 1 | 0 |
| HrEmployee | hr_employees | yes | 4 | 0 |
| HrLeaveType | hr_leave_types | yes | 1 | 0 |
| HrLeaveBalance | hr_leave_balances | yes | 2 | 0 |
| HrLeaveLedger | hr_leave_ledger | yes | 1 | 0 |
| HrLeaveRequest | hr_leave_requests | yes | 2 | 0 |
| HrHoliday | hr_holidays | yes | 1 | 0 |
| HrAttendance | hr_attendance | yes | 2 | 0 |
| HrPayrollRun | hr_payroll_runs | yes | 1 | 0 |
| HrPayslip | hr_payslips | yes | 1 | 1 |
| HrSequence | hr_sequences | yes | 0 | 0 |
| DeskTicket | desk_tickets | yes | 4 | 0 |
| DeskMessage | desk_messages | yes | 1 | 0 |
| DeskSlaPolicy | desk_sla_policies | yes | 1 | 0 |
| DeskCanned | desk_canned | yes | 1 | 0 |
| DeskArticle | desk_articles | yes | 1 | 0 |
| DeskSequence | desk_sequences | yes | 0 | 0 |
| BooksNote | books_notes | yes | 4 | 0 |
| BooksNoteLine | books_note_lines | no | 1 | 1 |
| BooksSalaryPayment | books_salary_payments | yes | 2 | 0 |
| AnalyticsDashboard | analytics_dashboards | yes | 2 | 0 |
| CampaignCampaign | campaign_campaigns | yes | 2 | 2 |
| CampaignTemplate | campaign_templates | yes | 2 | 0 |
| CampaignSegment | campaign_segments | yes | 1 | 0 |
| CampaignSegmentMember | campaign_segment_members | yes | 3 | 2 |
| CampaignSend | campaign_sends | yes | 3 | 2 |
| CampaignEvent | campaign_events | yes | 2 | 3 |
| CampaignSequence | campaign_sequences | yes | 0 | 0 |
| WorkDriveFolder | wd_folders | yes | 2 | 0 |
| WorkDriveFile | wd_files | yes | 2 | 1 |
| WorkDriveFileVersion | wd_file_versions | yes | 2 | 1 |
| WorkDriveShare | wd_shares | yes | 3 | 2 |
| WorkDriveActivity | wd_activity | yes | 2 | 1 |
| WorkDriveSequence | wd_sequences | yes | 0 | 0 |
| SignDocument | sign_documents | yes | 2 | 1 |
| SignDocumentVersion | sign_document_versions | yes | 2 | 1 |
| SignTemplate | sign_templates | yes | 2 | 0 |
| SignSignatureRequest | sign_signature_requests | yes | 2 | 1 |
| SignSignature | sign_signatures | yes | 2 | 1 |
| SignSignatureEvent | sign_signature_events | yes | 2 | 2 |
| SignSequence | sign_sequences | yes | 0 | 0 |
| BooksBankLine | books_bank_lines | yes | 2 | 0 |
| BooksPeriodLock | books_period_locks | yes | 0 | 0 |
| CrmQuote | crm_quotes | yes | 3 | 1 |
| CrmQuoteLine | crm_quote_lines | no | 1 | 1 |
| CrmSequence | crm_sequences | yes | 0 | 0 |
| HrPayComponent | hr_pay_components | yes | 1 | 0 |
| ExpClaim | exp_claims | yes | 4 | 0 |
| ExpLine | exp_lines | yes | 1 | 1 |
| ModuleSequence | module_sequences | yes | 0 | 0 |
| RecJob | rec_jobs | yes | 1 | 0 |
| RecCandidate | rec_candidates | yes | 1 | 0 |
| RecApplication | rec_applications | yes | 2 | 2 |
| RecInterview | rec_interviews | yes | 1 | 1 |
| FormDef | form_definitions | yes | 1 | 0 |
| FormSubmission | form_submissions | yes | 1 | 1 |
| FlowDef | flow_definitions | yes | 1 | 0 |
| FlowRun | flow_runs | yes | 3 | 1 |
| BillPlan | bill_plans | yes | 1 | 0 |
| BillSubscription | bill_subscriptions | yes | 2 | 1 |
| BillCharge | bill_charges | yes | 2 | 1 |
| ComStore | com_stores | yes | 0 | 0 |
| ComListing | com_listings | yes | 1 | 1 |
| ComOrder | com_orders | yes | 3 | 1 |
| CreatorApp | creator_apps | yes | 1 | 0 |
| CreatorMember | creator_members | no | 0 | 1 |
| CreatorTable | creator_tables | yes | 1 | 1 |
| CreatorRecord | creator_records | yes | 1 | 1 |
| AiConversation | ai_conversations | yes | 1 | 0 |
| MailMessage | mail_messages | yes | 1 | 0 |
| MailEntry | mail_entries | yes | 2 | 1 |
| MailDelivery | mail_deliveries | yes | 1 | 1 |
