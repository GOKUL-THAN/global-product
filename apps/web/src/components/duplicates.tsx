'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn2, errMsg, Modal } from '@/components/ui';
import { useMe } from '@/lib/me';

/** Lists records that share an email or phone, so a person can decide which to keep. */
export function Duplicates({ entity }: { entity: 'leads' | 'contacts' }) {
  const [groups, setGroups] = useState<any[] | null>(null); const [err, setErr] = useState(''); const canMerge = useMe().permissions.includes('crm.write');
  const keep = async (id: string, others: string[]) => {
    if (!confirm('Keep this record and merge the others into it? The others are removed.')) return;
    setErr('');
    try { for (const mergeId of others) await post(`/crm/${entity}/merge`, { keepId: id, mergeId }); } catch (e) { setErr(errMsg(e)); }
    try { setGroups(await api(`/crm/${entity}/duplicates`)); } catch (e) { setErr(errMsg(e)); }
  };
  return (
    <>
      <button className={btn2} onClick={async () => { setErr(''); try { setGroups(await api(`/crm/${entity}/duplicates`)); } catch (e) { setErr(errMsg(e)); } }}>Find duplicates</button>
      {err && <span role="alert" className="text-sm text-red-600">{err}</span>}
      {groups && <Modal title={`Possible duplicate ${entity}`} onClose={() => setGroups(null)}>
        {!groups.length ? <p className="text-sm">No two {entity} share an email or phone number.</p> : <ul className="space-y-3 text-sm">{groups.map((g) => <li key={`${g.by}${g.value}`}>
          <p className="text-slate-500">Same {g.by}: {g.value}</p>
          <ul>{g.records.map((r: any) => <li key={r.id} className="flex justify-between gap-3"><Link className="text-indigo-600" href={`/crm/${entity}/${r.id}`}>{r.firstName} {r.lastName}</Link>{canMerge && <button className="text-indigo-600" onClick={() => keep(r.id, g.records.filter((x: any) => x.id !== r.id).map((x: any) => x.id))}>Keep this one</button>}</li>)}</ul></li>)}</ul>}
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      </Modal>}
    </>
  );
}
