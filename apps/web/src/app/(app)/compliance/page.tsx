'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { downloadFile } from '@/lib/download';
import { useMe } from '@/lib/me';
import { btn, btn2, DataTable, errMsg, FormModal, Kpi, Modal, useList, type Field, Badge, Empty, ErrorNote, Loading, Tabs, card } from '@/components/ui';

const patch = (url: string, body: object) => api(url, { method: 'PATCH', body: JSON.stringify(body) });
const opts = (...values: string[]) => values.map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ') }));
const nice = (v: string) => opts(v)[0].label;
const date = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-IN', { timeZone: 'UTC' }) : '—');
type Run = (fn: () => Promise<unknown>) => Promise<void>;

function Overview() {
  const s = useList<any>(() => api('/compliance/dashboard'), []);
  if (s.error) return <ErrorNote>{s.error}</ErrorNote>;
  const d = s.data;
  if (!d) return <Loading />;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Published policies" value={d.publishedPolicies} />
        <Kpi label="Acknowledgements received" value={d.acknowledgementPct === null ? '—' : `${d.acknowledgementPct}%`} />
        <Kpi label="Open risks" value={d.openRisks} />
        <Kpi label="High risks (score 15+)" value={d.highRisks} />
        <Kpi label="Risks due for review" value={d.risksDueForReview} />
        <Kpi label={`Open incidents (${d.openPersonalDataIncidents} with personal data)`} value={d.openIncidents} />
        <Kpi label="Open privacy requests" value={d.openPrivacyRequests} />
        <Kpi label="Overdue privacy requests" value={d.overduePrivacyRequests} />
      </div>
      <p className="text-xs text-faint">These figures summarise the records kept here. They are not a certification or a legal assessment under the DPDP Act, GDPR, ISO 27001 or SOC 2.</p>
    </div>
  );
}

const policyFields: Field[] = [
  { name: 'title', label: 'Title', required: true },
  { name: 'category', label: 'Category', required: true },
  { name: 'body', label: 'Policy text', type: 'textarea', required: true },
];

function Policies({ manage, run }: { manage: boolean; run: Run }) {
  const s = useList<any[]>(() => api('/compliance/policies'), []);
  const [edit, setEdit] = useState<any>(null); const [history, setHistory] = useState<{ title: string; data: any } | null>(null);
  const act = (fn: () => Promise<unknown>) => run(async () => { await fn(); s.reload(); });
  return (
    <div className="space-y-3">
      {manage && <button className={btn} onClick={() => setEdit({})}>New policy</button>}
      <ErrorNote>{s.error}</ErrorNote>
      {s.data?.length === 0 && <Empty>{manage ? 'No policies yet.' : 'No policies have been published.'}</Empty>}
      {s.data?.map((p) => (
        <article key={p.id} className={`${card} space-y-2 p-4`} aria-label={p.title}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h3 className="font-medium">{p.title}</h3>
              <p className="text-xs text-faint">{p.category} · <Badge tone={p.status === 'PUBLISHED' ? 'success' : p.status === 'DRAFT' ? 'warn' : 'neutral'}>{nice(p.status)}</Badge>{p.version > 0 && ` · version ${p.version}`}{manage && p.status === 'PUBLISHED' && ` · acknowledged by ${p.acknowledgedCount} of ${p.memberCount}`}</p></div>
            <div className="flex flex-wrap gap-2">
              {p.status === 'PUBLISHED' && (p.acknowledged ? <Badge tone="success">✓ You acknowledged this</Badge>
                : <button className={btn} onClick={() => act(() => post(`/compliance/policies/${p.id}/acknowledge`, { version: p.version }))}>I have read this</button>)}
              {manage && p.status !== 'RETIRED' && <>
                {p.status === 'DRAFT' && <button className={btn} onClick={() => act(() => post(`/compliance/policies/${p.id}/publish`))}>Publish</button>}
                <button className={btn2} onClick={() => setEdit(p)}>Edit</button>
                <button className={btn2} onClick={() => confirm(`Retire “${p.title}”? Members will no longer see it.`) && act(() => api(`/compliance/policies/${p.id}`, { method: 'DELETE' }))}>Retire</button></>}
              {manage && p.version > 0 && <button className={btn2} onClick={() => run(async () => setHistory({ title: p.title, data: await api(`/compliance/policies/${p.id}/history`) }))}>History</button>}
            </div>
          </div>
          <details><summary className="cursor-pointer text-sm text-accent-text">Read</summary><p className="mt-2 whitespace-pre-wrap text-sm">{p.body}</p></details>
        </article>))}
      {edit && <FormModal title={edit.id ? 'Edit policy' : 'New policy'} fields={policyFields} initial={edit.id ? { title: edit.title, category: edit.category, body: edit.body } : {}} onClose={() => setEdit(null)}
        onSubmit={async (v) => { await (edit.id ? patch(`/compliance/policies/${edit.id}`, v) : post('/compliance/policies', v)); s.reload(); }} />}
      {history && <Modal title={`History: ${history.title}`} onClose={() => setHistory(null)}>
        <div className="max-h-96 space-y-3 overflow-y-auto text-sm">
          {history.data.versions.map((v: any) => <div key={v.version}><p className="font-medium">Version {v.version}, {date(v.publishedAt)}, by {v.publishedBy ?? '—'}</p>
            <ul className="list-disc pl-5">{history.data.acknowledgements.filter((a: any) => a.version === v.version).map((a: any) => <li key={a.userId}>{a.name ?? 'Former member'}, {new Date(a.at).toLocaleString()}</li>)}</ul>
            <details><summary className="cursor-pointer text-accent-text">Text of version {v.version}</summary><p className="whitespace-pre-wrap">{v.body}</p></details></div>)}
        </div></Modal>}
    </div>
  );
}

const incidentFields: Field[] = [
  { name: 'title', label: 'Title', required: true },
  { name: 'description', label: 'What happened', type: 'textarea', required: true },
  { name: 'category', label: 'Category', type: 'select', required: true, options: opts('SECURITY', 'PRIVACY', 'OPERATIONAL', 'COMPLIANCE') },
  { name: 'severity', label: 'Severity', type: 'select', required: true, options: opts('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') },
  { name: 'personalData', label: 'Personal data involved?', type: 'select', required: true, options: [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }] },
  { name: 'occurredAt', label: 'Date it happened', type: 'date' },
];

function Incidents({ manage }: { manage: boolean }) {
  const s = useList<any[]>(() => api('/compliance/incidents'), []);
  const [adding, setAdding] = useState(false); const [edit, setEdit] = useState<any>(null);
  return (
    <div className="space-y-3">
      <button className={btn} onClick={() => setAdding(true)}>Report an incident</button>
      {!manage && <p className="text-xs text-faint">You see the incidents you reported.</p>}
      <DataTable rows={s.data ?? null} error={s.error} empty="No incidents recorded" columns={[
        { header: 'Incident', cell: (i: any) => <><div className="font-medium">{i.title}</div><div className="text-xs text-faint">{i.description}</div>
          {i.updates.length > 0 && <details className="text-xs"><summary className="cursor-pointer text-accent-text">{i.updates.length} update(s)</summary><ul>{i.updates.map((u: any) => <li key={u.id}>{new Date(u.createdAt).toLocaleString()}, {u.author ?? '—'}: {u.note}</li>)}</ul></details>}</> },
        { header: 'Severity', cell: (i: any) => <Badge tone={i.severity === 'CRITICAL' || i.severity === 'HIGH' ? 'danger' : i.severity === 'MEDIUM' ? 'warn' : 'neutral'}>{nice(i.severity)}</Badge> },
        { header: 'Status', cell: (i: any) => <Badge tone={i.status === 'RESOLVED' ? 'success' : 'warn'}>{nice(i.status)}</Badge> },
        { header: 'Personal data', cell: (i: any) => (i.personalData ? 'Yes' : 'No') },
        { header: 'Happened', cell: (i: any) => date(i.occurredAt) },
        { header: 'Reported by', cell: (i: any) => i.reportedBy ?? '—' },
        { header: '', cell: (i: any) => manage && <button className={btn2} onClick={() => setEdit(i)}>Update</button> },
      ]} />
      {adding && <FormModal title="Report an incident" submitLabel="Report" fields={incidentFields} onClose={() => setAdding(false)}
        onSubmit={async (v) => { await post('/compliance/incidents', { ...v, personalData: v.personalData === 'yes' }); s.reload(); }} />}
      {edit && <FormModal title={`Update: ${edit.title}`} initial={{ status: edit.status, severity: edit.severity }} onClose={() => setEdit(null)} fields={[
        { name: 'status', label: 'Status', type: 'select', required: true, options: opts('OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED') },
        { name: 'severity', label: 'Severity', type: 'select', required: true, options: opts('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') },
        { name: 'note', label: 'Note (required to resolve)', type: 'textarea' },
      ]} onSubmit={async (v) => { await patch(`/compliance/incidents/${edit.id}`, v); s.reload(); }} />}
    </div>
  );
}

const scale = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }));

function Risks({ run }: { run: Run }) {
  const s = useList<any[]>(() => api('/compliance/risks'), []);
  const [edit, setEdit] = useState<any>(null);
  const fields: Field[] = [
    { name: 'title', label: 'Risk', required: true },
    { name: 'category', label: 'Category', required: true },
    { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'likelihood', label: 'Likelihood (1 rare – 5 almost certain)', type: 'select', required: true, options: scale },
    { name: 'impact', label: 'Impact (1 minor – 5 severe)', type: 'select', required: true, options: scale },
    { name: 'treatment', label: 'Treatment', type: 'select', required: true, options: opts('MITIGATE', 'ACCEPT', 'TRANSFER', 'AVOID') },
    { name: 'mitigation', label: 'What is being done', type: 'textarea' },
    { name: 'status', label: 'Status', type: 'select', required: true, options: opts('OPEN', 'MITIGATING', 'CLOSED') },
    { name: 'reviewDate', label: 'Next review', type: 'date' },
  ];
  const initial = !edit?.id ? { treatment: 'MITIGATE', status: 'OPEN' }
    : Object.fromEntries(fields.map((f) => [f.name, f.name === 'reviewDate' ? edit.reviewDate?.slice(0, 10) ?? '' : String(edit[f.name] ?? '')]));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2"><button className={btn} onClick={() => setEdit({})}>Add risk</button>
        <button className={btn2} onClick={() => run(() => downloadFile('/compliance/risks.csv', 'risk-register.csv'))}>Export CSV</button></div>
      <DataTable rows={s.data ?? null} error={s.error} empty="No risks recorded" columns={[
        { header: 'Risk', cell: (r: any) => <><div className="font-medium">{r.title}</div><div className="text-xs text-faint">{r.category}</div></> },
        { header: 'Likelihood × impact', cell: (r: any) => `${r.likelihood} × ${r.impact}` },
        { header: 'Score', cell: (r: any) => <span className={r.score >= 15 ? 'font-semibold text-danger' : ''}>{r.score}{r.score >= 15 ? ' (high)' : ''}</span> },
        { header: 'Treatment', cell: (r: any) => nice(r.treatment) },
        { header: 'Status', cell: (r: any) => <Badge tone={r.status === 'CLOSED' ? 'success' : 'warn'}>{nice(r.status)}</Badge> },
        { header: 'Review', cell: (r: any) => date(r.reviewDate) },
        { header: '', cell: (r: any) => <button className={btn2} onClick={() => setEdit(r)}>Edit</button> },
      ]} />
      {edit && <FormModal title={edit.id ? 'Edit risk' : 'Add risk'} fields={fields} initial={initial as Record<string, string>} onClose={() => setEdit(null)} onSubmit={async (v) => {
        const body = { ...v, likelihood: Number(v.likelihood), impact: Number(v.impact) };
        await (edit.id ? patch(`/compliance/risks/${edit.id}`, body) : post('/compliance/risks', body)); s.reload();
      }} />}
    </div>
  );
}

function Privacy() {
  const s = useList<any[]>(() => api('/compliance/privacy-requests'), []);
  const [adding, setAdding] = useState(false); const [edit, setEdit] = useState<any>(null);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="space-y-3">
      <button className={btn} onClick={() => setAdding(true)}>Record a request</button>
      <p className="text-xs text-faint">This tracks requests and their outcome. Finding, correcting or erasing the person’s data is still done in the product that holds it.</p>
      <DataTable rows={s.data ?? null} error={s.error} empty="No privacy requests" columns={[
        { header: 'Requester', cell: (r: any) => <><div className="font-medium">{r.requesterName}</div><div className="text-xs text-faint">{r.requesterEmail}</div></> },
        { header: 'Type', cell: (r: any) => nice(r.type) },
        { header: 'Received', cell: (r: any) => date(r.receivedOn) },
        { header: 'Due', cell: (r: any) => <span className={!r.closedAt && r.dueDate.slice(0, 10) < today ? 'font-semibold text-danger' : ''}>{date(r.dueDate)}{!r.closedAt && r.dueDate.slice(0, 10) < today && ' (overdue)'}</span> },
        { header: 'Status', cell: (r: any) => <><Badge tone={r.status === 'COMPLETED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'warn'}>{nice(r.status)}</Badge>{r.resolution && <div className="text-xs text-faint">{r.resolution}</div>}</> },
        { header: '', cell: (r: any) => !r.closedAt && <button className={btn2} onClick={() => setEdit(r)}>Update</button> },
      ]} />
      {adding && <FormModal title="Record a privacy request" onClose={() => setAdding(false)} fields={[
        { name: 'type', label: 'Type', type: 'select', required: true, options: opts('ACCESS', 'CORRECTION', 'ERASURE', 'CONSENT_WITHDRAWAL', 'GRIEVANCE') },
        { name: 'requesterName', label: 'Requester name', required: true },
        { name: 'requesterEmail', label: 'Requester email', type: 'email', required: true },
        { name: 'details', label: 'Details', type: 'textarea' },
        { name: 'receivedOn', label: 'Date received', type: 'date' },
        { name: 'dueDate', label: 'Due date (30 days after receipt if empty)', type: 'date' },
      ]} onSubmit={async (v) => { await post('/compliance/privacy-requests', v); s.reload(); }} />}
      {edit && <FormModal title={`Update request: ${edit.requesterName}`} initial={{ status: edit.status, resolution: edit.resolution ?? '' }} onClose={() => setEdit(null)} fields={[
        { name: 'status', label: 'Status', type: 'select', required: true, options: opts('OPEN', 'IN_PROGRESS', 'COMPLETED', 'REJECTED') },
        { name: 'resolution', label: 'Outcome (required to close)', type: 'textarea' },
      ]} onSubmit={async (v) => { await patch(`/compliance/privacy-requests/${edit.id}`, v); s.reload(); }} />}
    </div>
  );
}

export default function Compliance() {
  const me = useMe(); const manage = me.permissions.includes('admin.compliance.manage');
  const tabs = manage ? ['Overview', 'Policies', 'Incidents', 'Risk register', 'Privacy requests'] : ['Policies', 'Incidents'];
  const [tab, setTab] = useState(tabs[0]); const [err, setErr] = useState('');
  const run: Run = async (fn) => { setErr(''); try { await fn(); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Compliance</h1>
      <Tabs label="Compliance sections" tabs={tabs.map((t) => ({ key: t, label: t }))} value={tab} onChange={(t) => { setTab(t); setErr(''); }} />
      <ErrorNote>{err}</ErrorNote>
      {tab === 'Overview' && <Overview />}
      {tab === 'Policies' && <Policies manage={manage} run={run} />}
      {tab === 'Incidents' && <Incidents manage={manage} />}
      {tab === 'Risk register' && <Risks run={run} />}
      {tab === 'Privacy requests' && <Privacy />}
    </div>
  );
}
