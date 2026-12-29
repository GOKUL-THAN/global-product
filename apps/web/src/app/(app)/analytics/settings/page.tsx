'use client';
import { useState } from 'react';
import { api, session } from '@/lib/api';
import { btn, btn2, inputCls, useList } from '@/components/ui';
import { Section, useRun } from '@/components/feature';
import { downloadFile } from '@/lib/download';

export default function AnalyticsSettings() {
  const settings = useList<any>(() => api('/analytics/settings'), []);
  const catalog = useList<any>(() => api('/analytics/catalog'), []);
  const [zone, setZone] = useState(''); const [metric, setMetric] = useState('');
  const { run, note } = useRun(settings.reload);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Time zone & PDF export</h1>
      {note}
      <Section title="Reporting time zone">
        <p className="text-sm text-muted">Days and months in trends are cut in: <b>{settings.data?.timeZone ?? '…'}</b>. This is the organization&apos;s time zone, so saving here changes it everywhere.</p>
        <div className="flex flex-wrap gap-2"><input aria-label="Time zone" list="zones" value={zone} onChange={(e) => setZone(e.target.value)} placeholder="Asia/Kolkata" className={inputCls + ' max-w-xs'} />
          <datalist id="zones">{['UTC', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York'].map((z) => <option key={z} value={z} />)}</datalist>
          <button className={btn} disabled={!zone} onClick={() => run(() => api('/analytics/settings', { method: 'PUT', body: JSON.stringify({ timeZone: zone }) }))}>Save</button></div>
      </Section>
      <Section title="Download a metric as PDF">
        <div className="flex flex-wrap gap-2"><select aria-label="Metric" value={metric} onChange={(e) => setMetric(e.target.value)} className={inputCls + ' max-w-xs'}><option value="">Choose a metric…</option>{(catalog.data ?? []).map((m: any) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
          <button className={btn2} disabled={!metric || !session.access} onClick={() => run(() => downloadFile(`/analytics/export.pdf?metric=${metric}`, 'analytics.pdf'), 'Downloaded')}>Download</button></div>
      </Section>
    </div>
  );
}
