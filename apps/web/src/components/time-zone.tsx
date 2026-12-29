'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn, card, errMsg, inputCls, ErrorNote } from '@/components/ui';
import { timeZoneOptions } from '@/lib/format';
import { useMe } from '@/lib/me';

/** The person's own zone, or (scope "organization") the zone business dates are cut in. */
export function TimeZoneSetting({ scope }: { scope: 'mine' | 'organization' }) {
  const me = useMe();
  const org = me.organizations.find((o) => o.id === me.organizationId);
  const mine = scope === 'mine';
  const [zone, setZone] = useState((mine ? me.user.timeZone : org?.timeZone) ?? '');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const id = `time-zone-${scope}`;
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      await api(mine ? '/auth/me/preferences' : '/workspace/time-zone', { method: 'PUT', body: JSON.stringify({ timeZone: zone || null }) });
      location.reload(); // every date on screen follows the zone
    } catch (x) { setErr(errMsg(x)); setBusy(false); }
  }
  return (
    <form onSubmit={save} className={`${card} space-y-2 p-4`}>
      <h2 className="font-medium">{mine ? 'My time zone' : 'Organization time zone'}</h2>
      <p id={`${id}-help`} className="text-sm text-muted">{mine
        ? 'Dates and times are shown to you in this zone.'
        : `Decides what counts as today for invoices, attendance, billing and support hours. Now in use: ${me.businessTimeZone}.`}</p>
      <div className="flex flex-wrap gap-2">
        <select aria-label={mine ? 'My time zone' : 'Organization time zone'} aria-describedby={`${id}-help`} value={zone} onChange={(e) => setZone(e.target.value)} className={`${inputCls} max-w-xs`}>
          <option value="">{mine ? 'Same as the organization' : 'Server default'}</option>
          {timeZoneOptions().map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
        <button className={btn} disabled={busy}>{busy ? 'Saving…' : mine ? 'Save my time zone' : 'Save organization time zone'}</button>
      </div>
      <ErrorNote>{err}</ErrorNote>
    </form>
  );
}
