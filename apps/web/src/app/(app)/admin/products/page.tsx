'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { DataTable, errMsg, useList, Badge, ErrorNote } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Products() {
  const canManage = useMe().permissions.includes('admin.products.manage');
  const { data, error, reload } = useList(() => api('/admin/products'), []); const [msg, setMsg] = useState('');
  return (
    <div className="space-y-4"><h1 className="text-2xl font-semibold">Product activation</h1>
      <ErrorNote>{msg}</ErrorNote>
      <DataTable rows={data ? data.map((p: any) => ({ ...p, id: p.key })) : null} error={error}
        columns={[{ header: 'Product', cell: (p: any) => p.name }, { header: 'Plan', cell: (p: any) => p.plan }, { header: 'Status', cell: (p: any) => <Badge tone={p.status === 'ACTIVE' ? 'success' : 'neutral'}>{p.status}</Badge> }, { header: 'Users', cell: (p: any) => p.users },
          { header: '', cell: (p: any) => canManage && <button className="text-accent-text" onClick={async () => { try { await post(`/admin/products/${p.key}/${p.status === 'ACTIVE' ? 'deactivate' : 'activate'}`); reload(); } catch (e) { setMsg(errMsg(e)); } }}>{p.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</button> }]} /></div>
  );
}
