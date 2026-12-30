'use client';
import { api, post } from '@/lib/api';
import { FormModal, useList } from '@/components/ui';

/** People, roles and departments something can be shared with, and how to name an existing share. */
export function useShareTargets(canManage: boolean) {
  const { data: people } = useList<any[]>(() => api('/workdrive/people'), []);
  const { data: groups } = useList<any>(() => (canManage ? api('/workdrive/groups') : Promise.resolve(null)), [canManage]);
  const person = (id: string) => people?.find((p) => p.id === id)?.fullName ?? id;
  const who = (s: any) => (s.sharedWithId ? person(s.sharedWithId)
    : s.roleId ? `Role: ${groups?.roles.find((r: any) => r.id === s.roleId)?.name ?? s.roleId}`
    : `Department: ${groups?.departments.find((d: any) => d.id === s.departmentId)?.name ?? s.departmentId}`);
  const options = [
    ...(people ?? []).map((p) => ({ value: `sharedWithId:${p.id}`, label: `${p.fullName} (${p.email})` })),
    ...(groups?.roles ?? []).map((r: any) => ({ value: `roleId:${r.id}`, label: `Everyone with role: ${r.name}` })),
    ...(groups?.departments ?? []).map((d: any) => ({ value: `departmentId:${d.id}`, label: `Department: ${d.name}` })),
  ];
  return { person, who, options };
}

export function ShareModal({ title, target, options, onClose, onDone }: { title: string; target: { fileId?: string; folderId?: string }; options: { value: string; label: string }[]; onClose: () => void; onDone: () => void }) {
  return <FormModal title={title} onClose={onClose}
    onSubmit={async (v) => { const [key, id] = v.with.split(':'); await post('/workdrive/shares', { ...target, [key]: id, role: v.role }); onDone(); }}
    fields={[{ name: 'with', label: 'Share with', type: 'select', required: true, options }, { name: 'role', label: 'Access', type: 'select', options: [{ value: 'VIEWER', label: 'Viewer' }, { value: 'EDITOR', label: 'Editor' }] }]} />;
}
