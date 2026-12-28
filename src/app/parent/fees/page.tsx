import { getCurrentUser } from '@/lib/auth';
import { childName, getParentLinkedChildren } from '@/lib/parentData';
import NoChildren from '../NoChildren';
import { formatDate } from '@/lib/dates';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Fees & Invoices — Parent Portal' };

export default async function ParentFeesPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const links = await getParentLinkedChildren(user.id, {
    user: childName,
    feeInvoices: { orderBy: { createdAt: 'desc' } },
  });

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Fee Details &amp; Payment History</h1>
        <p className="text-sm text-gray-500 mt-1">View fee invoices, scholarships, and receipts for linked children.</p>
      </div>

      {links.length === 0 && <NoChildren />}

      {links.map((l) => (
        <div key={l.id} className="card p-6 space-y-3">
          <h2 className="font-display font-bold text-lg text-gray-900">
            {l.student.user.firstName} {l.student.user.lastName}
          </h2>
          {l.student.feeInvoices.some((inv) => inv.status !== 'PAID' && inv.status !== 'REFUNDED') && (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
              ₹{(l.student.feeInvoices
                .filter((inv) => inv.status !== 'PAID' && inv.status !== 'REFUNDED')
                .reduce((sum, inv) => sum + inv.amountPaise - inv.discountPaise - inv.paidPaise, 0) / 100).toLocaleString('en-IN')}{' '}
              outstanding. Contact the academy office to pay.
            </p>
          )}
          {l.student.feeInvoices.length === 0 ? (
            <p className="text-xs text-gray-500">No fee invoices issued yet.</p>
          ) : (
            <div className="divide-y divide-gray-100 text-xs">
              {l.student.feeInvoices.map((inv) => (
                <div key={inv.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <p className="font-semibold text-gray-900">{inv.description}</p>
                    <p className="text-gray-400">{inv.invoiceNo}{inv.receiptNo ? ` · Receipt: ${inv.receiptNo}` : ''}{inv.dueDate && inv.status !== 'PAID' && inv.status !== 'REFUNDED' ? ` · Due ${formatDate(inv.dueDate)}` : ''}</p>
                  </div>
                  <span className="font-bold">
                    ₹{((inv.amountPaise - inv.discountPaise) / 100).toLocaleString('en-IN')} · {inv.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
