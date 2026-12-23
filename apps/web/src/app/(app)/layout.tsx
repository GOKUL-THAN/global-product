'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { api, ApiError, post, session } from '@/lib/api';
import { MeCtx, type Me } from '@/lib/me';
import { PRODUCT_HOME } from '@/lib/products';
import { NotificationBell } from '@/components/notification-bell';
import { GlobalSearch } from '@/components/global-search';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const r = useRouter(); const path = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false); const [navOpen, setNavOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [loadErr, setLoadErr] = useState(''); const [tries, setTries] = useState(0);
  useEffect(() => {
    const saved = typeof window !== 'undefined' && localStorage.getItem('gm_theme') === 'dark';
    setDark(saved);
    document.documentElement.classList.toggle('dark', saved);
  }, []);
  function toggleDark() {
    const next = !dark;
    setDark(next);
    localStorage.setItem('gm_theme', next ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', next);
  }
  useEffect(() => {
    let live = true;
    api<Me>('/auth/me').then((m) => live && setMe(m)).catch((e) => {
      if (!live) return; // the page is being left (navigation aborts in-flight requests) — never touch the session
      // Only a definitive 401 (after a failed token refresh) ends the session; network/server errors must not log the user out.
      if (e instanceof ApiError && e.status === 401) { session.clear(); r.replace('/login'); } else setLoadErr(e instanceof Error ? e.message : 'Could not load your account');
    });
    return () => { live = false; };
  }, [r, tries]);
  if (!me && loadErr) return <div className="p-8"><p role="alert" className="text-red-600">{loadErr}</p><button className="mt-2 text-indigo-600" onClick={() => { setLoadErr(''); setTries(tries + 1); }}>Retry</button></div>;
  if (!me) return <p className="p-8 text-slate-500">Loading…</p>;
  const can = (p: string) => me.permissions.includes(p);
  async function logout() { try { await post('/auth/logout'); } finally { session.clear(); r.replace('/login'); } }
  async function switchOrg(id: string) { session.set(await post('/auth/switch-org', { organizationId: id })); location.reload(); }
  const link = (href: string, label: string) => <Link href={href} onClick={() => setNavOpen(false)} className={`block rounded-md px-3 py-2 text-sm ${path === href ? 'bg-indigo-50 text-indigo-700 font-medium dark:bg-indigo-950 dark:text-indigo-300' : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>{label}</Link>;
  const navContent = (
    <>
      <div className="flex items-center justify-between px-3 py-2 font-semibold"><span>GMT Business Suite</span><button type="button" onClick={() => setNavOpen(false)} className="md:hidden text-slate-500">✕</button></div>
      <nav className="mt-2 space-y-1">{link('/dashboard', 'Dashboard')}
            {me.products.some((p) => p.key === 'crm') && can('crm.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">CRM</p>{link('/crm/dashboard', 'CRM dashboard')}{link('/crm/leads', 'Leads')}{link('/crm/contacts', 'Contacts')}{link('/crm/accounts', 'Accounts')}{link('/crm/deals', 'Deals')}{link('/crm/quotes', 'Quotes')}{link('/crm/activities', 'Activities')}{can('crm.read') && link('/crm/settings/fields', 'Custom fields')}</>}
            {me.products.some((p) => p.key === 'books') && can('books.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Books</p>{link('/books/dashboard', 'Books dashboard')}{link('/books/invoices', 'Invoices')}{link('/books/bills', 'Bills')}{can('books.write') && link('/books/po-bills', 'Bill from PO')}{link('/books/credit-notes', 'Credit notes')}{link('/books/debit-notes', 'Debit notes')}{can('books.admin') && link('/books/salary', 'Salary payments')}{link('/books/customers', 'Customers')}{link('/books/vendors', 'Vendors')}{link('/books/payments', 'Payments')}{link('/books/expenses', 'Expenses')}{can('books.read') && link('/books/reconciliation', 'Bank reconciliation')}{link('/books/period-close', 'Period close')}{link('/books/accounts', 'Chart of accounts')}{link('/books/journal', 'Journal')}{link('/books/reports', 'Reports')}{link('/books/cash-flow', 'Cash flow')}{link('/books/budgets', 'Budgets')}</>}
            {me.products.some((p) => p.key === 'inventory') && can('inventory.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Inventory</p>{link('/inventory/dashboard', 'Inventory dashboard')}{link('/inventory/products', 'Products')}{link('/inventory/stock', 'Stock')}{link('/inventory/warehouses', 'Warehouses')}{link('/inventory/partners', 'Suppliers & customers')}{link('/inventory/orders/purchase', 'Purchase orders')}{link('/inventory/orders/sales', 'Sales orders')}{link('/inventory/movements', 'Stock ledger')}{link('/inventory/stock-takes', 'Stock takes')}{link('/inventory/reports', 'Inventory reports')}</>}
            {me.products.some((p) => p.key === 'projects') && can('projects.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Projects</p>{link('/projects/dashboard', 'Projects dashboard')}{link('/projects', 'Projects')}{link('/projects/timesheet', 'My timesheet')}{link('/projects/approvals', 'Time approvals')}{can('projects.admin') && link('/projects/reports', 'Utilization')}</>}
            {me.products.some((p) => p.key === 'people') && can('people.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">People</p>{link('/people/dashboard', 'People dashboard')}{link('/people/directory', 'Directory')}{link('/people/leave', 'Leave')}{link('/people/attendance', 'Attendance')}{link('/people/holidays', 'Holidays')}{can('people.write') && link('/people/employees', 'Employees')}{link('/people/payroll', 'Payroll')}</>}
            {me.products.some((p) => p.key === 'analytics') && can('analytics.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Analytics</p>{link('/analytics/overview', 'Overview')}{link('/analytics/explore', 'Explore metrics')}{link('/analytics/dashboards', 'Dashboards')}</>}
            {me.products.some((p) => p.key === 'desk') && can('desk.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Desk</p>{link('/desk/dashboard', 'Desk dashboard')}{link('/desk/tickets', 'Tickets')}{link('/desk/knowledge', 'Knowledge base')}{link('/desk/reports', 'Desk reports')}{link('/desk/settings', 'Desk settings')}</>}
            {me.products.some((p) => p.key === 'workdrive') && can('workdrive.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">WorkDrive</p>{link('/workdrive', 'WorkDrive')}</>}
            {me.products.some((p) => p.key === 'sign') && can('sign.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Sign</p>{link('/sign', 'Sign documents')}{link('/sign/templates', 'Sign templates')}</>}
            {me.products.some((p) => p.key === 'campaigns') && can('campaigns.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Campaigns</p>{link('/campaigns', 'Campaigns')}{link('/campaigns/templates', 'Templates')}{link('/campaigns/segments', 'Segments')}{can('campaigns.write') && link('/campaigns/analytics', 'Analytics')}</>}
            {me.products.some((p) => p.key === 'expense') && can('expense.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Expense</p>{link('/expense', 'Expense claims')}</>}
            {me.products.some((p) => p.key === 'recruit') && can('recruit.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Recruit</p>{link('/recruit', 'Job openings')}{link('/recruit/candidates', 'Candidates')}</>}
            {me.products.some((p) => p.key === 'forms') && can('forms.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Forms</p>{link('/forms', 'Forms')}</>}
            {me.products.some((p) => p.key === 'automation') && can('automation.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Automation</p>{link('/automation', 'Flows')}</>}
            {me.products.some((p) => p.key === 'billing') && can('billing.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Billing</p>{link('/billing', 'Subscriptions')}{link('/billing/plans', 'Plans')}</>}
            {me.products.some((p) => p.key === 'commerce') && can('commerce.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Commerce</p>{link('/commerce', 'Online store')}{link('/commerce/orders', 'Online orders')}</>}
            {me.products.some((p) => p.key === 'creator') && can('creator.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Creator</p>{link('/creator', 'My apps')}</>}
            {me.products.some((p) => p.key === 'ai') && can('ai.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">GMT AI</p>{link('/ai', 'Assistant')}</>}
            {me.products.some((p) => p.key === 'mail') && can('mail.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Mail</p>{link('/mail', 'Mail')}</>}
            {can('admin.users.read') && <><p className="px-3 pt-4 text-xs uppercase text-slate-400">Admin</p>{link('/admin/users', 'Users & access')}{can('admin.organization.manage') && link('/admin/organization', 'Organization')}{can('admin.audit.read') && link('/admin/integration', 'Integration events')}</>}
            {can('admin.users.read') && <>{link('/admin/roles', 'Roles')}{link('/admin/products', 'Products')}</>}
            {can('admin.apikeys.manage') && link('/admin/api-keys', 'API keys')}
            {can('admin.apikeys.manage') && link('/admin/webhooks', 'Webhooks')}
            {can('admin.audit.read') && link('/admin/audit', 'Audit log')}
            {can('admin.audit.read') && link('/admin/mail-log', 'Email log')}
            <p className="px-3 pt-4 text-xs uppercase text-slate-400">Account</p>{link('/settings/security', 'Security')}</nav>
    </>
  );
  return (
    <MeCtx.Provider value={me}>
      <div className="flex min-h-screen">
        <aside className="no-print hidden md:block w-56 shrink-0 border-r border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          {navContent}
        </aside>
        {navOpen && (
          <div className="fixed inset-0 z-30 flex md:hidden bg-black/40" onClick={() => setNavOpen(false)}>
            <aside className="w-64 max-w-[80vw] overflow-y-auto border-r border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
              {navContent}
            </aside>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <header className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 md:px-6 py-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2">
              <button type="button" aria-label="Open navigation" onClick={() => setNavOpen(true)} className="md:hidden rounded-md border border-slate-300 px-2.5 py-1.5 text-sm dark:border-slate-700">☰</button>
              <div className="relative">
                <button onClick={() => setOpen(!open)} aria-haspopup="menu" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700">Products ({me.products.length}) ▾</button>
                {open && <ul role="menu" className="absolute z-10 mt-1 w-56 rounded-md border bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  {me.products.map((p) => <li key={p.key}><Link role="menuitem" onClick={() => setOpen(false)} className="block rounded px-3 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-800" href={PRODUCT_HOME[p.key] ?? `/dashboard?product=${p.key}`}>{p.name}</Link></li>)}</ul>}
              </div>
              <GlobalSearch />
            </div>
            <div className="flex items-center gap-3 text-sm">
              <button type="button" onClick={toggleDark} aria-label="Dark mode" aria-pressed={dark} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700">{dark ? '☀ Light' : '🌙 Dark'}</button>
              <NotificationBell key={me.organizationId} />
              <select aria-label="Organization" value={me.organizationId} onChange={(e) => switchOrg(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800">
                {me.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
              <span className="text-slate-600">{me.user.fullName}</span>
              <button onClick={logout} className="text-indigo-600">Sign out</button>
            </div>
          </header>
          {!me.user.emailVerified && <div role="region" aria-label="Verification banner" className="flex items-center justify-between bg-amber-50 px-6 py-2 text-sm text-amber-900"><span>Please verify your email address.</span><button className="underline" onClick={async () => { try { const r = await post('/auth/resend-verification'); alert(r.message); } catch (e) { alert((e as Error).message); } }}>Resend verification email</button></div>}
          <div className="p-6">{children}</div>
        </div>
      </div>
    </MeCtx.Provider>
  );
}
