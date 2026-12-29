'use client';
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api';

export const inr = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
export const btn = 'rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50';
export const btn2 = 'rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-100';
export const inputCls = 'w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className="fixed inset-0 z-20 overflow-y-auto bg-black/40" onClick={onClose}><div className="flex min-h-full items-center justify-center p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">{title}</h2><button aria-label="Close" onClick={onClose} className="text-slate-500">✕</button></div>
        {children}
      </div>
    </div></div>
  );
}

export interface Field { name: string; label: string; type?: 'text' | 'email' | 'number' | 'date' | 'datetime-local' | 'tel' | 'url' | 'select' | 'multiselect' | 'textarea'; required?: boolean; options?: { value: string; label: string }[]; showWhen?: { name: string; equals: string } }

export function FormModal({ title, fields, onSubmit, onClose, submitLabel = 'Save', initial = {} }: { title: string; initial?: Record<string, string>; fields: Field[]; onSubmit: (v: Record<string, string>) => Promise<unknown>; onClose: () => void; submitLabel?: string }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  // What the form holds now, so that conditional fields can appear and disappear. Several choices are one per line.
  const [live, setLive] = useState<Record<string, string>>(initial);
  const read = (form: HTMLFormElement) => {
    const v: Record<string, string> = {};
    new FormData(form).forEach((val, k) => { const s = String(val).trim(); if (s !== '') v[k] = v[k] === undefined ? s : `${v[k]}\n${s}`; });
    return v;
  };
  const shown = fields.filter((f) => !f.showWhen || (live[f.showWhen.name] ?? '').split('\n').includes(f.showWhen.equals));
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true);
    const v = read(e.currentTarget);
    try { await onSubmit(v); onClose(); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} onChange={(e) => setLive(read(e.currentTarget))} className="space-y-3">
        {shown.map((f) => f.type === 'multiselect' ? (
          <fieldset key={f.name} className="text-sm"><legend>{f.label}{f.required && ' *'}</legend>
            {f.options!.map((o) => <label key={o.value} className="mr-4 inline-flex items-center gap-1"><input type="checkbox" name={f.name} value={o.value} defaultChecked={(initial[f.name] ?? '').split('\n').includes(o.value)} /> {o.label}</label>)}
          </fieldset>) : (
          <label key={f.name} className="block text-sm">{f.label}{f.required && ' *'}
            {f.type === 'select' ? <select name={f.name} required={f.required} defaultValue={initial[f.name] ?? ''} className={inputCls}>{!f.required && <option value="">—</option>}{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
              : f.type === 'textarea' ? <textarea name={f.name} required={f.required} rows={3} defaultValue={initial[f.name]} className={inputCls} />
              : <input name={f.name} type={f.type ?? 'text'} required={f.required} defaultValue={initial[f.name]} step={f.type === 'number' ? 'any' : undefined} className={inputCls} />}
          </label>))}
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={btn2}>Cancel</button><button disabled={busy} className={btn}>{busy ? 'Saving…' : submitLabel}</button></div>
      </form>
    </Modal>
  );
}

export interface Column<T> { header: string; key?: string; cell: (r: T) => React.ReactNode }
export function DataTable<T extends { id: string }>({ columns, rows, loading, error, total, page, pageSize, onPage, empty = 'No records yet' }:
  { columns: Column<T>[]; rows: T[] | null; loading?: boolean; error?: string; total?: number; page?: number; pageSize?: number; onPage?: (p: number) => void; empty?: string }) {
  const pages = total && pageSize ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  return (
    <div className="overflow-x-auto rounded-lg bg-white ring-1 ring-slate-200">
      <table className="w-full text-left text-sm">
        <thead className="text-slate-500"><tr>{columns.map((c) => <th key={c.key ?? c.header} className="p-3 font-medium">{c.header}</th>)}</tr></thead>
        <tbody>
          {error ? <tr><td colSpan={columns.length} role="alert" className="p-6 text-center text-red-600">{error}</td></tr>
            : loading && !rows ? <tr><td colSpan={columns.length} className="p-6 text-center text-slate-500">Loading…</td></tr>
            : rows && !rows.length ? <tr><td colSpan={columns.length} className="p-6 text-center text-slate-500">{empty}</td></tr>
            : rows?.map((r) => <tr key={r.id} className="border-t">{columns.map((c) => <td key={c.key ?? c.header} className="p-3">{c.cell(r)}</td>)}</tr>)}
        </tbody>
      </table>
      {onPage && pages > 1 && <div className="flex items-center justify-between border-t p-3 text-sm"><span>{total} records</span>
        <div className="flex gap-2"><button className={btn2} disabled={(page ?? 1) <= 1} onClick={() => onPage((page ?? 1) - 1)}>Prev</button><span className="py-1.5">Page {page} / {pages}</span><button className={btn2} disabled={(page ?? 1) >= pages} onClick={() => onPage((page ?? 1) + 1)}>Next</button></div></div>}
    </div>
  );
}

export function Kpi({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-lg bg-white p-4 ring-1 ring-slate-200"><div className="text-2xl font-semibold">{value}</div><div className="text-xs text-slate-500">{label}</div></div>;
}

/** Fetch-on-change hook with loading/error state. */
export function useList<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null); const [error, setError] = useState(''); const [tick, setTick] = useState(0); const [loaded, setLoaded] = useState(false);
  useEffect(() => { let live = true; load().then((d) => live && (setData(d), setError(''))).catch((e) => live && setError(e instanceof ApiError ? e.message : errMsg(e))).finally(() => live && setLoaded(true)); return () => { live = false; }; /* eslint-disable-next-line */ }, [...deps, tick]);
  return { data, error, loaded, reload: () => setTick((t) => t + 1) };
}

/** Modal form with a required file input; extra inputs passed as children are submitted with it. */
export function UploadModal({ title, onClose, onSubmit, children, fileRequired = true }: { title: string; onClose: () => void; onSubmit: (fd: FormData) => Promise<unknown>; children?: React.ReactNode; fileRequired?: boolean }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true);
    const fd = new FormData(e.currentTarget);
    for (const [k, v] of [...fd.entries()]) if (v === '' || (v instanceof File && !v.name)) fd.delete(k);
    try { await onSubmit(fd); onClose(); } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {children}
        <label className="block text-sm">File{fileRequired && ' *'}<input type="file" name="file" required={fileRequired} className="mt-1 block w-full text-sm" /></label>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={btn2}>Cancel</button><button disabled={busy} className={btn}>{busy ? 'Uploading…' : 'Upload'}</button></div>
      </form>
    </Modal>
  );
}
