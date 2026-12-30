'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, ErrorNote, errMsg, FormModal, useList } from '@/components/ui';
import { hm, today } from '@/lib/proj';
import { TimerBar } from '@/components/project-planning';
import { formatDay, todayISO } from '@/lib/format';

const monday = (d = new Date(`${todayISO()}T00:00:00Z`)) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x; };
const iso = (d: Date) => d.toISOString().slice(0, 10);

export default function Timesheet() {
  const [week, setWeek] = useState(monday()); const [adding, setAdding] = useState(false); const [edit, setEdit] = useState<any>(null); const [sel, setSel] = useState<string[]>([]); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const from = iso(week), to = iso(new Date(week.getTime() + 6 * 86400e3));
  const { data, error, reload } = useList(() => api(`/projects/time?from=${from}&to=${to}&pageSize=100`), [from]);
  const projects = useList(() => api('/projects?status=ACTIVE&pageSize=100'), []);
  const mine = (projects.data?.items ?? []).filter((p: any) => true);
  const shift = (n: number) => { setWeek(new Date(week.getTime() + n * 7 * 86400e3)); setSel([]); };
  const submittable = (data?.items ?? []).filter((e: any) => ['OPEN', 'REJECTED'].includes(e.status));
  async function run(fn: () => Promise<unknown>, ok: string) { setErr(''); setMsg(''); try { await fn(); setMsg(ok); setSel([]); reload(); } catch (e) { setErr(errMsg(e)); } }
  const fields = (p?: string) => [{ name: 'projectId', label: 'Project', type: 'select' as const, required: true, options: mine.map((x: any) => ({ value: x.id, label: `${x.code} – ${x.name}` })) },
    { name: 'date', label: 'Date', type: 'date' as const, required: true }, { name: 'hours', label: 'Hours (e.g. 1.5)', type: 'number' as const, required: true }, { name: 'billable', label: 'Billable', type: 'select' as const, required: true, options: [{ value: 'true', label: 'Billable' }, { value: 'false', label: 'Non-billable' }] }, { name: 'note', label: 'Note' }].filter((f) => !p || f.name !== 'projectId');
  const mins = (v: Record<string, string>) => Math.round(Number(v.hours) * 60);
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold">My timesheet</h1><button className={btn} onClick={() => setAdding(true)}>Log time</button></div>
      <TimerBar projects={mine} onStopped={reload} />
      <div className="flex flex-wrap items-center gap-2 text-sm"><button className={btn2} onClick={() => shift(-1)}>← Prev</button><span aria-label="Week range">{from} → {to}</span><button className={btn2} onClick={() => shift(1)}>Next →</button><span className="ml-3 font-medium">Total {hm(data?.totalMinutes ?? 0)}</span></div>
      <ErrorNote>{err}</ErrorNote>{msg && <p role="status" className="text-sm text-success">{msg}</p>}
      <DataTable rows={data?.items ?? null} error={error} empty="No time logged this week"
        columns={[{ header: '', cell: (e: any) => ['OPEN', 'REJECTED'].includes(e.status) ? <input type="checkbox" aria-label={`Select ${e.note ?? e.id}`} checked={sel.includes(e.id)} onChange={(ev) => setSel(ev.target.checked ? [...sel, e.id] : sel.filter((x) => x !== e.id))} /> : null },
          { header: 'Date', cell: (e: any) => formatDay(e.date) }, { header: 'Project', cell: (e: any) => e.project?.name }, { header: 'Time', cell: (e: any) => hm(e.minutes) }, { header: 'Billable', cell: (e: any) => (e.billable ? 'Yes' : 'No') }, { header: 'Note', cell: (e: any) => e.note ?? '' },
          { header: 'Status', cell: (e: any) => <span title={e.rejectReason ?? ''}>{e.status}{e.rejectReason ? ` – ${e.rejectReason}` : ''}</span> },
          { header: '', cell: (e: any) => ['OPEN', 'REJECTED'].includes(e.status) && <span className="space-x-3"><button className="text-accent-text" onClick={() => setEdit(e)}>Edit</button><button className="text-danger" onClick={() => run(() => api(`/projects/time/${e.id}`, { method: 'DELETE' }), 'Entry deleted')}>Delete</button></span> }]} />
      <div className="flex flex-wrap gap-2"><button className={btn} disabled={!sel.length} onClick={() => run(() => post('/projects/time/submit', { ids: sel }), `Submitted ${sel.length} entr${sel.length === 1 ? 'y' : 'ies'} for approval`)}>Submit selected ({sel.length})</button>
        <button className={btn2} disabled={!submittable.length} onClick={() => setSel(submittable.map((e: any) => e.id))}>Select all open</button></div>
      {adding && <FormModal title="Log time" onClose={() => setAdding(false)} initial={{ date: today(), billable: 'true' }} fields={fields()} onSubmit={async (v) => { await post('/projects/time', { projectId: v.projectId, date: v.date, minutes: mins(v), billable: v.billable === 'true', note: v.note }); setMsg('Time logged'); reload(); }} />}
      {edit && <FormModal title="Edit time entry" onClose={() => setEdit(null)} initial={{ date: edit.date.slice(0, 10), hours: String(edit.minutes / 60), billable: String(edit.billable), note: edit.note ?? '' }} fields={fields('x')}
        onSubmit={async (v) => { await api(`/projects/time/${edit.id}`, { method: 'PATCH', body: JSON.stringify({ date: v.date, minutes: mins(v), billable: v.billable === 'true', note: v.note }) }); reload(); }} />}
    </div>
  );
}
