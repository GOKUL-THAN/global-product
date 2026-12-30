'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, useList, type Field } from '@/components/ui';
import { Section, useRun, WhenReady } from '@/components/feature';

type Form = { title: string; fields: Field[]; submit: (v: Record<string, string>) => Promise<unknown>; initial?: Record<string, string> };

export default function Journeys() {
  const [form, setForm] = useState<Form | null>(null);
  const journeys = useList<any>(() => api('/marketing/journeys'), []);
  const pages = useList<any>(() => api('/marketing/pages'), []);
  const segments = useList<any>(() => api('/campaigns/segments'), []);
  const forms = useList<any>(() => api('/forms').catch(() => []), []);
  const reload = () => { journeys.reload(); pages.reload(); };
  const { run, note } = useRun(reload);
  const list = (d: any) => (Array.isArray(d) ? d : d?.items ?? []);
  const pageFields: Field[] = [{ name: 'slug', label: 'Address (/p/…)', required: true }, { name: 'title', label: 'Title', required: true }, { name: 'headline', label: 'Headline', required: true }, { name: 'body', label: 'Text', type: 'textarea', required: true },
    { name: 'formId', label: 'Form to link', type: 'select', options: list(forms.data).map((f: any) => ({ value: f.id, label: f.name })) }, { name: 'buttonLabel', label: 'Button label' }, { name: 'published', label: 'Published', type: 'select', required: true, options: [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }] }];
  const pageBody = (v: Record<string, string>) => ({ ...v, published: v.published === 'yes' });
  return (
    <WhenReady lists={[segments, forms]}>
      <h1 className="text-2xl font-semibold">Journeys & landing pages</h1>
      {note}
      <Section title="Email journeys" action={<button className={btn} onClick={() => setForm({ title: 'New journey', fields: [{ name: 'name', label: 'Name', required: true }, { name: 'segmentId', label: 'Segment', type: 'select', required: true, options: list(segments.data).map((s: any) => ({ value: s.id, label: s.name })) }, { name: 'steps', label: 'One email per line: days to wait | subject | message ({{firstName}} works)', type: 'textarea', required: true }], submit: (v) => post('/marketing/journeys', { name: v.name, segmentId: v.segmentId, steps: v.steps.split('\n').filter((l) => l.trim()).map((l) => { const [d, subject, ...rest] = l.split('|'); return { delayDays: Number(d), subject: (subject ?? '').trim(), body: rest.join('|').trim() }; }) }) })}>New journey</button>}>
        <DataTable rows={journeys.data} error={journeys.error} empty="No journeys" columns={[
          { header: 'Name', cell: (r: any) => r.name }, { header: 'Steps', cell: (r: any) => r.steps.map((s: any) => `day +${s.delayDays}: ${s.subject}`).join(' → ') }, { header: 'Status', cell: (r: any) => r.status }, { header: 'People', cell: (r: any) => Object.entries(r.members).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(', ') },
          { header: '', key: 'a', cell: (r: any) => <span className="space-x-2"><button className={btn2} onClick={() => run(() => api(`/marketing/journeys/${r.id}`, { method: 'PATCH', body: JSON.stringify({ status: r.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' }) }))}>{r.status === 'ACTIVE' ? 'Pause' : 'Start'}</button>
            {r.status !== 'ACTIVE' && <button className={btn2} onClick={() => run(() => api(`/marketing/journeys/${r.id}`, { method: 'DELETE' }), 'Deleted')}>Delete</button>}</span> },
        ]} />
      </Section>
      <Section title="Landing pages" action={<button className={btn2} onClick={() => setForm({ title: 'New page', fields: pageFields, initial: { published: 'no' }, submit: (v) => post('/marketing/pages', pageBody(v)) })}>New page</button>}>
        <DataTable rows={pages.data} error={pages.error} empty="No pages" columns={[
          { header: 'Title', cell: (r: any) => r.title }, { header: 'Address', cell: (r: any) => (r.published ? <a className="text-accent-text" href={`/p/${r.slug}`} target="_blank">/p/{r.slug}</a> : `/p/${r.slug}`) }, { header: 'Views', cell: (r: any) => r.views }, { header: 'Published', cell: (r: any) => (r.published ? 'Yes' : 'No') },
          { header: '', key: 'a', cell: (r: any) => <span className="space-x-2"><button className={btn2} onClick={() => setForm({ title: 'Edit page', fields: pageFields, initial: { slug: r.slug, title: r.title, headline: r.headline, body: r.body, formId: r.formId ?? '', buttonLabel: r.buttonLabel ?? '', published: r.published ? 'yes' : 'no' }, submit: (v) => api(`/marketing/pages/${r.id}`, { method: 'PATCH', body: JSON.stringify(pageBody(v)) }) })}>Edit</button>
            <button className={btn2} onClick={() => run(() => api(`/marketing/pages/${r.id}`, { method: 'DELETE' }), 'Deleted')}>Delete</button></span> },
        ]} />
      </Section>
      {form && <FormModal title={form.title} fields={form.fields} initial={form.initial} onClose={() => setForm(null)} onSubmit={async (v) => { await form.submit(v); reload(); }} />}
    </WhenReady>
  );
}
