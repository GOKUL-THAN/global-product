'use client';
import { useState } from 'react';
import { api, post, upload } from '@/lib/api';
import { btn2, errMsg, inputCls, useList } from '@/components/ui';
import { downloadFile } from '@/lib/download';

export function TicketExtras({ ticket, canWrite, onChange }: { ticket: any; canWrite: boolean; onChange: () => void }) {
  const files = useList<any>(() => api(`/desk/tickets/${ticket.id}/attachments`), [ticket.id]);
  const others = useList<any>(() => (canWrite ? api(`/desk/tickets?view=open&pageSize=100&q=${encodeURIComponent(ticket.requesterEmail)}`) : Promise.resolve({ items: [] })), [ticket.id]);
  const [into, setInto] = useState(''); const [err, setErr] = useState(''); const open = ticket.status !== 'CLOSED';
  const candidates = (others.data?.items ?? []).filter((t: any) => t.id !== ticket.id && t.requesterEmail === ticket.requesterEmail);
  return (
    <div className="space-y-2"><h3 className="font-medium">Attachments</h3>
      <ul>{(files.data?.items ?? []).map((f: any) => <li key={f.id}><button className="text-left text-indigo-600" onClick={() => downloadFile(`/desk/attachments/${f.id}`, f.name).catch((e) => setErr(errMsg(e)))}>{f.name}</button></li>)}{files.data && !files.data.items.length && <li className="text-slate-500">None</li>}</ul>
      {canWrite && open && <input type="file" aria-label="Attach a file" className="block w-full text-xs" onChange={async (e) => {
        const input = e.currentTarget; const file = input.files?.[0]; if (!file) return; const fd = new FormData(); fd.set('file', file); setErr('');
        try { await upload(`/desk/tickets/${ticket.id}/attachments`, fd); files.reload(); } catch (x) { setErr(errMsg(x)); } finally { input.value = ''; }
      }} />}
      {ticket.mergedIntoId && <p>Merged into <a className="text-indigo-600" href={`/desk/tickets/${ticket.mergedIntoId}`}>another ticket</a>.</p>}
      {canWrite && open && !!candidates.length && <div className="space-y-1"><label className="block">Merge this duplicate into<select className={inputCls} value={into} onChange={(e) => setInto(e.target.value)}><option value="">Choose a ticket…</option>{candidates.map((t: any) => <option key={t.id} value={t.id}>{t.code} {t.subject}</option>)}</select></label>
        <button className={btn2} disabled={!into} onClick={async () => { if (!confirm('This closes the current ticket. Merge?')) return; setErr(''); try { await post(`/desk/tickets/${ticket.id}/merge`, { intoId: into }); onChange(); } catch (e) { setErr(errMsg(e)); } }}>Merge</button></div>}
      {err && <p role="alert" className="text-red-600">{err}</p>}
    </div>
  );
}

export function DeskOptions({ isAdmin }: { isAdmin: boolean }) {
  const { data, reload } = useList<any>(() => api('/desk/settings'), []);
  const csat = useList<any>(() => api('/desk/reports/csat'), []);
  const [draft, setDraft] = useState<any>(null); const [msg, setMsg] = useState('');
  if (!data) return null;
  const s = draft ?? data; const set = (patch: any) => setDraft({ ...s, ...patch });
  const time = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const minutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));
  const check = (key: string, label: string) => <label className="flex items-center gap-2"><input type="checkbox" disabled={!isAdmin} checked={s[key]} onChange={(e) => set({ [key]: e.target.checked })} />{label}</label>;
  return (
    <section className="space-y-2 text-sm"><h2 className="font-medium">Routing, business hours and ratings</h2>
      {check('autoAssign', 'Assign new tickets to the agent with the fewest open tickets')}
      {check('csatEnabled', 'Email the requester a rating link when a ticket is resolved')}
      {check('businessHoursOnly', 'Count SLA time only during business hours (company holidays excluded)')}
      <div className="flex flex-wrap items-center gap-3">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => <label key={d} className="flex items-center gap-1"><input type="checkbox" disabled={!isAdmin} checked={s.businessDays.includes(i)} onChange={(e) => set({ businessDays: e.target.checked ? [...s.businessDays, i] : s.businessDays.filter((x: number) => x !== i) })} />{d}</label>)}</div>
      <div className="flex gap-2"><label>Opens<input type="time" disabled={!isAdmin} className={inputCls} value={time(s.startMinute)} onChange={(e) => set({ startMinute: minutes(e.target.value) })} /></label><label>Closes<input type="time" disabled={!isAdmin} className={inputCls} value={time(s.endMinute)} onChange={(e) => set({ endMinute: minutes(e.target.value) })} /></label></div>
      {isAdmin && <button className={btn2} onClick={async () => { setMsg(''); try { await api('/desk/settings', { method: 'PUT', body: JSON.stringify(s) }); setDraft(null); reload(); setMsg('Saved.'); } catch (e) { setMsg(errMsg(e)); } }}>Save desk options</button>}
      {msg && <p role="status">{msg}</p>}
      {csat.data && <p className="text-slate-600">Customer ratings: {csat.data.average === null ? 'none yet' : `${csat.data.average} / 5 from ${csat.data.answered} of ${csat.data.sent} requests (${csat.data.satisfiedPct}% satisfied)`}</p>}
    </section>
  );
}
