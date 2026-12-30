# API reference

Generated 2026-12-24 from the running API's OpenAPI description (682 operations). Request and response schemas: Swagger UI at `/docs` in development.

## Conventions
- Auth: `Authorization: Bearer <access token>` (15 minutes). Refresh: `POST /auth/refresh` with the httpOnly `gm_refresh` cookie (browsers) or `refreshToken` in the body (other clients).
- The organization always comes from the token.
- Unknown request fields are rejected. Money is integer paise.
- Errors: `{ statusCode, message, error }`.
- Not yet present: URL versioning, request ids.

## Health
| Method | Path |
|---|---|
| GET | `/health` |

## admin
| Method | Path |
|---|---|
| GET | `/admin/webhooks` |
| POST | `/admin/webhooks` |
| PATCH | `/admin/webhooks/{id}` |
| DELETE | `/admin/webhooks/{id}` |
| GET | `/admin/webhooks/{id}/deliveries` |
| POST | `/admin/webhooks/{id}/ping` |
| POST | `/admin/webhooks/deliveries/{id}/redeliver` |
| GET | `/admin/organization` |
| PATCH | `/admin/organization` |
| GET | `/admin/usage` |
| GET | `/admin/users` |
| POST | `/admin/invitations` |
| GET | `/admin/invitations` |
| PATCH | `/admin/users/{id}/status` |
| PUT | `/admin/users/{id}/roles` |
| PUT | `/admin/users/{id}/products` |
| GET | `/admin/roles` |
| POST | `/admin/roles` |
| DELETE | `/admin/roles/{id}` |
| GET | `/admin/products` |
| POST | `/admin/products/{key}/activate` |
| POST | `/admin/products/{key}/deactivate` |
| GET | `/admin/audit-logs` |
| GET | `/admin/mail-log` |
| POST | `/admin/mail-log/{id}/retry` |
| GET | `/admin/api-keys` |
| POST | `/admin/api-keys` |
| DELETE | `/admin/api-keys/{id}` |
| GET | `/admin/integration-events` |
| POST | `/admin/integration-events/{id}/retry` |

## ai
| Method | Path |
|---|---|
| POST | `/ai/receipt` |
| POST | `/ai/tickets/{id}/reply-draft` |
| GET | `/ai/status` |
| PUT | `/ai/settings` |
| GET | `/ai/usage` |
| GET | `/ai/conversations` |
| POST | `/ai/conversations` |
| GET | `/ai/conversations/{id}` |
| DELETE | `/ai/conversations/{id}` |
| POST | `/ai/conversations/{id}/messages` |
| POST | `/ai/conversations/{id}/confirm` |

## analytics
| Method | Path |
|---|---|
| GET | `/analytics/metrics` |
| POST | `/analytics/metrics` |
| GET | `/analytics/metrics/{id}/query` |
| DELETE | `/analytics/metrics/{id}` |
| GET | `/analytics/schedules` |
| POST | `/analytics/schedules` |
| DELETE | `/analytics/schedules/{id}` |
| GET | `/analytics/catalog` |
| GET | `/analytics/overview` |
| GET | `/analytics/query` |
| GET | `/analytics/export` |
| GET | `/analytics/dashboards` |
| POST | `/analytics/dashboards` |
| GET | `/analytics/dashboards/{id}` |
| PATCH | `/analytics/dashboards/{id}` |
| DELETE | `/analytics/dashboards/{id}` |

## auth
| Method | Path |
|---|---|
| GET | `/auth/sso/config` |
| PUT | `/auth/sso/config` |
| GET | `/auth/sso/start/{slug}` |
| GET | `/auth/sso/callback` |
| POST | `/auth/register` |
| POST | `/auth/login` |
| POST | `/auth/refresh` |
| POST | `/auth/logout` |
| POST | `/auth/verify-email` |
| POST | `/auth/forgot-password` |
| POST | `/auth/reset-password` |
| POST | `/auth/invitations/accept` |
| POST | `/auth/resend-verification` |
| GET | `/auth/me` |
| POST | `/auth/switch-org` |
| POST | `/auth/change-password` |
| GET | `/auth/activity` |
| POST | `/auth/mfa/setup` |
| POST | `/auth/mfa/enable` |
| POST | `/auth/mfa/disable` |
| GET | `/auth/sessions` |
| DELETE | `/auth/sessions/{id}` |

## automation
| Method | Path |
|---|---|
| GET | `/automation/meta` |
| GET | `/automation/approvals` |
| POST | `/automation/approvals/{id}/approve` |
| POST | `/automation/approvals/{id}/reject` |
| GET | `/automation/flows` |
| POST | `/automation/flows` |
| GET | `/automation/flows/{id}/runs` |
| PATCH | `/automation/flows/{id}` |
| DELETE | `/automation/flows/{id}` |
| PATCH | `/automation/flows/{id}/active` |

## billing
| Method | Path |
|---|---|
| GET | `/billing/report` |
| GET | `/billing/plans` |
| POST | `/billing/plans` |
| PATCH | `/billing/plans/{id}` |
| GET | `/billing/customers` |
| GET | `/billing/subscriptions` |
| POST | `/billing/subscriptions` |
| GET | `/billing/subscriptions/{id}` |
| PATCH | `/billing/subscriptions/{id}` |
| POST | `/billing/run` |
| GET | `/billing/coupons` |
| POST | `/billing/coupons` |
| GET | `/billing/subscriptions/{id}/usage` |
| POST | `/billing/subscriptions/{id}/usage` |
| POST | `/billing/subscriptions/{id}/portal-link` |

## books
| Method | Path |
|---|---|
| GET | `/books/recurring` |
| POST | `/books/recurring` |
| PATCH | `/books/recurring/{id}` |
| DELETE | `/books/recurring/{id}` |
| POST | `/books/recurring/run` |
| GET | `/books/assets` |
| POST | `/books/assets` |
| POST | `/books/assets/depreciate` |
| POST | `/books/assets/{id}/dispose` |
| GET | `/books/bank/accounts` |
| POST | `/books/bank/import` |
| POST | `/books/bank/import-file` |
| GET | `/books/bank/lines` |
| GET | `/books/bank/summary` |
| POST | `/books/bank/auto-match` |
| GET | `/books/bank/lines/{id}/candidates` |
| POST | `/books/bank/lines/{id}/match` |
| POST | `/books/bank/lines/{id}/unmatch` |
| POST | `/books/bank/lines/{id}/entry` |
| POST | `/books/year-close` |
| GET | `/books/period-lock` |
| PUT | `/books/period-lock` |
| GET | `/books/credit-notes` |
| POST | `/books/credit-notes` |
| GET | `/books/credit-notes/{id}` |
| POST | `/books/credit-notes/{id}/void` |
| GET | `/books/debit-notes` |
| POST | `/books/debit-notes` |
| GET | `/books/debit-notes/{id}` |
| POST | `/books/debit-notes/{id}/void` |
| GET | `/books/purchase-orders/unbilled` |
| POST | `/books/bills/from-po` |
| GET | `/books/salary-payments` |
| POST | `/books/salary-payments` |
| GET | `/books/reports/payables-aging` |
| GET | `/books/reports/grni` |
| GET | `/books/dashboard` |
| GET | `/books/accounts` |
| POST | `/books/accounts` |
| PATCH | `/books/accounts/{id}` |
| GET | `/books/parties` |
| POST | `/books/parties` |
| PATCH | `/books/parties/{id}` |
| DELETE | `/books/parties/{id}` |
| GET | `/books/invoices` |
| POST | `/books/invoices` |
| GET | `/books/invoices/{id}` |
| PATCH | `/books/invoices/{id}` |
| DELETE | `/books/invoices/{id}` |
| POST | `/books/invoices/{id}/send` |
| POST | `/books/invoices/{id}/void` |
| GET | `/books/bills` |
| POST | `/books/bills` |
| GET | `/books/bills/{id}` |
| PATCH | `/books/bills/{id}` |
| DELETE | `/books/bills/{id}` |
| POST | `/books/bills/{id}/approve` |
| POST | `/books/bills/{id}/void` |
| GET | `/books/payments` |
| POST | `/books/payments` |
| GET | `/books/expenses` |
| POST | `/books/expenses` |
| GET | `/books/journal` |
| POST | `/books/journal` |
| POST | `/books/journal/opening-balances` |
| POST | `/books/journal/{id}/reverse` |
| GET | `/books/reports/trial-balance` |
| GET | `/books/reports/profit-loss` |
| GET | `/books/reports/balance-sheet` |
| GET | `/books/reports/general-ledger` |
| GET | `/books/reports/receivables-aging` |
| GET | `/books/reports/gst-summary` |
| GET | `/books/reports/gstr1.csv` |
| GET | `/books/reports/cash-movements` |
| GET | `/books/reports/cash-flow` |
| GET | `/books/reports/budget` |
| PUT | `/books/budgets` |

## campaigns
| Method | Path |
|---|---|
| GET | `/campaigns` |
| POST | `/campaigns` |
| GET | `/campaigns/analytics` |
| GET | `/campaigns/templates` |
| POST | `/campaigns/templates` |
| GET | `/campaigns/segments` |
| POST | `/campaigns/segments` |
| GET | `/campaigns/{id}` |
| PATCH | `/campaigns/{id}` |
| DELETE | `/campaigns/{id}` |
| POST | `/campaigns/{id}/send` |
| PATCH | `/campaigns/templates/{id}` |
| DELETE | `/campaigns/templates/{id}` |
| PATCH | `/campaigns/segments/{id}` |
| DELETE | `/campaigns/segments/{id}` |
| POST | `/campaigns/segments/{id}/refresh` |
| POST | `/campaigns/events/track` |
| POST | `/campaigns/bounces` |

## commerce
| Method | Path |
|---|---|
| GET | `/commerce/settings` |
| PUT | `/commerce/store` |
| GET | `/commerce/listings` |
| POST | `/commerce/listings` |
| PATCH | `/commerce/listings/{id}` |
| DELETE | `/commerce/listings/{id}` |
| POST | `/commerce/listings/{id}/image` |
| GET | `/commerce/coupons` |
| POST | `/commerce/coupons` |
| DELETE | `/commerce/coupons/{id}` |
| POST | `/commerce/orders/{id}/return` |
| GET | `/commerce/reviews` |
| POST | `/commerce/reviews/{id}/decision` |
| GET | `/commerce/orders` |
| POST | `/commerce/orders/{id}/decision` |

## compliance
| Method | Path |
|---|---|
| GET | `/compliance/dashboard` |
| GET | `/compliance/policies` |
| POST | `/compliance/policies` |
| PATCH | `/compliance/policies/{id}` |
| DELETE | `/compliance/policies/{id}` |
| POST | `/compliance/policies/{id}/publish` |
| POST | `/compliance/policies/{id}/acknowledge` |
| GET | `/compliance/policies/{id}/history` |
| GET | `/compliance/risks` |
| POST | `/compliance/risks` |
| GET | `/compliance/risks.csv` |
| PATCH | `/compliance/risks/{id}` |
| GET | `/compliance/incidents` |
| POST | `/compliance/incidents` |
| PATCH | `/compliance/incidents/{id}` |
| GET | `/compliance/privacy-requests` |
| POST | `/compliance/privacy-requests` |
| PATCH | `/compliance/privacy-requests/{id}` |

## creator
| Method | Path |
|---|---|
| GET | `/creator/apps` |
| POST | `/creator/apps` |
| GET | `/creator/apps/{id}` |
| DELETE | `/creator/apps/{id}` |
| PUT | `/creator/apps/{id}/sharing` |
| POST | `/creator/apps/{id}/tables` |
| PATCH | `/creator/tables/{id}` |
| DELETE | `/creator/tables/{id}` |
| GET | `/creator/tables/{id}/records` |
| POST | `/creator/tables/{id}/records` |
| GET | `/creator/tables/{id}/export` |
| GET | `/creator/tables/{id}/report` |
| POST | `/creator/tables/{id}/import` |
| PATCH | `/creator/records/{id}` |
| DELETE | `/creator/records/{id}` |

## crm
| Method | Path |
|---|---|
| GET | `/crm/price-books` |
| GET | `/crm/order-options` |
| POST | `/crm/quotes/{id}/sales-order` |
| GET | `/crm/settings` |
| PUT | `/crm/settings` |
| POST | `/crm/territories` |
| DELETE | `/crm/territories/{id}` |
| POST | `/crm/quotes/{id}/share` |
| GET | `/crm/quotes` |
| POST | `/crm/quotes` |
| GET | `/crm/quotes/{id}` |
| PATCH | `/crm/quotes/{id}` |
| DELETE | `/crm/quotes/{id}` |
| POST | `/crm/quotes/{id}/duplicate` |
| POST | `/crm/quotes/{id}/revise` |
| POST | `/crm/quotes/{id}/send` |
| POST | `/crm/quotes/{id}/accept` |
| POST | `/crm/quotes/{id}/reject` |
| GET | `/crm/dashboard` |
| GET | `/crm/pipeline` |
| GET | `/crm/pipelines` |
| POST | `/crm/pipelines` |
| PATCH | `/crm/pipelines/{id}` |
| DELETE | `/crm/pipelines/{id}` |
| GET | `/crm/forecast` |
| GET | `/crm/leads` |
| POST | `/crm/leads` |
| GET | `/crm/leads/export` |
| POST | `/crm/leads/import` |
| POST | `/crm/leads/assign` |
| POST | `/crm/leads/merge` |
| POST | `/crm/contacts/merge` |
| GET | `/crm/leads/duplicates` |
| GET | `/crm/leads/{id}` |
| PATCH | `/crm/leads/{id}` |
| DELETE | `/crm/leads/{id}` |
| POST | `/crm/leads/{id}/convert` |
| GET | `/crm/contacts` |
| POST | `/crm/contacts` |
| GET | `/crm/contacts/export` |
| POST | `/crm/contacts/import` |
| GET | `/crm/contacts/duplicates` |
| GET | `/crm/contacts/{id}` |
| PATCH | `/crm/contacts/{id}` |
| DELETE | `/crm/contacts/{id}` |
| GET | `/crm/accounts` |
| POST | `/crm/accounts` |
| GET | `/crm/accounts/{id}` |
| PATCH | `/crm/accounts/{id}` |
| DELETE | `/crm/accounts/{id}` |
| GET | `/crm/deals` |
| POST | `/crm/deals` |
| GET | `/crm/deals/{id}` |
| PATCH | `/crm/deals/{id}` |
| DELETE | `/crm/deals/{id}` |
| POST | `/crm/deals/{id}/stage` |
| GET | `/crm/activities` |
| POST | `/crm/activities` |
| POST | `/crm/activities/{id}/complete` |
| DELETE | `/crm/activities/{id}` |
| GET | `/crm/custom-fields` |
| POST | `/crm/custom-fields` |
| DELETE | `/crm/custom-fields/{id}` |

## cron
| Method | Path |
|---|---|
| GET | `/cron/tick` |

## desk
| Method | Path |
|---|---|
| GET | `/desk/channels` |
| POST | `/desk/channels/inbound-key` |
| PUT | `/desk/channels/widget` |
| GET | `/desk/settings` |
| PUT | `/desk/settings` |
| GET | `/desk/reports/csat` |
| POST | `/desk/tickets/{id}/attachments` |
| GET | `/desk/tickets/{id}/attachments` |
| GET | `/desk/attachments/{id}` |
| POST | `/desk/tickets/{id}/merge` |
| GET | `/desk/customer-history` |
| GET | `/desk/dashboard` |
| GET | `/desk/reports/summary` |
| GET | `/desk/agents` |
| GET | `/desk/tickets` |
| POST | `/desk/tickets` |
| GET | `/desk/tickets/{id}` |
| PATCH | `/desk/tickets/{id}` |
| POST | `/desk/tickets/{id}/assign` |
| POST | `/desk/tickets/{id}/status` |
| POST | `/desk/tickets/{id}/split` |
| POST | `/desk/tickets/{id}/messages` |
| GET | `/desk/sla` |
| PUT | `/desk/sla` |
| GET | `/desk/canned` |
| POST | `/desk/canned` |
| DELETE | `/desk/canned/{id}` |
| GET | `/desk/articles` |
| POST | `/desk/articles` |
| GET | `/desk/articles/{id}` |
| PATCH | `/desk/articles/{id}` |
| DELETE | `/desk/articles/{id}` |

## executive
| Method | Path |
|---|---|
| GET | `/executive/summary` |

## expense
| Method | Path |
|---|---|
| GET | `/expense/policies` |
| PUT | `/expense/policies` |
| GET | `/expense/advance-people` |
| GET | `/expense/advances` |
| POST | `/expense/advances` |
| GET | `/expense/projects` |
| GET | `/expense/report` |
| GET | `/expense/claims` |
| POST | `/expense/claims` |
| GET | `/expense/claims/{id}` |
| PATCH | `/expense/claims/{id}` |
| DELETE | `/expense/claims/{id}` |
| POST | `/expense/claims/{id}/lines` |
| DELETE | `/expense/claims/{id}/lines/{lineId}` |
| POST | `/expense/claims/{id}/lines/{lineId}/receipt` |
| GET | `/expense/claims/{id}/lines/{lineId}/receipt` |
| POST | `/expense/claims/{id}/submit` |
| POST | `/expense/claims/{id}/decision` |
| POST | `/expense/claims/{id}/reimburse` |

## forms
| Method | Path |
|---|---|
| GET | `/forms` |
| POST | `/forms` |
| GET | `/forms/{id}` |
| PATCH | `/forms/{id}` |
| DELETE | `/forms/{id}` |
| GET | `/forms/{id}/submissions/{submissionId}/files/{key}` |
| PATCH | `/forms/{id}/status` |

## insights
| Method | Path |
|---|---|
| GET | `/insights/cash-flow` |
| GET | `/insights/late-payments` |
| GET | `/insights/restock` |
| GET | `/insights/deals` |
| GET | `/insights/churn` |
| GET | `/insights/anomalies` |

## inventory
| Method | Path |
|---|---|
| GET | `/inventory/purchase-requests` |
| POST | `/inventory/purchase-requests` |
| POST | `/inventory/purchase-requests/from-low-stock` |
| POST | `/inventory/purchase-requests/{id}/approve` |
| POST | `/inventory/purchase-requests/{id}/reject` |
| POST | `/inventory/purchase-requests/{id}/cancel` |
| POST | `/inventory/purchase-requests/{id}/order` |
| GET | `/inventory/lookup` |
| GET | `/inventory/availability` |
| GET | `/inventory/bins` |
| POST | `/inventory/bins` |
| GET | `/inventory/price-lists` |
| PUT | `/inventory/price-lists` |
| PUT | `/inventory/partners/{id}/price-list` |
| GET | `/inventory/products/{id}/details` |
| PUT | `/inventory/products/{id}/costing` |
| POST | `/inventory/products/{id}/variants` |
| PUT | `/inventory/products/{id}/kit` |
| POST | `/inventory/products/{id}/assemble` |
| POST | `/inventory/products/{id}/units` |
| PUT | `/inventory/products/{id}/bin` |
| POST | `/inventory/products/{id}/image` |
| GET | `/inventory/products/{id}/image` |
| GET | `/inventory/stock-takes` |
| POST | `/inventory/stock-takes` |
| GET | `/inventory/stock-takes/{id}` |
| PUT | `/inventory/stock-takes/{id}/counts` |
| POST | `/inventory/stock-takes/{id}/post` |
| POST | `/inventory/stock-takes/{id}/cancel` |
| GET | `/inventory/products/export` |
| POST | `/inventory/products/import` |
| GET | `/inventory/dashboard` |
| GET | `/inventory/categories` |
| POST | `/inventory/categories` |
| DELETE | `/inventory/categories/{id}` |
| GET | `/inventory/products` |
| POST | `/inventory/products` |
| GET | `/inventory/products/lookup` |
| GET | `/inventory/products/{id}` |
| PATCH | `/inventory/products/{id}` |
| DELETE | `/inventory/products/{id}` |
| GET | `/inventory/warehouses` |
| POST | `/inventory/warehouses` |
| PATCH | `/inventory/warehouses/{id}` |
| GET | `/inventory/partners` |
| POST | `/inventory/partners` |
| POST | `/inventory/receipts` |
| POST | `/inventory/issues` |
| POST | `/inventory/transfers` |
| POST | `/inventory/adjustments` |
| GET | `/inventory/movements` |
| GET | `/inventory/purchase-orders` |
| POST | `/inventory/purchase-orders` |
| GET | `/inventory/purchase-orders/{id}` |
| PATCH | `/inventory/purchase-orders/{id}` |
| POST | `/inventory/purchase-orders/{id}/place` |
| POST | `/inventory/purchase-orders/{id}/receive` |
| POST | `/inventory/purchase-orders/{id}/return` |
| POST | `/inventory/purchase-orders/{id}/cancel` |
| GET | `/inventory/sales-orders` |
| POST | `/inventory/sales-orders` |
| GET | `/inventory/sales-orders/{id}` |
| PATCH | `/inventory/sales-orders/{id}` |
| POST | `/inventory/sales-orders/{id}/confirm` |
| POST | `/inventory/sales-orders/{id}/fulfil` |
| POST | `/inventory/sales-orders/{id}/return` |
| POST | `/inventory/sales-orders/{id}/cancel` |
| GET | `/inventory/reports/valuation` |
| GET | `/inventory/reports/stock` |
| GET | `/inventory/reports/reorder` |
| POST | `/inventory/reorder/purchase-order` |
| GET | `/inventory/reports/expiring` |

## mail
| Method | Path |
|---|---|
| GET | `/mail/status` |
| GET | `/mail/messages` |
| GET | `/mail/messages/{id}` |
| PATCH | `/mail/messages/{id}` |
| DELETE | `/mail/messages/{id}` |
| POST | `/mail/messages/{id}/retry` |
| PUT | `/mail/signature` |
| PUT | `/mail/messages/{id}/labels` |
| GET | `/mail/messages/{id}/attachments/{attachmentId}` |
| POST | `/mail/drafts/{id}/attachments` |
| DELETE | `/mail/drafts/{id}/attachments/{attachmentId}` |
| POST | `/mail/send` |
| POST | `/mail/drafts` |
| PUT | `/mail/drafts/{id}` |
| POST | `/mail/drafts/{id}/send` |

## notifications
| Method | Path |
|---|---|
| GET | `/notifications/stream` |
| GET | `/notifications/preferences` |
| PUT | `/notifications/preferences` |
| GET | `/notifications` |
| POST | `/notifications/read-all` |
| POST | `/notifications/{id}/read` |

## people
| Method | Path |
|---|---|
| GET | `/people/shifts` |
| POST | `/people/shifts` |
| GET | `/people/late-arrivals` |
| GET | `/people/employees/{id}/pay-details` |
| PATCH | `/people/employees/{id}/pay-details` |
| GET | `/people/payslips/{id}` |
| GET | `/people/payroll-payout/{id}` |
| POST | `/people/payroll-template/india` |
| GET | `/people/reviews` |
| POST | `/people/reviews` |
| POST | `/people/reviews/{id}/self` |
| POST | `/people/reviews/{id}/assess` |
| GET | `/people/employees/{id}/checklist` |
| POST | `/people/checklist` |
| POST | `/people/checklist/{id}/toggle` |
| GET | `/people/employees/{id}/documents` |
| POST | `/people/employees/{id}/documents` |
| GET | `/people/documents/{id}/download` |
| DELETE | `/people/documents/{id}` |
| GET | `/people/dashboard` |
| GET | `/people/me` |
| PATCH | `/people/me` |
| GET | `/people/directory` |
| GET | `/people/users` |
| GET | `/people/departments` |
| POST | `/people/departments` |
| DELETE | `/people/departments/{id}` |
| GET | `/people/employees` |
| POST | `/people/employees` |
| GET | `/people/employees/{id}` |
| PATCH | `/people/employees/{id}` |
| POST | `/people/employees/{id}/exit` |
| GET | `/people/leave/types` |
| POST | `/people/leave/types` |
| PATCH | `/people/leave/types/{id}` |
| POST | `/people/leave/allocate` |
| POST | `/people/leave/adjust` |
| GET | `/people/leave/balances` |
| GET | `/people/leave/requests` |
| POST | `/people/leave/requests` |
| POST | `/people/leave/requests/{id}/cancel` |
| POST | `/people/leave/requests/{id}/decision` |
| GET | `/people/holidays` |
| POST | `/people/holidays` |
| DELETE | `/people/holidays/{id}` |
| POST | `/people/attendance/check-in` |
| POST | `/people/attendance/check-out` |
| GET | `/people/attendance` |
| GET | `/people/attendance/summary` |
| POST | `/people/attendance/regularize` |
| GET | `/people/payroll/mine` |
| GET | `/people/payroll/components` |
| POST | `/people/payroll/components` |
| PATCH | `/people/payroll/components/{id}` |
| GET | `/people/payroll` |
| POST | `/people/payroll` |
| GET | `/people/payroll/{id}` |
| POST | `/people/payroll/{id}/finalize` |

## projects
| Method | Path |
|---|---|
| PUT | `/projects/milestones/{id}/price` |
| POST | `/projects/milestones/{id}/invoice` |
| POST | `/projects/{id}/portal-link` |
| GET | `/projects/timer` |
| DELETE | `/projects/timer` |
| POST | `/projects/timer/start` |
| POST | `/projects/timer/stop` |
| POST | `/projects/tasks/{taskId}/dependencies` |
| DELETE | `/projects/tasks/{taskId}/dependencies/{dependsOnId}` |
| PATCH | `/projects/milestones/{id}` |
| DELETE | `/projects/milestones/{id}` |
| GET | `/projects/{id}/milestones` |
| POST | `/projects/{id}/milestones` |
| GET | `/projects/dashboard` |
| GET | `/projects/people` |
| GET | `/projects/reports/utilization` |
| GET | `/projects/tasks/mine` |
| GET | `/projects/tasks/{taskId}` |
| PATCH | `/projects/tasks/{taskId}` |
| DELETE | `/projects/tasks/{taskId}` |
| POST | `/projects/tasks/{taskId}/comments` |
| GET | `/projects/time` |
| POST | `/projects/time` |
| POST | `/projects/time/submit` |
| POST | `/projects/time/review` |
| PATCH | `/projects/time/{id}` |
| DELETE | `/projects/time/{id}` |
| GET | `/projects` |
| POST | `/projects` |
| GET | `/projects/{id}` |
| PATCH | `/projects/{id}` |
| GET | `/projects/{id}/summary` |
| POST | `/projects/{id}/members` |
| PATCH | `/projects/{id}/members/{userId}` |
| DELETE | `/projects/{id}/members/{userId}` |
| GET | `/projects/{id}/tasks` |
| POST | `/projects/{id}/tasks` |
| GET | `/projects/{id}/billing` |
| POST | `/projects/{id}/bill` |

## public
| Method | Path |
|---|---|
| GET | `/public/t/o/{token}` |
| GET | `/public/t/c/{token}` |
| POST | `/public/desk/inbound/{key}` |
| GET | `/public/desk/widget/{key}` |
| POST | `/public/desk/widget/{key}` |
| GET | `/public/desk/chat/{token}` |
| POST | `/public/desk/chat/{token}` |
| GET | `/public/offers/{token}` |
| POST | `/public/offers/{token}` |
| GET | `/public/projects/{token}` |
| GET | `/public/quotes/{token}` |
| POST | `/public/quotes/{token}/accept` |
| POST | `/public/quotes/{token}/decline` |
| GET | `/public/files/{token}` |
| GET | `/public/files/{token}/download` |
| GET | `/public/csat/{token}` |
| POST | `/public/csat/{token}` |
| GET | `/public/unsubscribe/{token}` |
| POST | `/public/unsubscribe/{token}` |
| GET | `/public/help/{slug}` |
| GET | `/public/careers/{slug}` |
| POST | `/public/careers/{slug}/apply` |
| POST | `/public/shop/{slug}/register` |
| POST | `/public/shop/{slug}/login` |
| POST | `/public/shop/{slug}/delete-account` |
| POST | `/public/shop/{slug}/forgot` |
| POST | `/public/shop/{slug}/reset` |
| GET | `/public/shop/{slug}/my-orders` |
| GET | `/public/shop/{slug}` |
| POST | `/public/shop/{slug}/orders` |
| POST | `/public/orders/{token}/reviews` |
| GET | `/public/orders/{token}` |
| POST | `/public/orders/{token}/return` |
| GET | `/public/shop/{slug}/images/{id}` |
| GET | `/public/subscriptions/{token}` |
| POST | `/public/subscriptions/{token}/cancel-request` |
| GET | `/public/forms/{token}` |
| POST | `/public/forms/{token}` |
| POST | `/public/forms/{token}/files` |

## recruit
| Method | Path |
|---|---|
| POST | `/recruit/candidates/{id}/email` |
| GET | `/recruit/applications/{id}/offer` |
| POST | `/recruit/applications/{id}/offer` |
| GET | `/recruit/interviewers` |
| GET | `/recruit/departments` |
| GET | `/recruit/report` |
| GET | `/recruit/jobs` |
| POST | `/recruit/jobs` |
| PATCH | `/recruit/jobs/{id}` |
| GET | `/recruit/candidates` |
| POST | `/recruit/candidates` |
| PATCH | `/recruit/candidates/{id}` |
| POST | `/recruit/candidates/{id}/resume` |
| GET | `/recruit/candidates/{id}/resume` |
| GET | `/recruit/applications` |
| POST | `/recruit/applications` |
| GET | `/recruit/applications/{id}` |
| POST | `/recruit/applications/{id}/stage` |
| POST | `/recruit/applications/{id}/interviews` |
| POST | `/recruit/applications/{id}/hire` |
| POST | `/recruit/interviews/{id}/feedback` |

## search
| Method | Path |
|---|---|
| GET | `/search` |

## sign
| Method | Path |
|---|---|
| GET | `/sign/documents` |
| POST | `/sign/documents` |
| GET | `/sign/documents/{id}` |
| DELETE | `/sign/documents/{id}` |
| GET | `/sign/documents/{id}/file` |
| POST | `/sign/documents/{id}/version` |
| POST | `/sign/documents/{id}/verify` |
| GET | `/sign/templates` |
| POST | `/sign/templates` |
| POST | `/sign/templates/{id}/bulk-send` |
| DELETE | `/sign/templates/{id}` |
| GET | `/sign/requests` |
| POST | `/sign/requests` |
| GET | `/sign/awaiting-me` |
| POST | `/sign/awaiting-me/{id}/open` |
| GET | `/sign/requests/{id}` |
| POST | `/sign/requests/{id}/cancel` |
| POST | `/sign/requests/{id}/remind` |
| GET | `/sign/summary` |
| GET | `/sign/public/{token}` |
| GET | `/sign/public/{token}/file` |
| POST | `/sign/public/{token}/sign` |
| POST | `/sign/public/{token}/decline` |

## workdrive
| Method | Path |
|---|---|
| POST | `/workdrive/files/{id}/links` |
| GET | `/workdrive/files/{id}/links` |
| DELETE | `/workdrive/links/{id}` |
| GET | `/workdrive/folders` |
| POST | `/workdrive/folders` |
| GET | `/workdrive/folders/{id}` |
| PATCH | `/workdrive/folders/{id}` |
| DELETE | `/workdrive/folders/{id}` |
| GET | `/workdrive/files` |
| GET | `/workdrive/files/{id}` |
| PATCH | `/workdrive/files/{id}` |
| DELETE | `/workdrive/files/{id}` |
| POST | `/workdrive/files/upload` |
| GET | `/workdrive/files/{id}/download` |
| GET | `/workdrive/people` |
| GET | `/workdrive/groups` |
| GET | `/workdrive/shared-with-me` |
| GET | `/workdrive/shares` |
| POST | `/workdrive/shares` |
| PATCH | `/workdrive/shares/{id}` |
| DELETE | `/workdrive/shares/{id}` |
| GET | `/workdrive/activity` |
| GET | `/workdrive/search` |

## workspace
| Method | Path |
|---|---|
| GET | `/workspace/branding` |
| PUT | `/workspace/branding` |
| GET | `/workspace/branches` |
| POST | `/workspace/branches` |
| GET | `/workspace/branches/{id}` |
| DELETE | `/workspace/branches/{id}` |
| PUT | `/workspace/branches/{id}/{kind}/{targetId}` |
| GET | `/workspace/export` |

## Time zones

- `GET /auth/me` adds `user.timeZone`, `organizations[].timeZone` (both may be null) and `businessTimeZone` (the zone business dates are cut in).
- `PUT /auth/me/preferences` `{ "timeZone": "Europe/London" | null }`: your own zone.
- `PUT /workspace/time-zone` `{ "timeZone": string | null }`: needs `admin.organization.manage`; audited.
- `PUT /analytics/settings` writes the same organization zone (needs `analytics.admin`). Reports stay in UTC until a zone is chosen.
- Booking services take `timeZone` (IANA name; defaults to the organization's). `utcOffsetMinutes` is still accepted and used only when a service has no zone. `GET /public/bookings/:token` adds `timeZone` and `today`.

## Customers (one customer across products)

Needs product access and read permission for at least one of crm, books, inventory, desk, commerce. API keys are refused. Records the caller may not see are left out; a customer with none visible is 404. Money is a string of paise.

| Method and path | Purpose |
|---|---|
| `GET /customers?q&sort=name\|createdAt&dir&page&pageSize` | List |
| `GET /customers/export?q&sort&dir` | CSV, up to 10,000 rows |
| `GET /customers/:id` | Sections per product (20 latest items each, with totals) and merge history. An id that was merged answers with the surviving customer |
| `GET /customers/by-record?type&id` | Customer of a record. Types: CRM_ACCOUNT, CRM_CONTACT, CRM_LEAD, BOOKS_PARTY, INV_PARTNER, COM_SHOPPER, EMAIL, DESK_TICKET, COM_ORDER |
| `GET /customers/suggestions?page&pageSize` | Pairs sharing GSTIN, email, phone or name |
| `POST /customers/suggestions/dismiss` `{survivorId, mergedId}` | Hide a pair |
| `POST /customers/merge` `{survivorId, mergedId}` | Merge |
| `POST /customers/merges/:id/undo` | Undo, newest first |
| `POST /customers/:id/links` `{type, key}` | Move a record to this customer |
| `POST /customers/:id/unlink` `{type, key}` | Make a record its own customer |

Changes need `<product>.write` for every product holding a record of the customers involved, and sight of all those records. Each is audited.

## Company, tax codes and exchange rates

All under `/books`, Books product required. Reads need `books.read`, changes need `books.admin`. Needs accountant review.

| Method and path | Purpose |
| --- | --- |
| `GET /entity`, `PUT /entity` | The company: name, country, taxRegime (`IN_GST`, `VAT`, `SALES_TAX`), baseCurrency, taxNumber, regionCode. 409 when the tax system or base currency would change after documents exist |
| `GET /tax-codes`, `POST /tax-codes`, `PATCH /tax-codes/:id` | VAT and sales tax codes: code, name, rateBps, components, effectiveFrom; name and isActive can be edited |
| `GET /exchange-rates`, `POST /exchange-rates`, `DELETE /exchange-rates/:id` | One rate per currency per day; posting again replaces it |
| `GET /reports/tax-summary?from&to` | Output, input and net tax of a VAT or sales tax company |

Document lines take `gstRate` (GST companies) or `taxCode` (VAT and sales tax companies), never both. Documents return `taxRegime`, `otherTaxPaise` (non-GST tax) and per line `taxCode`, `taxRateBps`, `taxBreakdown`. `fxRate` may be omitted on invoices, bills, quotes and payments when a stored rate exists. `POST /books/bills/from-po` needs `taxCode` for non-GST companies. Amount fields named `...Paise` are minor units of the base currency.
