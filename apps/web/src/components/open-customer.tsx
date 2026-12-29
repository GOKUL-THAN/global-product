'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { errMsg } from '@/components/ui';

/** Opens the shared customer page for a record. Looked up on click, so lists do not ask once per row. */
export function OpenCustomer({ type, id }: { type: string; id: string }) {
  const router = useRouter();
  const [note, setNote] = useState('');
  return (
    <span className="ml-2 inline-block text-sm">
      <button type="button" className="text-accent-text underline" onClick={async () => {
        setNote('');
        try { router.push(`/customers/${(await api(`/customers/by-record?type=${type}&id=${id}`)).id}`); }
        catch (e) { setNote(e instanceof ApiError && e.status === 404 ? 'No customer page for this record' : errMsg(e)); }
      }}>Open customer</button>
      {note && <span role="alert" className="ml-2 text-danger">{note}</span>}
    </span>
  );
}
