'use client';
import { useState } from 'react';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, FormModal, useList } from '@/components/ui';
import { csv, Section, useRun } from '@/components/feature';
import { useMe } from '@/lib/me';

export default function MailSettings() {
  const isAdmin = useMe().permissions.includes('mail.admin');
  const rules = useList<any>(() => api('/mail/rules'), []);
  const groups = useList<any>(() => api('/mail/groups'), []);
  const people = useList<any>(() => api('/chat/people').catch(() => []), []);
  const [modal, setModal] = useState<'rule' | 'group' | null>(null);
  const { run, note } = useRun(() => { rules.reload(); groups.reload(); });
  const users = (people.data ?? []).map((p: any) => ({ value: p.id, label: p.fullName }));
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Mail rules & shared addresses</h1>
      {note}
      <Section title="My rules for incoming mail" action={<button className={btn} onClick={() => setModal('rule')}>Add rule</button>}>
        <DataTable rows={rules.data} error={rules.error} empty="No rules" columns={[
          { header: 'When', cell: (r: any) => `${r.field} contains “${r.contains}”` }, { header: 'Then', cell: (r: any) => (r.action === 'LABEL' ? `label ${r.label}` : r.action.toLowerCase()) },
          { header: '', key: 'a', cell: (r: any) => <button className={btn2} onClick={() => run(() => api(`/mail/rules/${r.id}`, { method: 'DELETE' }), 'Removed')}>Delete</button> },
        ]} />
      </Section>
      <Section title="Shared addresses" action={isAdmin && <button className={btn2} onClick={() => setModal('group')}>Add or change</button>}>
        <DataTable rows={groups.data} error={groups.error} empty="No shared addresses" columns={[
          { header: 'Address', cell: (r: any) => r.address }, { header: 'Name', cell: (r: any) => r.name }, { header: 'Members', cell: (r: any) => r.memberIds.map((id: string) => users.find((u: any) => u.value === id)?.label ?? '…').join(', ') },
          { header: '', key: 'a', cell: (r: any) => isAdmin && <button className={btn2} onClick={() => run(() => api(`/mail/groups/${r.id}`, { method: 'DELETE' }), 'Removed')}>Delete</button> },
        ]} />
      </Section>
      {modal === 'rule' && <FormModal title="New rule" onClose={() => setModal(null)} onSubmit={async (v) => { await post('/mail/rules', v); rules.reload(); }}
        fields={[{ name: 'field', label: 'Look in', type: 'select', required: true, options: ['from', 'subject', 'body'].map((x) => ({ value: x, label: x })) }, { name: 'contains', label: 'Contains', required: true }, { name: 'action', label: 'Do', type: 'select', required: true, options: ['LABEL', 'ARCHIVE', 'TRASH', 'STAR', 'READ'].map((x) => ({ value: x, label: x.toLowerCase() })) }, { name: 'label', label: 'Label name', showWhen: { name: 'action', equals: 'LABEL' } }]} />}
      {modal === 'group' && <FormModal title="Shared address" onClose={() => setModal(null)} onSubmit={async (v) => { await post('/mail/groups', { address: v.address, name: v.name, memberIds: csv(v.memberIds) }); groups.reload(); }}
        fields={[{ name: 'address', label: 'Address', type: 'email', required: true }, { name: 'name', label: 'Name', required: true }, { name: 'memberIds', label: 'Members', type: 'multiselect', options: users, required: true }]} />}
    </div>
  );
}
