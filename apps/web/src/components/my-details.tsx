'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { btn2, FormModal, useList, card } from '@/components/ui';

/** The contact details employees keep up to date themselves. */
export function MyDetails() {
  const { data: me, reload } = useList<any>(() => api('/people/me'), []); const [editing, setEditing] = useState(false);
  if (!me) return null;
  return (
    <section className={`${card} break-words p-4 text-sm`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">My contact details</h2><button className={btn2} onClick={() => setEditing(true)}>Edit</button></div>
      <p>Work phone: {me.phone || '—'} · Personal phone: {me.personalPhone || '—'}</p><p>Address: {me.address || '—'}</p>
      {editing && <FormModal title="My contact details" onClose={() => setEditing(false)} initial={{ phone: me.phone ?? '', personalPhone: me.personalPhone ?? '', address: me.address ?? '' }}
        fields={[{ name: 'phone', label: 'Work phone' }, { name: 'personalPhone', label: 'Personal phone' }, { name: 'address', label: 'Address', type: 'textarea' }]}
        onSubmit={async (v) => { await api('/people/me', { method: 'PATCH', body: JSON.stringify({ phone: v.phone ?? '', personalPhone: v.personalPhone ?? '', address: v.address ?? '' }) }); reload(); }} />}
    </section>
  );
}
