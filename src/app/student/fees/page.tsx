'use client';

import { useEffect, useState } from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/clientApi';
import Notice, { type NoticeState } from '@/components/dashboard/Notice';
import { formatDate } from '@/lib/dates';

interface InvoiceItem {
  id: string;
  invoiceNo: string;
  description: string;
  amountPaise: number;
  discountPaise: number;
  paidPaise: number;
  status: string;
  receiptNo: string | null;
  createdAt: string;
  dueDate: string | null;
}

interface RefundItem {
  id: string;
  invoiceId: string | null;
  amountPaise: number;
  reason: string;
  status: string;
  adminNotes: string | null;
  createdAt: string;
}

export default function StudentFeesPage() {
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [refunds, setRefunds] = useState<RefundItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refundInvId, setRefundInvId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<NoticeState>(null);
  const [sending, setSending] = useState(false);

  const load = async () => {
    const res = await apiRequest<{ invoices: InvoiceItem[]; refunds: RefundItem[] }>('/api/student/refunds');
    if (res.ok) {
      setInvoices(res.data.invoices || []);
      setRefunds(res.data.refunds || []);
    } else setNotice({ type: 'error', message: res.error });
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const requestRefund = async (e: React.FormEvent, invoiceId: string) => {
    e.preventDefault();
    setSending(true);
    setNotice(null);
    const res = await apiRequest('/api/student/refunds', 'POST', { invoiceId, reason });
    setSending(false);
    if (!res.ok) {
      setNotice({ type: 'error', message: res.error });
      return;
    }
    setNotice({ type: 'success', message: 'Refund request submitted. The accounts team will review it.' });
    setRefundInvId(null);
    setReason('');
    load();
  };

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Fees, Invoices &amp; Refunds</h1>
        <p className="text-sm text-gray-500 mt-1">View fee invoices, payment receipts, and submit refund requests.</p>
      </div>

      <Notice notice={notice} />

      {loading ? (
        <div className="card p-10 text-center"><Loader2 className="w-6 h-6 animate-spin text-brand-600 mx-auto" /></div>
      ) : invoices.length === 0 ? (
        <div className="card p-10 text-center text-gray-500">
          <CreditCard className="w-10 h-10 text-brand-600 mx-auto mb-3" />
          No fee invoices recorded yet.
        </div>
      ) : (
        <div className="space-y-4">
          {invoices.map((inv) => (
            <div key={inv.id} className="card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xs text-gray-400">{inv.invoiceNo}</p>
                  <h2 className="font-semibold text-gray-900">{inv.description}</h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Amount: ₹{((inv.amountPaise - inv.discountPaise) / 100).toLocaleString('en-IN')} · Paid: ₹{(inv.paidPaise / 100).toLocaleString('en-IN')}
                    {inv.receiptNo ? ` · Receipt: ${inv.receiptNo}` : ''} · {formatDate(inv.createdAt)}
                  </p>
                  {inv.status !== 'PAID' && inv.status !== 'REFUNDED' && (
                    <p className="text-xs font-semibold text-amber-800 mt-1">
                      {inv.dueDate ? `Due ${formatDate(inv.dueDate)}. ` : ''}Contact the academy office to pay.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                    inv.status === 'PAID' ? 'bg-emerald-100 text-emerald-700' :
                    inv.status === 'REFUNDED' ? 'bg-gray-100 text-gray-700' :
                    'bg-amber-100 text-amber-800'
                  }`}>
                    {inv.status}
                  </span>
                  {inv.status === 'PAID' && !refunds.some((r) => r.invoiceId === inv.id && r.status !== 'REJECTED') && (
                    <button type="button" onClick={() => setRefundInvId(refundInvId === inv.id ? null : inv.id)} className="text-xs font-semibold text-brand-700 hover:underline">
                      Request Refund
                    </button>
                  )}
                </div>
              </div>

              {refundInvId === inv.id && (
                <form onSubmit={(e) => requestRefund(e, inv.id)} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-gray-100">
                  <input
                    required
                    minLength={5}
                    maxLength={2000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason for refund request..."
                    className="input-field py-2 text-xs flex-1"
                  />
                  <button type="submit" disabled={sending} className="btn-primary py-2 px-4 text-xs">{sending ? 'Sending...' : 'Submit Request'}</button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}

      {refunds.length > 0 && (
        <div className="card p-5 space-y-3">
          <h2 className="font-display font-bold text-gray-900 text-sm">Refund Requests</h2>
          {refunds.map((r) => (
            <div key={r.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs flex justify-between items-center">
              <div>
                <p className="font-semibold text-gray-900">₹{(r.amountPaise / 100).toLocaleString('en-IN')} — {r.reason}</p>
                {r.adminNotes && <p className="text-gray-500 mt-0.5">Note: {r.adminNotes}</p>}
              </div>
              <span className="badge-primary text-[11px]">{r.status}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
