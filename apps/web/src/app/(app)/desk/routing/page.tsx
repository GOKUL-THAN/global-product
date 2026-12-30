'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, useList, type Field } from '@/components/ui';
import { csv, Section, useRun, WhenReady } from '@/components/feature';
import { useMe } from '@/lib/me';

type Form = { title: string; fields: Field[]; submit: (v: Record<string, string>) => Promise<unknown> };
const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((x) => ({ value: x, label: x }));

export default function Routing() {
  const me = useMe(); const isAdmin = me.permissions.includes('desk.admin');
  const [form, setForm] = useState<Form | null>(null);
  const teams = useList<any>(() => api('/desk/teams'), []);
  const rules = useList<any>(() => api('/desk/escalation-rules'), []);
  const forms = useList<any>(() => api('/desk/forms'), []);
  const tickets = useList<any>(() => api('/desk/tickets?pageSize=100'), []);
  const people = useList<any>(() => api('/chat/people').catch(() => api('/admin/users').catch(() => [])), []);
  const reload = () => { teams.reload(); rules.reload(); forms.reload(); tickets.reload(); };
  const { run, note } = useRun(reload);
  const users = (Array.isArray(people.data) ? people.data : people.data?.items ?? []).map((p: any) => ({ value: p.id, label: p.fullName }));
  const teamOpts = (teams.data?.items ?? []).map((t: any) => ({ value: t.id, label: t.name }));
  const ticketOpts = (tickets.data?.items ?? []).map((t: any) => ({ value: t.id, label: `${t.code} ${t.subject}` }));
  const del = (path: string) => () => run(() => api(path, { method: 'DELETE' }), 'Removed');

  return (
    <WhenReady lists={[people, teams, tickets]}>
      <h1 className="text-2xl font-semibold">Teams, escalation & ticket forms</h1>
      {note}
      <Section title="Teams" action={isAdmin && <button className={btn} onClick={() => setForm({ title: 'New team', fields: [{ name: 'name', label: 'Name', required: true }, { name: 'memberIds', label: 'Members', type: 'multiselect', options: users }, { name: 'categories', label: 'Ticket categories it handles (comma separated)' }], submit: (v) => post('/desk/teams', { name: v.name, memberIds: csv(v.memberIds), categories: csv(v.categories) }) })}>Add team</button>}>
        <DataTable rows={teams.data?.items ?? null} error={teams.error} empty="No teams" columns={[
          { header: 'Team', cell: (r: any) => r.name }, { header: 'Members', cell: (r: any) => r.memberIds.map((id: string) => users.find((u: any) => u.value === id)?.label ?? '…').join(', ') }, { header: 'Categories', cell: (r: any) => r.categories.join(', ') },
          { header: '', key: 'a', cell: (r: any) => isAdmin && <button className={btn2} onClick={del(`/desk/teams/${r.id}`)}>Delete</button> },
        ]} />
      </Section>
      <Section title="Escalation rules" action={isAdmin && <button className={btn2} onClick={() => setForm({ title: 'New rule', fields: [{ name: 'name', label: 'Name', required: true }, { name: 'trigger', label: 'When', type: 'select', required: true, options: [{ value: 'FIRST_RESPONSE_OVERDUE', label: 'First response is overdue' }, { value: 'RESOLUTION_OVERDUE', label: 'Resolution is overdue' }, { value: 'OPEN_HOURS', label: 'Open for a number of hours' }] }, { name: 'hours', label: 'Hours (for “open for”)', type: 'number' }, { name: 'whenPriority', label: 'Only for priority', type: 'select', options: PRIORITIES }, { name: 'setPriority', label: 'Raise priority to', type: 'select', options: PRIORITIES }, { name: 'teamId', label: 'Move to team', type: 'select', options: teamOpts }, { name: 'notifyUserId', label: 'Notify', type: 'select', options: users }], submit: (v) => post('/desk/escalation-rules', { ...v, hours: v.hours ? Number(v.hours) : undefined }) })}>Add rule</button>}>
        <DataTable rows={rules.data?.items ?? null} error={rules.error} empty="No rules" columns={[
          { header: 'Rule', cell: (r: any) => r.name }, { header: 'When', cell: (r: any) => `${r.trigger.replaceAll('_', ' ').toLowerCase()}${r.hours ? ` (${r.hours} h)` : ''}` }, { header: 'Then', cell: (r: any) => [r.setPriority && `priority ${r.setPriority}`, r.teamId && 'move team', r.notifyUserId && 'notify'].filter(Boolean).join(', ') },
          { header: '', key: 'a', cell: (r: any) => isAdmin && <button className={btn2} onClick={del(`/desk/escalation-rules/${r.id}`)}>Delete</button> },
        ]} />
      </Section>
      <Section title="Ticket forms" action={isAdmin && <button className={btn2} onClick={() => setForm({ title: 'New ticket form', fields: [{ name: 'name', label: 'Name', required: true }, { name: 'fields', label: 'One field per line: Label | text, number, date, checkbox or select | choice1; choice2', type: 'textarea', required: true }], submit: (v) => post('/desk/forms', { name: v.name, fields: v.fields.split('\n').filter((l) => l.trim()).map((line, i) => { const [label, type, options] = line.split('|').map((s) => s.trim()); return { key: `f${i + 1}`, label, type: type || 'text', options: options ? options.split(';').map((s) => s.trim()).filter(Boolean) : undefined }; }) }) })}>Add form</button>}>
        <DataTable rows={forms.data?.items ?? null} error={forms.error} empty="No forms" columns={[
          { header: 'Form', cell: (r: any) => r.name }, { header: 'Fields', cell: (r: any) => r.fields.map((f: any) => f.label).join(', ') },
          { header: '', key: 'a', cell: (r: any) => <span className="space-x-2">
            <button className={btn2} onClick={() => setForm({ title: `Fill: ${r.name}`, fields: [{ name: '_ticket', label: 'Ticket', type: 'select', required: true, options: ticketOpts }, ...r.fields.map((f: any) => ({ name: f.key, label: f.label, required: f.required, type: f.type === 'checkbox' ? 'select' : f.type, options: f.type === 'checkbox' ? [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }] : f.options?.map((o: string) => ({ value: o, label: o })) }))], submit: (v) => { const { _ticket, ...rest } = v; const values = Object.fromEntries(Object.entries(rest).map(([k, x]) => { const t = r.fields.find((f: any) => f.key === k)?.type; return [k, t === 'number' ? Number(x) : t === 'checkbox' ? x === 'true' : x]; })); return api(`/desk/tickets/${_ticket}/form`, { method: 'PUT', body: JSON.stringify({ formId: r.id, values }) }); } })}>Fill for a ticket</button>
            {isAdmin && <button className={btn2} onClick={del(`/desk/forms/${r.id}`)}>Delete</button>}
          </span> },
        ]} />
      </Section>
      <Section title="Move a ticket to a team"><button className={btn2} onClick={() => setForm({ title: 'Assign team', fields: [{ name: 'ticket', label: 'Ticket', type: 'select', required: true, options: ticketOpts }, { name: 'team', label: 'Team', type: 'select', required: true, options: teamOpts }], submit: (v) => post(`/desk/tickets/${v.ticket}/team/${v.team}`) })}>Choose ticket and team</button></Section>
      {form && <FormModal title={form.title} fields={form.fields} onClose={() => setForm(null)} onSubmit={async (v) => { await form.submit(v); reload(); }} />}
    </WhenReady>
  );
}
