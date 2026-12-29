'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, card, DataTable, ErrorNote, FormModal, inr, inputCls, Loading, NoAccess, useList, type Field } from '@/components/ui';
import { Section, today, useRun } from '@/components/feature';
import { useMe } from '@/lib/me';

type Form = { title: string; fields: Field[]; submit: (v: Record<string, string>) => Promise<unknown>; initial?: Record<string, string> };
const REGIMES = [{ value: 'IN_GST', label: 'India GST' }, { value: 'VAT', label: 'VAT' }, { value: 'SALES_TAX', label: 'Sales tax' }];

export default function CompanyTax() {
  const me = useMe(); const isAdmin = me.permissions.includes('books.admin');
  const entity = useList<any>(() => api('/books/entity'), []);
  const [search, setSearch] = useState(''); const [codePage, setCodePage] = useState(1); const [ratePage, setRatePage] = useState(1);
  const codes = useList<any>(() => api(`/books/tax-codes?page=${codePage}&q=${encodeURIComponent(search)}`), [codePage, search]);
  const rates = useList<any>(() => api(`/books/exchange-rates?page=${ratePage}`), [ratePage]);
  const [month, setMonth] = useState(today().slice(0, 7));
  const to = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const e = entity.data; const gst = e?.taxRegime === 'IN_GST';
  const summary = useList<any>(() => (e && !gst ? api(`/books/reports/tax-summary?from=${month}-01&to=${to}`) : Promise.resolve(null)), [month, e?.taxRegime]);
  const [form, setForm] = useState<Form | null>(null);
  const reload = () => { entity.reload(); codes.reload(); rates.reload(); summary.reload(); };
  const { run, note } = useRun(reload);
  if (!me.permissions.includes('books.read')) return <NoAccess what="company and tax settings" />;
  if (entity.error) return <ErrorNote>{entity.error}</ErrorNote>;
  if (!e) return <Loading />;

  const editCompany = () => setForm({ title: 'Company and tax system', initial: { name: e.name, country: e.country, taxRegime: e.taxRegime, baseCurrency: e.baseCurrency, ...(gst ? {} : { taxNumber: e.taxNumber ?? '', regionCode: e.regionCode ?? '' }) },
    fields: [{ name: 'name', label: 'Legal name', required: true }, { name: 'country', label: 'Country (2 letters)', required: true }, { name: 'taxRegime', label: 'Tax system', type: 'select', required: true, options: REGIMES },
      { name: 'baseCurrency', label: 'Base currency (3 letters)', required: true }, { name: 'taxNumber', label: 'Tax number (not for India GST)' }, { name: 'regionCode', label: 'State or region (not for India GST)' }],
    submit: (v) => api('/books/entity', { method: 'PUT', body: JSON.stringify({ name: v.name, country: v.country.toUpperCase(), taxRegime: v.taxRegime, baseCurrency: v.baseCurrency.toUpperCase(), taxNumber: v.taxNumber, regionCode: v.regionCode }) }).then(() => window.location.reload()) });
  const addCode = () => setForm({ title: 'New tax code or new rate', initial: { effectiveFrom: today() },
    fields: [{ name: 'code', label: 'Code (capital letters and digits)', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'rate', label: 'Total rate %', type: 'number', required: true },
      { name: 'parts', label: 'Components, one per line as name=rate (optional)', type: 'textarea' }, { name: 'effectiveFrom', label: 'Applies from', type: 'date', required: true }],
    submit: (v) => post('/books/tax-codes', { code: v.code.toUpperCase(), name: v.name, rateBps: Math.round(Number(v.rate) * 100), effectiveFrom: v.effectiveFrom,
      components: (v.parts ?? '').split('\n').filter((x) => x.trim()).map((x) => { const [name, rate] = x.split('='); return { name: name.trim(), rateBps: Math.round(Number(rate) * 100) }; }) }) });
  const addRate = () => setForm({ title: 'Exchange rate', initial: { rateDate: today() },
    fields: [{ name: 'currency', label: 'Currency (3 letters)', required: true }, { name: 'rateDate', label: 'Date', type: 'date', required: true }, { name: 'rate', label: `${e.baseCurrency} per 1 unit`, type: 'number', required: true }, { name: 'source', label: 'Source' }],
    submit: (v) => post('/books/exchange-rates', { currency: v.currency.toUpperCase(), rateDate: v.rateDate, rate: Number(v.rate), source: v.source }) });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Company & tax</h1>
      <p className="text-sm text-faint">The tax calculations here need review by an accountant before they are relied on.</p>
      {note}
      <Section title="Company" action={isAdmin && <button className={btn} onClick={editCompany}>Edit company</button>}>
        <dl className={`grid gap-3 p-4 text-sm md:grid-cols-3 ${card}`}>
          {[['Legal name', e.name], ['Country', e.country], ['Tax system', REGIMES.find((r) => r.value === e.taxRegime)?.label], ['Base currency', e.baseCurrency], [gst ? 'GSTIN' : 'Tax number', e.taxNumber ?? 'Not set'], [gst ? 'State code' : 'Region', e.regionCode ?? 'Not set']].map(([k, v]) => <div key={k as string}><dt className="text-xs text-faint">{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <p className="text-xs text-faint">{e.locked ? 'The tax system and base currency are fixed because documents or journal entries exist.' : 'The tax system and base currency can be changed until the first document or journal entry.'}{gst && ' GSTIN and state are set under Admin, Organization.'}</p>
      </Section>
      {!gst && <Section title="Tax codes" action={isAdmin && <button className={btn} onClick={addCode}>New tax code</button>}>
        <input aria-label="Search tax codes" placeholder="Search tax codes" value={search} onChange={(x) => { setSearch(x.target.value); setCodePage(1); }} className={inputCls + ' max-w-xs'} />
        <DataTable rows={codes.data?.items ?? null} error={codes.error} empty="No tax codes yet. Add one before raising invoices." total={codes.data?.total} page={codePage} pageSize={20} onPage={setCodePage} columns={[
          { header: 'Code', cell: (r: any) => r.code }, { header: 'Name', cell: (r: any) => r.name }, { header: 'Rate', cell: (r: any) => `${r.rateBps / 100}%` },
          { header: 'Components', cell: (r: any) => r.components.map((c: any) => `${c.name} ${c.rateBps / 100}%`).join(', ') }, { header: 'From', cell: (r: any) => r.effectiveFrom.slice(0, 10) }, { header: 'Status', cell: (r: any) => (r.isActive ? 'Active' : 'Off') },
          { header: '', key: 'a', cell: (r: any) => isAdmin && <button className={btn2} onClick={() => run(() => api(`/books/tax-codes/${r.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !r.isActive }) }), r.isActive ? 'Switched off' : 'Switched on')}>{r.isActive ? 'Switch off' : 'Switch on'}</button> },
        ]} />
      </Section>}
      <Section title="Exchange rates" action={isAdmin && <button className={btn} onClick={addRate}>Add rate</button>}>
        <DataTable rows={rates.data?.items ?? null} error={rates.error} empty="No rates stored. A document in another currency then needs its rate typed in." total={rates.data?.total} page={ratePage} pageSize={20} onPage={setRatePage} columns={[
          { header: 'Date', cell: (r: any) => r.rateDate.slice(0, 10) }, { header: 'Currency', cell: (r: any) => r.currency }, { header: `${e.baseCurrency} per unit`, cell: (r: any) => r.rate }, { header: 'Source', cell: (r: any) => r.source },
          { header: '', key: 'a', cell: (r: any) => isAdmin && <button className={btn2} onClick={() => confirm('Delete this rate?') && run(() => api(`/books/exchange-rates/${r.id}`, { method: 'DELETE' }), 'Rate deleted')}>Delete</button> },
        ]} />
      </Section>
      {!gst && <Section title="Tax summary">
        <label className="block text-sm">Month<input type="month" value={month} onChange={(x) => x.target.value && setMonth(x.target.value)} className={inputCls + ' max-w-[12rem]'} /></label>
        <ErrorNote>{summary.error}</ErrorNote>
        {summary.data ? <><p className="text-sm">Tax on sales {inr(summary.data.outputPaise)} · Tax to claim on purchases {inr(summary.data.inputPaise)} · Net <b>{inr(summary.data.netPaise)}</b></p><p className="text-xs text-faint">{summary.data.note}</p></> : !summary.error && <Loading />}
      </Section>}
      {form && <FormModal title={form.title} fields={form.fields} initial={form.initial} onClose={() => setForm(null)} onSubmit={async (v) => { await form.submit(v); reload(); }} />}
    </div>
  );
}
