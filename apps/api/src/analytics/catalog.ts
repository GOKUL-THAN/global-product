import type { AuthUser } from '../common/auth.types';

export type Unit = 'count' | 'paise' | 'minutes' | 'hours';
export interface Metric {
  key: string; product: string; label: string; unit: Unit;
  /** series: has a date and supports trends; snapshot: current state only (breakdowns, no trend). */
  kind: 'series' | 'snapshot'; agg: 'sum' | 'avg';
  perm: string; // permission needed in addition to analytics.read
  from: string; // table (alias t) with optional joins — fixed text, never user input
  date?: string; // timestamp expression of the event date (series)
  value: string; // SQL aggregate argument (for count use '1')
  where?: string; // extra fixed filter
  /** Rows the viewer may see: org-wide for people holding `unless`, otherwise only their own. */
  own?: { column: string; unless: string };
  groups: Record<string, string>; // groupBy name -> SQL label expression
  /** Headline card on the overview. */
  card?: boolean;
}

const OPEN_DEAL = `t."deletedAt" IS NULL AND t.stage NOT IN ('WON','LOST')`;
const WARE = 'inv_stock_levels t JOIN inv_warehouses w ON w.id = t."warehouseId" JOIN inv_products pr ON pr.id = t."productId"';
const DEPT = 'hr_employees t LEFT JOIN hr_departments d ON d.id = t."departmentId"';
const NODEPT = `COALESCE(d.name, 'No department')`;
export const METRICS: Metric[] = [
  // CRM
  { key: 'crm.leads_created', product: 'crm', label: 'Leads created', unit: 'count', kind: 'series', agg: 'sum', perm: 'crm.read', from: 'crm_leads t', date: 't."createdAt"', value: '1', where: 't."deletedAt" IS NULL', groups: { status: 't.status', source: `COALESCE(t.source, 'Unknown')` }, card: true },
  { key: 'crm.deals_won_value', product: 'crm', label: 'Deals won (value)', unit: 'paise', kind: 'series', agg: 'sum', perm: 'crm.read', from: 'crm_deals t', date: 'COALESCE(t."closedAt", t."updatedAt")', value: 't."amountPaise"', where: `t."deletedAt" IS NULL AND t.stage = 'WON'`, groups: {}, card: true },
  { key: 'crm.deals_won_count', product: 'crm', label: 'Deals won (count)', unit: 'count', kind: 'series', agg: 'sum', perm: 'crm.read', from: 'crm_deals t', date: 'COALESCE(t."closedAt", t."updatedAt")', value: '1', where: `t."deletedAt" IS NULL AND t.stage = 'WON'`, groups: {} },
  { key: 'crm.pipeline_value', product: 'crm', label: 'Open pipeline value', unit: 'paise', kind: 'snapshot', agg: 'sum', perm: 'crm.read', from: 'crm_deals t', value: 't."amountPaise"', where: OPEN_DEAL, groups: { stage: 't.stage' }, card: true },
  // Books
  { key: 'books.revenue', product: 'books', label: 'Revenue invoiced (before GST)', unit: 'paise', kind: 'series', agg: 'sum', perm: 'books.read', from: 'books_invoices t JOIN books_parties p ON p.id = t."customerId"', date: 't."issueDate"::timestamp', value: 't."subtotalPaise"', where: `t.status NOT IN ('DRAFT','VOID')`, groups: { customer: 'p.name', status: 't.status' }, card: true },
  { key: 'books.cash_received', product: 'books', label: 'Payments received', unit: 'paise', kind: 'series', agg: 'sum', perm: 'books.read', from: 'books_payments t', date: 't."date"::timestamp', value: 't."amountPaise"', where: `t.kind = 'RECEIVED'`, groups: { method: 't.method' }, card: true },
  { key: 'books.cash_paid', product: 'books', label: 'Payments made', unit: 'paise', kind: 'series', agg: 'sum', perm: 'books.read', from: 'books_payments t', date: 't."date"::timestamp', value: 't."amountPaise"', where: `t.kind = 'MADE'`, groups: { method: 't.method' } },
  { key: 'books.bill_spend', product: 'books', label: 'Vendor bills (before GST)', unit: 'paise', kind: 'series', agg: 'sum', perm: 'books.read', from: 'books_bills t JOIN books_parties p ON p.id = t."vendorId"', date: 't."issueDate"::timestamp', value: 't."subtotalPaise"', where: `t.status NOT IN ('DRAFT','VOID')`, groups: { vendor: 'p.name', status: 't.status' }, card: true },
  { key: 'books.receivables', product: 'books', label: 'Receivables outstanding', unit: 'paise', kind: 'snapshot', agg: 'sum', perm: 'books.read', from: 'books_invoices t JOIN books_parties p ON p.id = t."customerId"', value: 't."totalPaise" - t."paidPaise" - t."creditedPaise"', where: `t.status IN ('SENT','PARTIAL')`, groups: { customer: 'p.name', status: 't.status' }, card: true },
  { key: 'books.payables', product: 'books', label: 'Payables outstanding', unit: 'paise', kind: 'snapshot', agg: 'sum', perm: 'books.read', from: 'books_bills t JOIN books_parties p ON p.id = t."vendorId"', value: 't."totalPaise" - t."paidPaise" - t."creditedPaise"', where: `t.status IN ('OPEN','PARTIAL')`, groups: { vendor: 'p.name', status: 't.status' } },
  // Inventory
  { key: 'inventory.stock_value', product: 'inventory', label: 'Stock value', unit: 'paise', kind: 'snapshot', agg: 'sum', perm: 'inventory.read', from: WARE, value: 't."valuePaise"', groups: { warehouse: 'w.name', product: 'pr.name' }, card: true },
  { key: 'inventory.units_on_hand', product: 'inventory', label: 'Units on hand', unit: 'count', kind: 'snapshot', agg: 'sum', perm: 'inventory.read', from: WARE, value: 't.qty', groups: { warehouse: 'w.name', product: 'pr.name' } },
  // Projects — people without projects.write only see their own time
  { key: 'projects.hours_logged', product: 'projects', label: 'Time logged', unit: 'minutes', kind: 'series', agg: 'sum', perm: 'projects.read', from: 'proj_time_entries t JOIN proj_projects pj ON pj.id = t."projectId"', date: 't."date"::timestamp', value: 't.minutes', own: { column: 't."userId"', unless: 'projects.write' }, groups: { project: 'pj.name', billable: `CASE WHEN t.billable THEN 'Billable' ELSE 'Non-billable' END`, status: 't.status' }, card: true },
  { key: 'projects.billed_amount', product: 'projects', label: 'Time billed to clients', unit: 'paise', kind: 'series', agg: 'sum', perm: 'projects.write', from: 'proj_billing_batches t JOIN proj_projects pj ON pj.id = t."projectId"', date: 't."createdAt"', value: 't."amountPaise"', groups: { project: 'pj.name' } },
  // People
  { key: 'people.headcount', product: 'people', label: 'Active headcount', unit: 'count', kind: 'snapshot', agg: 'sum', perm: 'people.read', from: DEPT, value: '1', where: `t.status = 'ACTIVE'`, groups: { department: NODEPT, type: 't."employmentType"' }, card: true },
  { key: 'people.joiners', product: 'people', label: 'New joiners', unit: 'count', kind: 'series', agg: 'sum', perm: 'people.read', from: DEPT, date: 't."joinDate"::timestamp', value: '1', groups: { department: NODEPT } },
  { key: 'people.leavers', product: 'people', label: 'Leavers', unit: 'count', kind: 'series', agg: 'sum', perm: 'people.read', from: DEPT, date: 't."exitDate"::timestamp', value: '1', where: `t.status = 'EXITED' AND t."exitDate" IS NOT NULL`, groups: { department: NODEPT } },
  { key: 'people.leave_halfdays', product: 'people', label: 'Approved leave (half-days)', unit: 'count', kind: 'series', agg: 'sum', perm: 'people.write', from: 'hr_leave_requests t JOIN hr_leave_types lt ON lt.id = t."leaveTypeId"', date: 't."startDate"::timestamp', value: 't."halfDays"', where: `t.status = 'APPROVED'`, groups: { type: 'lt.name' } },
  { key: 'people.payroll_cost', product: 'people', label: 'Payroll cost (net, finalized)', unit: 'paise', kind: 'series', agg: 'sum', perm: 'people.admin', from: 'hr_payroll_runs t', date: `to_timestamp(t.month || '-01', 'YYYY-MM-DD')::timestamp`, value: 't."totalNetPaise"', where: `t.status = 'FINALIZED'`, groups: {} },
  // Expense and Recruit
  { key: 'expense.claimed', product: 'expense', label: 'Approved expense claims', unit: 'paise', kind: 'series', agg: 'sum', perm: 'expense.admin', from: 'exp_claims t', date: 't."decidedAt"', value: 't."totalPaise"', where: `t.status IN ('APPROVED','REIMBURSED')`, groups: { status: 't.status' } },
  { key: 'recruit.applications', product: 'recruit', label: 'Job applications', unit: 'count', kind: 'series', agg: 'sum', perm: 'recruit.read', from: 'rec_applications t JOIN rec_jobs j ON j.id = t."jobId"', date: 't."createdAt"', value: '1', groups: { stage: 't.stage', job: 'j.title' } },
  { key: 'billing.invoiced', product: 'billing', label: 'Subscription billing (incl. GST)', unit: 'paise', kind: 'series', agg: 'sum', perm: 'billing.read', from: 'bill_charges t', date: 't."createdAt"', value: 't."amountPaise"', groups: {} },
  { key: 'commerce.orders', product: 'commerce', label: 'Online order value (incl. GST)', unit: 'paise', kind: 'series', agg: 'sum', perm: 'commerce.read', from: 'com_orders t', date: 't."createdAt"', value: 't."totalPaise"', where: `t.status = 'ACCEPTED'`, groups: {} },
  // Desk
  { key: 'desk.tickets_created', product: 'desk', label: 'Tickets created', unit: 'count', kind: 'series', agg: 'sum', perm: 'desk.read', from: 'desk_tickets t', date: 't."createdAt"', value: '1', groups: { priority: 't.priority', status: 't.status', channel: 't.channel' }, card: true },
  { key: 'desk.tickets_resolved', product: 'desk', label: 'Tickets resolved', unit: 'count', kind: 'series', agg: 'sum', perm: 'desk.read', from: 'desk_tickets t', date: 't."resolvedAt"', value: '1', where: 't."resolvedAt" IS NOT NULL', groups: { priority: 't.priority' } },
  { key: 'desk.avg_resolution', product: 'desk', label: 'Average time to resolve', unit: 'minutes', kind: 'series', agg: 'avg', perm: 'desk.read', from: 'desk_tickets t', date: 't."resolvedAt"', value: 'EXTRACT(EPOCH FROM (t."resolvedAt" - t."createdAt")) / 60', where: 't."resolvedAt" IS NOT NULL', groups: { priority: 't.priority' }, card: true },
  { key: 'desk.open_tickets', product: 'desk', label: 'Open tickets', unit: 'count', kind: 'snapshot', agg: 'sum', perm: 'desk.read', from: 'desk_tickets t', value: '1', where: `t.status IN ('OPEN','PENDING','ON_HOLD')`, groups: { priority: 't.priority', status: 't.status' }, card: true },
  // Campaigns, WorkDrive, Sign, Forms
  { key: 'campaigns.events', product: 'campaigns', label: 'Campaign events', unit: 'count', kind: 'series', agg: 'sum', perm: 'campaigns.read', from: 'campaign_events t', date: 't."createdAt"', value: '1', groups: { type: 't.type' } },
  { key: 'workdrive.files', product: 'workdrive', label: 'WorkDrive files', unit: 'count', kind: 'snapshot', agg: 'sum', perm: 'workdrive.read', from: 'wd_files t', value: '1', groups: { mimeType: 't."mimeType"' } },
  { key: 'sign.requests', product: 'sign', label: 'Signature requests', unit: 'count', kind: 'series', agg: 'sum', perm: 'sign.read', from: 'sign_signature_requests t', date: 't."createdAt"', value: '1', groups: { status: 't.status' } },
  { key: 'forms.submissions', product: 'forms', label: 'Form submissions', unit: 'count', kind: 'series', agg: 'sum', perm: 'forms.read', from: 'form_submissions t JOIN form_definitions f ON f.id = t."formId"', date: 't."createdAt"', value: '1', groups: { form: 'f.name' } },
];
export const byKey = new Map(METRICS.map((m) => [m.key, m]));
/** Visible only if the viewer holds the product's read permission AND the organization has given them that product. */
export const canUse = (u: AuthUser, m: Metric, products: Set<string>) => u.permissions.has(m.perm) && products.has(m.product);
