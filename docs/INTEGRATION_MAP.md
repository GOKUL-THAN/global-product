# Integration map — 2026-12-23
## Working (tested)
| From | Event / call | Effect |
|---|---|---|
| CRM | crm.deal.won | Books customer + draft invoice (from quote lines) |
| Inventory | inventory.value, inventory.so.shipped | Books journals, COGS, draft invoice |
| Projects | projects.time.billed | Books draft invoice |
| People | people.payroll.finalized | Books journal |
| Expense | expense.claim.approved | Books entry |
| Sign | sign.request.completed | file in WorkDrive |
| Forms | forms.submitted | CRM lead |
| Recruit | hire | People employee |
| Commerce | order accepted | Inventory sales order |
| Billing | run | Books invoices |
| Flow | lead created (incl. CSV import), ticket created, and others | tasks, tickets, notifications |

## The eight requested workflows
| Workflow | Gap |
|---|---|
| Lead → revenue | public quote acceptance; automatic sales order and reservation |
| E-commerce | payment gateway, reservation, customer record in CRM, customer email |
| Employee lifecycle | offer letter through Sign; onboarding |
| Support | CSAT |
| Marketing | engagement does not change lead score |
| Project billing | project expenses on invoices |
| Document approval | Forms → WorkDrive → Sign chain is not automated |
| AI assistant | works with a fake model in tests; never run live |

## External services (awaiting credentials unless stated)
SMTP (adapter built), Anthropic (adapter built). Not built: Razorpay/Stripe, WhatsApp, telephony, calendar, IMAP, S3/MinIO, e-invoice/e-way, Aadhaar/DSC signing, OIDC/SAML.
