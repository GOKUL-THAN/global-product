'use client';
import { useState } from 'react';
import { errMsg } from '@/components/ui';

export const paise = (rupees: string) => Math.round(Number(rupees || 0) * 100);
export const today = () => new Date().toISOString().slice(0, 10);
export const csv = (v?: string) => (v ?? '').split(/[\n,]/).map((s) => s.trim()).filter(Boolean);

export function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

/** Page body whose buttons work only once the lists its dialogs offer as choices have loaded; opened earlier, those dialogs would stay empty. */
export function WhenReady({ lists, children }: { lists: { loaded: boolean; error: string }[]; children: React.ReactNode }) {
  const failed = lists.find((l) => l.error);
  const ready = lists.every((l) => l.loaded);
  return (
    <fieldset disabled={!ready} aria-busy={!ready} className="min-w-0 space-y-6">
      {failed && <p role="alert" className="text-sm text-red-600">Some choices could not be loaded: {failed.error}</p>}
      {children}
    </fieldset>
  );
}

/** Runs an action and reports what happened under the page heading. */
export function useRun(after?: () => void) {
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const run = async (fn: () => Promise<unknown>, done = 'Saved') => { setErr(''); setMsg(''); try { await fn(); setMsg(done); after?.(); } catch (e) { setErr(errMsg(e)); } };
  const note = <>{msg && <p role="status" className="text-sm text-green-700">{msg}</p>}{err && <p role="alert" className="text-sm text-red-600">{err}</p>}</>;
  return { run, note };
}
