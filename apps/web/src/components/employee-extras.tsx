'use client';
import { useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { btn2, errMsg, FormModal, inr, UploadModal, useList } from '@/components/ui';
import { downloadFile } from '@/lib/download';

/** Pay details, onboarding checklist and documents on an employee's page. */
export function EmployeeExtras({ id, isAdmin }: { id: string; isAdmin: boolean }) {
  const pay = useList<any>(() => api(`/people/employees/${id}/pay-details`), [id]); const tasks = useList<any>(() => api(`/people/employees/${id}/checklist`), [id]); const docs = useList<any>(() => api(`/people/employees/${id}/documents`), [id]);
  const shifts = useList<any>(() => api('/people/shifts'), []); const [modal, setModal] = useState<'pay' | 'task' | 'doc' | null>(null); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); } catch (e) { setErr(errMsg(e)); } };
  if (pay.error) return null; // not this person's record
  const box = 'rounded-lg bg-white p-4 text-sm ring-1 ring-slate-200';
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {err && <p role="alert" className="text-sm text-red-600 md:col-span-3">{err}</p>}
      <section className={box}><h2 className="mb-2 font-medium">Pay details</h2>
        <p>Monthly TDS: {inr(Number(pay.data?.monthlyTdsPaise ?? 0))}</p><p>Bank: {pay.data?.bankAccount ? `${pay.data.bankAccount} · ${pay.data.bankIfsc}` : '—'}</p><p>Shift: {shifts.data?.find((s: any) => s.id === pay.data?.shiftId)?.name ?? '—'}</p>
        {isAdmin && <button className={btn2 + ' mt-2'} onClick={() => setModal('pay')}>Edit</button>}</section>
      <section className={box}><h2 className="mb-2 font-medium">Onboarding &amp; exit checklist</h2>
        <ul>{(tasks.data ?? []).map((t: any) => <li key={t.id}><label className="flex gap-2"><input type="checkbox" checked={!!t.doneAt} onChange={() => run(async () => { await post(`/people/checklist/${t.id}/toggle`); tasks.reload(); })} /><span className={t.doneAt ? 'text-slate-500 line-through' : ''}>{t.title}</span></label></li>)}</ul>
        {isAdmin && <div className="mt-2 flex flex-wrap gap-2">{['ONBOARDING', 'OFFBOARDING'].map((kind) => <button key={kind} className={btn2} onClick={() => run(async () => { await post('/people/checklist', { employeeId: id, kind }); tasks.reload(); })}>Add {kind.toLowerCase()} list</button>)}<button className={btn2} onClick={() => setModal('task')}>Add task</button></div>}</section>
      <section className={box}><h2 className="mb-2 font-medium">Documents</h2>
        <ul>{(docs.data ?? []).map((d: any) => <li key={d.id} className="flex justify-between gap-2"><button className="text-indigo-600" onClick={() => run(() => downloadFile(`/people/documents/${d.id}/download`, d.fileName))}>{d.title}</button>{isAdmin && <button className="text-red-600" onClick={() => confirm(`Remove ${d.title}?`) && run(async () => { await api(`/people/documents/${d.id}`, { method: 'DELETE' }); docs.reload(); })}>Remove</button>}</li>)}{docs.data && !docs.data.length && <li className="text-slate-500">None.</li>}</ul>
        <button className={btn2 + ' mt-2'} onClick={() => setModal('doc')}>Upload</button></section>
      {modal === 'pay' && <FormModal title="Pay details" onClose={() => setModal(null)} initial={{ tds: String(Number(pay.data?.monthlyTdsPaise ?? 0) / 100), bankAccount: pay.data?.bankAccount ?? '', bankIfsc: pay.data?.bankIfsc ?? '', shiftId: pay.data?.shiftId ?? '' }}
        fields={[{ name: 'tds', label: 'Monthly TDS to deduct (₹)', type: 'number' }, { name: 'bankAccount', label: 'Bank account number' }, { name: 'bankIfsc', label: 'IFSC' }, { name: 'shiftId', label: 'Shift', type: 'select', options: (shifts.data ?? []).map((s: any) => ({ value: s.id, label: s.name })) }]}
        onSubmit={async (v) => { await api(`/people/employees/${id}/pay-details`, { method: 'PATCH', body: JSON.stringify({ monthlyTdsPaise: v.tds ? Math.round(Number(v.tds) * 100) : 0, bankAccount: v.bankAccount, bankIfsc: v.bankIfsc?.toUpperCase(), shiftId: v.shiftId }) }); pay.reload(); }} />}
      {modal === 'task' && <FormModal title="Add task" onClose={() => setModal(null)} initial={{ kind: 'ONBOARDING' }} fields={[{ name: 'kind', label: 'List', type: 'select', required: true, options: [{ value: 'ONBOARDING', label: 'Onboarding' }, { value: 'OFFBOARDING', label: 'Exit' }] }, { name: 'title', label: 'Task', required: true }, { name: 'dueDate', label: 'Due date', type: 'date' }]} onSubmit={async (v) => { await post('/people/checklist', { employeeId: id, ...v }); tasks.reload(); }} />}
      {modal === 'doc' && <UploadModal title="Upload document (PDF, PNG or JPEG)" onClose={() => setModal(null)} onSubmit={async (fd) => { await upload(`/people/employees/${id}/documents`, fd); docs.reload(); }}><label className="block text-sm">Title *<input name="title" required minLength={2} className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm" /></label></UploadModal>}
    </div>
  );
}
