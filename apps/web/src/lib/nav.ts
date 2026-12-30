import type { Me } from '@/lib/me';

export interface NavItem { href: string; label: string }
export interface NavGroup { key: string; title: string; items: NavItem[] }
/** An organization's changes to the menu. Cosmetic only: permissions still decide what a person can open. */
export interface MenuConfig { hidden?: string[]; labels?: Record<string, string>; order?: string[] }
/** Always shown, so an organization cannot lock itself out of changing the menu back. */
export const FIXED = ['/dashboard', '/admin/workspace', '/settings/security'];

/** The menu this person is allowed to see, before the organization's changes. */
export function navGroups(me: Me): NavGroup[] {
  const can = (p: string) => me.permissions.includes(p);
  const uses = (k: string) => me.products.some((p) => p.key === k);
  const groups: NavGroup[] = [];
  const add = (key: string, title: string, show: boolean, items: (false | [string, string])[]) => {
    const list = items.filter(Boolean).map((i) => ({ href: (i as [string, string])[0], label: (i as [string, string])[1] }));
    if (show && list.length) groups.push({ key, title, items: list });
  };
  const product = (key: string, title: string, items: (false | [string, string])[]) => add(key, title, uses(key) && can(`${key}.read`), items);

  add('home', '', true, [['/dashboard', 'Dashboard'], ['books', 'inventory', 'crm', 'billing'].some((k) => uses(k) && can(`${k}.read`)) && ['/insights', 'Insights'], ['crm', 'books', 'inventory', 'desk', 'commerce'].some((k) => uses(k) && can(`${k}.read`)) && ['/customers', 'Customer 360']]);
  product('crm', 'CRM', [['/crm/dashboard', 'CRM dashboard'], ['/crm/leads', 'Leads'], ['/crm/contacts', 'Contacts'], ['/crm/accounts', 'Accounts'], ['/crm/deals', 'Deals'], ['/crm/quotes', 'Quotes'], ['/crm/activities', 'Activities'], ['/crm/settings/pipelines', 'Pipelines'], ['/crm/settings/territories', 'Access & territories'], ['/crm/settings/fields', 'Custom fields'], can('crm.admin') && ['/crm/settings/rules', 'Stage rules & territory tree']]);
  product('books', 'Books', [['/books/dashboard', 'Books dashboard'], ['/books/invoices', 'Invoices'], ['/books/bills', 'Bills'], can('books.write') && ['/books/po-bills', 'Bill from PO'], ['/books/credit-notes', 'Credit notes'], ['/books/debit-notes', 'Debit notes'], can('books.admin') && ['/books/salary', 'Salary payments'], ['/books/customers', 'Customers'], ['/books/vendors', 'Vendors'], ['/books/payments', 'Payments'], ['/books/expenses', 'Expenses'], ['/books/reconciliation', 'Bank reconciliation'], ['/books/period-close', 'Period close'], ['/books/accounts', 'Chart of accounts'], ['/books/recurring', 'Recurring'], ['/books/assets', 'Fixed assets'], ['/books/journal', 'Journal'], ['/books/reports', 'Reports'], ['/books/cash-flow', 'Cash flow'], ['/books/budgets', 'Budgets'], ['/books/more', 'Advances, sign-off & GSTR-3B'], ['/books/tax', 'Company & tax']]);
  product('inventory', 'Inventory', [['/inventory/dashboard', 'Inventory dashboard'], ['/inventory/products', 'Products'], ['/inventory/stock', 'Stock'], ['/inventory/warehouses', 'Warehouses'], ['/inventory/partners', 'Suppliers & customers'], ['/inventory/requests', 'Purchase requests'], ['/inventory/orders/purchase', 'Purchase orders'], ['/inventory/orders/sales', 'Sales orders'], ['/inventory/movements', 'Stock ledger'], ['/inventory/stock-takes', 'Stock takes'], ['/inventory/reports', 'Inventory reports'], ['/inventory/fulfilment', 'Fulfilment'], ['/inventory/tools', 'Scan & pricing']]);
  product('projects', 'Projects', [['/projects/dashboard', 'Projects dashboard'], ['/projects', 'Projects'], ['/projects/timesheet', 'My timesheet'], ['/projects/approvals', 'Time approvals'], can('projects.admin') && ['/projects/reports', 'Utilization']]);
  product('people', 'People', [['/people/dashboard', 'People dashboard'], ['/people/directory', 'Directory'], ['/people/leave', 'Leave'], ['/people/attendance', 'Attendance'], ['/people/holidays', 'Holidays'], can('people.write') && ['/people/employees', 'Employees'], ['/people/payroll', 'Payroll'], ['/people/reviews', 'Reviews'], can('people.admin') && ['/people/shifts', 'Shifts'], ['/people/extras', 'Comp-off & training']]);
  product('analytics', 'Analytics', [['/analytics/overview', 'Overview'], ['/analytics/explore', 'Explore metrics'], ['/analytics/dashboards', 'Dashboards'], ['/analytics/metrics', 'Custom metrics'], ['/analytics/settings', 'Time zone & PDF']]);
  product('desk', 'Desk', [['/desk/dashboard', 'Desk dashboard'], ['/desk/tickets', 'Tickets'], ['/desk/knowledge', 'Knowledge base'], ['/desk/reports', 'Desk reports'], ['/desk/settings', 'Desk settings'], ['/desk/routing', 'Teams & escalation']]);
  product('workdrive', 'WorkDrive', [['/workdrive', 'WorkDrive'], ['/workdrive/settings', 'Retention']]);
  product('sign', 'Sign', [['/sign', 'Sign documents'], ['/sign/templates', 'Sign templates']]);
  product('campaigns', 'Campaigns', [['/campaigns', 'Campaigns'], ['/campaigns/templates', 'Templates'], ['/campaigns/segments', 'Segments'], ['/campaigns/journeys', 'Journeys & pages'], can('campaigns.write') && ['/campaigns/analytics', 'Analytics']]);
  product('expense', 'Expense', [['/expense', 'Expense claims'], ['/expense/setup', 'Policies & advances']]);
  product('recruit', 'Recruit', [['/recruit', 'Job openings'], ['/recruit/candidates', 'Candidates'], can('recruit.write') && ['/recruit/referrals', 'Referrals']]);
  product('forms', 'Forms', [['/forms', 'Forms']]);
  product('automation', 'Automation', [['/automation', 'Flows'], ['/automation/approvals', 'Approvals']]);
  product('billing', 'Billing', [['/billing', 'Subscriptions'], ['/billing/plans', 'Plans']]);
  product('commerce', 'Commerce', [['/commerce', 'Online store'], ['/commerce/orders', 'Online orders'], ['/commerce/reviews', 'Product reviews']]);
  product('creator', 'Creator', [['/creator', 'My apps']]);
  product('ai', 'GMT AI', [['/ai', 'Assistant'], can('admin.organization.manage') && ['/ai/instructions', 'Instructions']]);
  product('mail', 'Mail', [['/mail', 'Mail'], ['/mail/settings', 'Rules & shared addresses']]);
  product('bookings', 'Bookings', [can('bookings.write') && ['/bookings', 'Bookings']]);
  product('chat', 'Chat', [['/chat', 'Chat']]);
  product('surveys', 'Surveys', [['/surveys', 'Surveys']]);
  const users = can('admin.users.read');
  add('admin', 'Admin', true, [users && ['/admin/users', 'Users & access'], users && can('admin.organization.manage') && ['/admin/organization', 'Organization'], users && can('admin.organization.manage') && ['/admin/workspace', 'Workspace'], users && can('admin.audit.read') && ['/admin/integration', 'Integration events'], users && ['/admin/roles', 'Roles'], users && ['/admin/products', 'Products'], can('admin.apikeys.manage') && ['/admin/api-keys', 'API keys'], can('admin.apikeys.manage') && ['/admin/webhooks', 'Webhooks'], can('admin.audit.read') && ['/admin/audit', 'Audit log'], can('admin.audit.read') && ['/admin/mail-log', 'Email log']]);
  add('governance', 'Governance', true, [['/compliance', 'Compliance']]);
  add('account', 'Account', true, [['/settings/security', 'Security']]);
  return groups;
}

/** Groups in the organization's order; ones it has not placed keep their usual position after them. */
export function orderGroups(groups: NavGroup[], order: string[] = []): NavGroup[] {
  const at = (g: NavGroup) => (g.key === 'home' ? -1 : order.includes(g.key) ? order.indexOf(g.key) : order.length + groups.indexOf(g));
  return [...groups].sort((a, b) => at(a) - at(b));
}

export function applyMenu(groups: NavGroup[], menu: MenuConfig | null | undefined): NavGroup[] {
  const hidden = new Set(menu?.hidden ?? []), labels = menu?.labels ?? {};
  return orderGroups(groups, menu?.order)
    .map((g) => ({ ...g, title: labels[`group:${g.key}`] ?? g.title, items: g.items.filter((i) => FIXED.includes(i.href) || !hidden.has(i.href)).map((i) => ({ ...i, label: labels[i.href] ?? i.label })) }))
    .filter((g) => g.items.length);
}
