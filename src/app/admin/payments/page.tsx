'use client';

import { adminFetch } from '@/lib/adminFetch';
import { useEffect, useState } from 'react';
import { CreditCard, Plus, CheckCircle2 } from 'lucide-react';

interface InvoiceRow {
  id: string;
  invoiceNo: string;
  description: string;
  amountPaise: number;
  discountPaise: number;
  scholarshipName: string | null;
  paidPaise: number;
  status: string;
  receiptNo: string | null;
  user: { firstName: string; lastName: string; email: string };
}

interface RefundRow {
  id: string;
  amountPaise: number;
  reason: string;
  status: string;
  user: { firstName: string; lastName: string; email: string };
  invoice: { invoiceNo: string } | null;
}

export default function AdminPaymentsPage() {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [students, setStudents] = useState<{ id: string; firstName: string; lastName: string; email: string }[]>([]);
  const [form, setForm] = useState({ userId: '', description: 'Monthly Tuition Fee', amountInr: 5000, discountInr: 0, scholarshipName: '', paidInr: 0 });

  const load = async () => {
    const res = await fetch('/api/admin/payments');
    if (res.ok) {
      const data = await res.json();
      setInvoices(data.invoices || []);
      setRefunds(data.refunds || []);
      setStudents(data.students || []);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await adminFetch('/api/admin/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setForm({ ...form, description: 'Monthly Tuition Fee', paidInr: 0, discountInr: 0, scholarshipName: '' });
      load();
    }
  };

  const markPaid = async (invoiceId: string) => {
    await adminFetch('/api/admin/payments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'MARK_INVOICE_PAID', invoiceId }),
    });
    load();
  };

  const reviewRefund = async (refundId: string, status: string) => {
    await adminFetch('/api/admin/payments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'REVIEW_REFUND', refundId, status }),
    });
    load();
  };

  const totalCollected = invoices.reduce((acc, i) => acc + i.paidPaise, 0);

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-gray-900">Fee, Billing &amp; Refund Management</h1>
          <p className="text-sm text-gray-500 mt-1">Create fee invoices, apply scholarships/discounts, issue receipts, and review refunds.</p>
        </div>
        <div className="card px-5 py-3 flex items-center gap-3">
          <CreditCard className="w-5 h-5 text-brand-600" />
          <div>
            <p className="text-[11px] text-gray-500">Total Collected</p>
            <p className="font-bold text-lg text-gray-900">₹{Math.round(totalCollected / 100).toLocaleString('en-IN')}</p>
          </div>
        </div>
      </div>

      <form onSubmit={createInvoice} className="card p-5 space-y-3">
        <h2 className="font-display font-bold text-sm text-gray-900">Create Fee Invoice / Record Payment</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <select required value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} className="input-field py-2 text-xs">
            <option value="">Select Student...</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} ({s.email})</option>)}
          </select>
          <input required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Fee description" className="input-field py-2 text-xs" />
          <input value={form.scholarshipName} onChange={(e) => setForm({ ...form, scholarshipName: e.target.value })} placeholder="Scholarship / Discount note" className="input-field py-2 text-xs" />
        </div>
        <div className="grid sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] text-gray-500 mb-1">Gross Amount (₹)</label>
            <input type="number" min={0} value={form.amountInr} onChange={(e) => setForm({ ...form, amountInr: Number(e.target.value) })} className="input-field py-2 text-xs" />
          </div>
          <div>
            <label className="block text-[11px] text-gray-500 mb-1">Discount (₹)</label>
            <input type="number" min={0} value={form.discountInr} onChange={(e) => setForm({ ...form, discountInr: Number(e.target.value) })} className="input-field py-2 text-xs" />
          </div>
          <div>
            <label className="block text-[11px] text-gray-500 mb-1">Paid Now (₹)</label>
            <input type="number" min={0} value={form.paidInr} onChange={(e) => setForm({ ...form, paidInr: Number(e.target.value) })} className="input-field py-2 text-xs" />
          </div>
          <button type="submit" className="btn-primary py-2.5 text-xs"><Plus className="w-3.5 h-3.5" /> Create Invoice</button>
        </div>
      </form>

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-gray-100 font-bold text-sm text-gray-900">Fee Invoices ({invoices.length})</div>
        <div className="divide-y divide-gray-100 text-xs">
          {invoices.map((inv) => (
            <div key={inv.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-bold text-gray-900">{inv.user.firstName} {inv.user.lastName} · {inv.description}</p>
                <p className="text-gray-500">
                  {inv.invoiceNo} · Net ₹{((inv.amountPaise - inv.discountPaise) / 100).toLocaleString('en-IN')} · Paid ₹{(inv.paidPaise / 100).toLocaleString('en-IN')}
                  {inv.receiptNo ? ` · Receipt: ${inv.receiptNo}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-1 rounded-full font-semibold ${
                  inv.status === 'PAID' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                }`}>{inv.status}</span>
                {inv.status !== 'PAID' && inv.status !== 'REFUNDED' && (
                  <button type="button" onClick={() => markPaid(inv.id)} className="btn-secondary py-1 px-3 text-xs">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark Paid
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {refunds.length > 0 && (
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-gray-100 font-bold text-sm text-gray-900">Refund Requests ({refunds.length})</div>
          <div className="divide-y divide-gray-100 text-xs">
            {refunds.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-gray-900">{r.user.firstName} {r.user.lastName} — ₹{(r.amountPaise / 100).toLocaleString('en-IN')}</p>
                  <p className="text-gray-500">{r.reason} · Status: {r.status}</p>
                </div>
                {r.status === 'REQUESTED' && (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => reviewRefund(r.id, 'PROCESSED')} className="btn-primary py-1 px-3 text-xs">Approve &amp; Process</button>
                    <button type="button" onClick={() => reviewRefund(r.id, 'REJECTED')} className="btn-secondary py-1 px-3 text-xs text-red-600">Reject</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
