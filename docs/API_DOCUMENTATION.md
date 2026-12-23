# API reference

Generated 2026-12-23 from the running API's OpenAPI description (436 operations). Request and response schemas: Swagger UI at `/docs` in development.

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
| GET | `/admin/api-keys` |
| POST | `/admin/api-keys` |
| DELETE | `/admin/api-keys/{id}` |

## ai
| Method | Path |
|---|---|
| GET | `/ai/status` |
| GET | `/ai/conversations` |
| POST | `/ai/conversations` |
| GET | `/ai/conversations/{id}` |
| DELETE | `/ai/conversations/{id}` |
| POST | `/ai/conversations/{id}/messages` |
| POST | `/ai/conversations/{id}/confirm` |

## analytics
| Method | Path |
|---|---|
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
| POST | `/auth/mfa/setup` |
| POST | `/auth/mfa/enable` |
| POST | `/auth/mfa/disable` |
| GET | `/auth/sessions` |
| DELETE | `/auth/sessions/{id}` |

## automation
| Method | Path |
|---|---|
| GET | `/automation/meta` |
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

## books
| Method | Path |
|---|---|
| GET | `/books/bank/accounts` |
| POST | `/books/bank/import` |
| GET | `/books/bank/lines` |
| GET | `/books/bank/summary` |
| POST | `/books/bank/auto-match` |
| GET | `/books/bank/lines/{id}/candidates` |
| POST | `/books/bank/lines/{id}/match` |
| POST | `/books/bank/lines/{id}/unmatch` |
| POST | `/books/bank/lines/{id}/entry` |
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
| POST | `/books/journal/{id}/reverse` |
| GET | `/books/reports/trial-balance` |
| GET | `/books/reports/profit-loss` |
| GET | `/books/reports/balance-sheet` |
| GET | `/books/reports/general-ledger` |
| GET | `/books/reports/receivables-aging` |
| GET | `/books/reports/gst-summary` |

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

## commerce
| Method | Path |
|---|---|
| GET | `/commerce/settings` |
| PUT | `/commerce/store` |
| GET | `/commerce/listings` |
| POST | `/commerce/listings` |
| PATCH | `/commerce/listings/{id}` |
| DELETE | `/commerce/listings/{id}` |
| GET | `/commerce/orders` |
| POST | `/commerce/orders/{id}/decision` |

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
| PATCH | `/creator/records/{id}` |
| DELETE | `/creator/records/{id}` |

## crm
| Method | Path |
|---|---|
| GET | `/crm/quotes` |
| POST | `/crm/quotes` |
| GET | `/crm/quotes/{id}` |
| PATCH | `/crm/quotes/{id}` |
| DELETE | `/crm/quotes/{id}` |
| POST | `/crm/quotes/{id}/duplicate` |
| POST | `/crm/quotes/{id}/send` |
| POST | `/crm/quotes/{id}/accept` |
| POST | `/crm/quotes/{id}/reject` |
| GET | `/crm/dashboard` |
| GET | `/crm/pipeline` |
| GET | `/crm/forecast` |
| GET | `/crm/leads` |
| POST | `/crm/leads` |
| GET | `/crm/leads/export` |
| POST | `/crm/leads/import` |
| POST | `/crm/leads/assign` |
| GET | `/crm/leads/{id}` |
| PATCH | `/crm/leads/{id}` |
| DELETE | `/crm/leads/{id}` |
| POST | `/crm/leads/{id}/convert` |
| GET | `/crm/contacts` |
| POST | `/crm/contacts` |
| GET | `/crm/contacts/export` |
| POST | `/crm/contacts/import` |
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

## desk
| Method | Path |
|---|---|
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

## expense
| Method | Path |
|---|---|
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
| DELETE | `/forms/{id}` |
| PATCH | `/forms/{id}/status` |

## forms (public)
| Method | Path |
|---|---|
| GET | `/public/forms/{token}` |
| POST | `/public/forms/{token}` |

## integration
| Method | Path |
|---|---|
| GET | `/admin/integration-events` |
| POST | `/admin/integration-events/{id}/retry` |

## inventory
| Method | Path |
|---|---|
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
| POST | `/mail/send` |
| POST | `/mail/drafts` |
| PUT | `/mail/drafts/{id}` |
| POST | `/mail/drafts/{id}/send` |

## notifications
| Method | Path |
|---|---|
| GET | `/notifications` |
| POST | `/notifications/read-all` |
| POST | `/notifications/{id}/read` |

## people
| Method | Path |
|---|---|
| GET | `/people/dashboard` |
| GET | `/people/me` |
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

## recruit
| Method | Path |
|---|---|
| GET | `/recruit/interviewers` |
| GET | `/recruit/report` |
| GET | `/recruit/jobs` |
| POST | `/recruit/jobs` |
| PATCH | `/recruit/jobs/{id}` |
| GET | `/recruit/candidates` |
| POST | `/recruit/candidates` |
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

## shop (public)
| Method | Path |
|---|---|
| GET | `/public/shop/{slug}` |
| POST | `/public/shop/{slug}/orders` |
| GET | `/public/orders/{token}` |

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
| DELETE | `/sign/templates/{id}` |
| GET | `/sign/requests` |
| POST | `/sign/requests` |
| GET | `/sign/requests/{id}` |
| POST | `/sign/requests/{id}/cancel` |
| POST | `/sign/requests/{id}/remind` |
| GET | `/sign/summary` |

## sign (public)
| Method | Path |
|---|---|
| GET | `/sign/public/{token}` |
| GET | `/sign/public/{token}/file` |
| POST | `/sign/public/{token}/sign` |
| POST | `/sign/public/{token}/decline` |

## unsubscribe (public)
| Method | Path |
|---|---|
| GET | `/public/unsubscribe/{token}` |
| POST | `/public/unsubscribe/{token}` |

## workdrive
| Method | Path |
|---|---|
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
| GET | `/workdrive/shared-with-me` |
| GET | `/workdrive/shares` |
| POST | `/workdrive/shares` |
| PATCH | `/workdrive/shares/{id}` |
| DELETE | `/workdrive/shares/{id}` |
| GET | `/workdrive/activity` |
| GET | `/workdrive/search` |
