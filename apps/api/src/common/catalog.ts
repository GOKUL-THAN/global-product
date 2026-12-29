// Single source of truth for products, permissions and system roles.
export const PRODUCTS = [
  ['crm', 'Global CRM', 'Customer relationship management'],
  ['books', 'Global Books', 'Financial management and GST'],
  ['inventory', 'Global Inventory', 'Stock and warehouse management'],
  ['people', 'Global People', 'HR, payroll and recruitment'],
  ['projects', 'Global Projects', 'Project and task management'],
  ['desk', 'Global Desk', 'Customer support'],
  ['campaigns', 'Global Campaigns', 'Marketing automation'],
  ['analytics', 'Global Analytics', 'Business intelligence'],
  ['sign', 'Global Sign', 'Digital signatures'],
  ['workdrive', 'Global WorkDrive', 'Document management'],
  ['forms', 'Global Forms', 'Online form builder'],
  ['automation', 'Global Automation', 'Workflow automation'],
  ['creator', 'Global Creator', 'Low-code application builder'],
  ['mail', 'Global Mail', 'Business email'],
  ['expense', 'Global Expense', 'Expense claims and reimbursements'],
  ['recruit', 'Global Recruit', 'Recruitment and applicant tracking'],
  ['billing', 'Global Billing', 'Subscriptions and recurring invoicing'],
  ['commerce', 'Global Commerce', 'Online store and orders'],
  ['ai', 'GMT AI', 'Assistant for your business data'],
  ['bookings', 'Global Bookings', 'Appointment scheduling'],
  ['chat', 'Global Chat', 'Team messaging'],
  ['surveys', 'Global Surveys', 'Surveys and feedback'],
] as const;

export const PRODUCT_KEYS = PRODUCTS.map((p) => p[0]);

export const ADMIN_PERMISSIONS = [
  'admin.organization.manage', 'admin.users.read', 'admin.users.manage', 'admin.roles.manage',
  'admin.products.manage', 'admin.audit.read', 'admin.apikeys.manage', 'admin.security.manage', 'admin.compliance.manage',
] as const;

export const PRODUCT_PERMISSIONS = PRODUCT_KEYS.flatMap((k) => [`${k}.read`, `${k}.write`, `${k}.admin`]);
export const ALL_PERMISSIONS: string[] = [...ADMIN_PERMISSIONS, ...PRODUCT_PERMISSIONS];

const rw = (...keys: string[]) => keys.flatMap((k) => [`${k}.read`, `${k}.write`]);
const ro = (...keys: string[]) => keys.map((k) => `${k}.read`);

export const SYSTEM_ROLES: Record<string, { name: string; permissions: string[] }> = {
  ORG_ADMIN: { name: 'Organization Admin', permissions: ALL_PERMISSIONS },
  BUSINESS_OWNER: { name: 'Business Owner', permissions: [...PRODUCT_PERMISSIONS, 'admin.users.read', 'admin.audit.read'] },
  MANAGER: { name: 'Manager', permissions: [...rw(...PRODUCT_KEYS), 'admin.users.read'] },
  DEPARTMENT_HEAD: { name: 'Department Head', permissions: [...rw('projects', 'people', 'desk', 'crm', 'expense', 'recruit', 'mail', 'bookings', 'chat', 'surveys'), ...ro('analytics', 'ai'), 'admin.users.read'] },
  EMPLOYEE: { name: 'Employee', permissions: [...ro('projects', 'people', 'workdrive', 'forms', 'creator', 'ai'), ...rw('expense', 'mail', 'chat')] },
  SALES_EXECUTIVE: { name: 'Sales Executive', permissions: [...rw('crm', 'campaigns', 'mail', 'expense', 'bookings', 'chat', 'surveys'), ...ro('books', 'inventory', 'ai')] },
  ACCOUNTANT: { name: 'Accountant', permissions: [...rw('books', 'inventory', 'expense'), 'expense.admin', ...rw('billing', 'mail', 'chat'), 'billing.admin', ...ro('crm', 'analytics', 'ai')] },
  HR_MANAGER: { name: 'HR Manager', permissions: [...rw('people', 'recruit', 'expense', 'mail', 'chat', 'surveys'), 'recruit.admin', ...ro('projects', 'analytics', 'ai'), 'admin.users.read'] },
  SUPPORT_AGENT: { name: 'Support Agent', permissions: [...rw('desk', 'expense', 'mail', 'chat', 'bookings'), ...ro('crm', 'ai')] },
};
