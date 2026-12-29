import { redirect } from 'next/navigation';
import { Download } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { hasPermission } from '@/lib/rbac';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reports — Admin', robots: { index: false, follow: false } };

const REPORTS = [
  ['students', 'Students', 'Accounts, contact details and last sign-in.'],
  ['teachers', 'Teachers', 'Accounts, contact details and last sign-in.'],
  ['parents', 'Parents', 'Accounts, contact details and last sign-in.'],
  ['performance', 'Student performance', 'Overall score, attendance, test average and overdue work.'],
  ['attendance', 'Attendance', 'The latest 20,000 attendance marks.'],
  ['fees', 'Fees', 'Invoices with amounts, payments and status.'],
  ['leave', 'Leave requests', 'Every request and its decision.'],
];

export default async function ReportsPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  if (!hasPermission(user.role, 'monitoring:read')) redirect('/');

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <h1>Reports &amp; exports</h1>
        <p className="admin-subtitle">Download spreadsheets (CSV). They hold personal details, so keep them safe. Each download is logged.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {REPORTS.filter(([type]) => type !== 'fees' || hasPermission(user.role, 'payments:read')).map(([type, title, detail]) => (
          <a key={type} data-site href={`/api/admin/export?type=${type}`} className="card flex items-center gap-3 p-4">
            <Download className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <span>
              <span className="block text-sm font-bold text-slate-900">{title}</span>
              <span className="block text-xs text-slate-500">{detail}</span>
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
