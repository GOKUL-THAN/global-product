'use client';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';

import { inr as formatInr } from '@/lib/format';
// Books screens of a company that does not keep its books in rupees set this (app/(app)/books/layout.tsx).
let base = 'INR';
export const setBaseCurrency = (currency: string) => { base = currency; };
export const inr = (paise: number) => (base === 'INR' ? formatInr(paise) : new Intl.NumberFormat('en-IN', { style: 'currency', currency: base, minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100));
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
export const btn = 'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-50';
export const btn2 = 'rounded-md border border-line-strong px-3 py-1.5 text-sm hover:bg-subtle disabled:opacity-50';
export const btnDanger = 'rounded-md border border-line-strong px-3 py-1.5 text-sm text-danger hover:bg-danger-soft disabled:opacity-50';
export const inputCls = 'w-full rounded-md border border-line-strong px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-accent';
export const card = 'rounded-lg bg-surface ring-1 ring-line';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Keyboard behaviour for anything modal: focus moves in, Tab stays inside, Escape closes, focus returns afterwards. */
function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current!;
    if (!box.contains(document.activeElement)) (box.querySelector<HTMLElement>('input, select, textarea') ?? box).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current();
      if (e.key !== 'Tab') return;
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) return e.preventDefault();
      const first = items[0], last = items[items.length - 1], at = document.activeElement;
      if (e.shiftKey && (at === first || at === box)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus(); };
  }, []);
  return ref;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useDialog(onClose);
  return (
    <div className="fixed inset-0 z-20 overflow-y-auto bg-overlay" onClick={onClose}><div className="flex min-h-full items-center justify-center p-4">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-xl bg-surface p-6 text-fg shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">{title}</h2><button type="button" aria-label="Close" onClick={onClose} className="text-faint">✕</button></div>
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
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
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
    <div className="overflow-x-auto rounded-lg bg-surface ring-1 ring-line">
      <table className="w-full text-left text-sm">
        <thead className="text-faint"><tr>{columns.map((c) => <th key={c.key ?? c.header} className="p-3 font-medium">{c.header}</th>)}</tr></thead>
        <tbody>
          {error ? <tr><td colSpan={columns.length} role="alert" className="p-6 text-center text-danger">{error}</td></tr>
            : loading && !rows ? <tr><td colSpan={columns.length} className="p-6 text-center text-faint">Loading…</td></tr>
            : rows && !rows.length ? <tr><td colSpan={columns.length} className="p-6 text-center text-faint">{empty}</td></tr>
            : rows?.map((r) => <tr key={r.id} className="border-t">{columns.map((c) => <td key={c.key ?? c.header} className="p-3">{c.cell(r)}</td>)}</tr>)}
        </tbody>
      </table>
      {onPage && pages > 1 && <div className="flex items-center justify-between border-t p-3 text-sm"><span>{total} records</span>
        <div className="flex gap-2"><button className={btn2} disabled={(page ?? 1) <= 1} onClick={() => onPage((page ?? 1) - 1)}>Prev</button><span className="py-1.5">Page {page} / {pages}</span><button className={btn2} disabled={(page ?? 1) >= pages} onClick={() => onPage((page ?? 1) + 1)}>Next</button></div></div>}
    </div>
  );
}

export function Kpi({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-lg bg-surface p-4 ring-1 ring-line"><div className="text-2xl font-semibold">{value}</div><div className="text-xs text-faint">{label}</div></div>;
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
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={btn2}>Cancel</button><button disabled={busy} className={btn}>{busy ? 'Uploading…' : 'Upload'}</button></div>
      </form>
    </Modal>
  );
}

/** A panel that slides in from the side; same keyboard behaviour as a dialog. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useDialog(onClose);
  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-overlay" onClick={onClose}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="h-full w-full max-w-md overflow-y-auto bg-surface p-6 text-fg shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">{title}</h2><button type="button" aria-label="Close" onClick={onClose} className="text-faint">✕</button></div>
        {children}
      </div>
    </div>
  );
}

/** Tab strip. Left and right arrows move between tabs, as screen-reader users expect. */
export function Tabs<K extends string>({ tabs, value, onChange, label }: { tabs: readonly { key: K; label: React.ReactNode }[]; value: K; onChange: (k: K) => void; label: string }) {
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (tabs.findIndex((t) => t.key === value) + step + tabs.length) % tabs.length;
    onChange(tabs[next].key);
    (e.currentTarget.children[next] as HTMLElement).focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={move} className="flex flex-wrap gap-1 border-b border-line">
      {tabs.map((t) => <button key={t.key} type="button" role="tab" aria-selected={value === t.key} tabIndex={value === t.key ? 0 : -1} onClick={() => onChange(t.key)}
        className={`border-b-2 px-3 py-1.5 text-sm ${value === t.key ? 'border-accent font-medium text-accent-text' : 'border-transparent text-muted hover:bg-subtle'}`}>{t.label}</button>)}
    </div>
  );
}

export const Loading = ({ children = 'Loading…' }: { children?: React.ReactNode }) => <p role="status" className="p-6 text-center text-sm text-faint">{children}</p>;
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="p-6 text-center text-sm text-faint">{children}</p>;
export const ErrorNote = ({ children }: { children: React.ReactNode }) => (children ? <p role="alert" className="text-sm text-danger">{children}</p> : null);
export const NoAccess = ({ what = 'this page' }: { what?: string }) => <p role="alert" className={`${card} p-6 text-center text-sm text-muted`}>You do not have permission to use {what}. Ask an administrator for access.</p>;

const BADGE = { neutral: 'bg-subtle text-muted', accent: 'bg-accent-soft text-accent-text', success: 'bg-success-soft text-success', warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger' };
export const Badge = ({ tone = 'neutral', children }: { tone?: keyof typeof BADGE; children: React.ReactNode }) => <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[tone]}`}>{children}</span>;

type Note = { id: number; text: string; bad: boolean };
let show: ((n: Note) => void) | undefined; let noteId = 0;
/** A passing confirmation in the corner. Errors the person must act on belong on the page instead. */
export const toast = (text: string, bad = false) => show?.({ id: ++noteId, text, bad });
export function Toasts() {
  const [notes, setNotes] = useState<Note[]>([]);
  useEffect(() => { show = (n) => { setNotes((all) => [...all, n]); setTimeout(() => setNotes((all) => all.filter((x) => x.id !== n.id)), 5000); }; return () => { show = undefined; }; }, []);
  return (
    <div aria-live="polite" className="no-print fixed bottom-4 right-4 z-50 space-y-2">
      {notes.map((n) => <p key={n.id} className={`rounded-lg px-4 py-2 text-sm shadow-lg ring-1 ring-line ${n.bad ? 'bg-danger-soft text-danger' : 'bg-surface text-fg'}`}>{n.text}</p>)}
    </div>
  );
}
