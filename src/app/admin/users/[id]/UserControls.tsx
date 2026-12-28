'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

type Props = {
  userId: string;
  isSelf: boolean;
  canDelete: boolean;
  canChangeRole: boolean;
  canResetMfa: boolean;
  isLocked: boolean;
  hasStudent: boolean;
  hasTeacher: boolean;
  initial: Record<string, string | boolean>;
  role: string;
  status: string;
};

const ROLES = ['STUDENT', 'PARENT', 'TEACHER', 'MENTOR', 'ADMISSION_COUNSELLOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'];
const STATUSES = ['ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'DEACTIVATED'];

export default function UserControls(p: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [form, setForm] = useState(p.initial);
  const [role, setRole] = useState(p.role);
  const [status, setStatus] = useState(p.status);
  const [link, setLink] = useState('');
  const [child, setChild] = useState('');

  const newLink = async () => {
    setBusy(true); setMessage(null); setLink('');
    try {
      const res = await fetch(`/api/admin/users/${p.userId}/actions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reset_link' }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setLink(data.setupUrl);
      else setMessage({ ok: false, text: data.error || 'Request failed' });
    } finally { setBusy(false); }
  };

  const call = async (url: string, method: string, body?: unknown, okText = 'Saved') => {
    setBusy(true); setMessage(null);
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage({ ok: false, text: data.error || 'Request failed' }); return false; }
      setMessage({ ok: true, text: okText }); router.refresh(); return true;
    } finally { setBusy(false); }
  };

  const text = (key: string, label: string) => (
    <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">{label}</span>
      <input className="input-field" value={String(form[key] ?? '')} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>
  );

  const save = () => {
    const split = (v: unknown) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    return call(`/api/admin/users/${p.userId}`, 'PATCH', {
      firstName: form.firstName, lastName: form.lastName, email: form.email, phone: form.phone || null,
      ...(p.hasStudent ? { student: { school: form.school || null, city: form.city || null, guardianName: form.guardianName || null, guardianPhone: form.guardianPhone || null } } : {}),
      ...(p.hasTeacher ? { teacher: { qualification: form.qualification || null, experience: form.experience || null, subjects: split(form.subjects), specializations: split(form.specializations), isVerified: Boolean(form.isVerified) } } : {}),
    });
  };

  return (
    <div className="space-y-5">
      {message && <div role="status" className={`rounded-xl px-4 py-2 text-sm ${message.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{message.text}</div>}

      <div className="grid gap-3 sm:grid-cols-2">
        {text('firstName', 'First name')}{text('lastName', 'Last name')}
        {text('email', 'Email')}{text('phone', 'Phone')}
        {p.hasStudent && <>{text('school', 'School')}{text('city', 'City')}{text('guardianName', 'Guardian name')}{text('guardianPhone', 'Guardian phone')}</>}
        {p.hasTeacher && <>{text('qualification', 'Qualification')}{text('experience', 'Experience')}{text('subjects', 'Subjects (comma separated)')}{text('specializations', 'Specialisations (comma separated)')}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.isVerified)} onChange={(e) => setForm({ ...form, isVerified: e.target.checked })} />Verified teacher</label></>}
      </div>
      <button disabled={busy} onClick={save} className="btn-primary">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save changes</button>

      <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
        <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">Account status</span>
          <select disabled={busy || p.isSelf} className="input-field" value={status} onChange={(e) => { setStatus(e.target.value); call(`/api/admin/users/${p.userId}`, 'PATCH', { status: e.target.value }, 'Status updated'); }}>
            {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
          </select></label>
        {p.canChangeRole && (
          <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">Role &amp; permissions</span>
            <select disabled={busy || p.isSelf} className="input-field" value={role} onChange={(e) => { setRole(e.target.value); call(`/api/admin/users/${p.userId}`, 'PATCH', { role: e.target.value }, 'Role updated'); }}>
              {ROLES.map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
            </select></label>
        )}
      </div>

      {p.role === 'PARENT' && (
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <input aria-label="Student email or user ID" value={child} onChange={(e) => setChild(e.target.value)} placeholder="Student email or user ID" className="input-field max-w-xs" />
          <button disabled={busy || !child.trim()} className="btn-secondary" onClick={async () => { if (await call(`/api/admin/users/${p.userId}/actions`, 'POST', { action: 'link_student', student: child }, 'Child linked')) setChild(''); }}>Link child</button>
        </div>
      )}

      {link && (
        <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">Send this one-time password link privately. It expires in 24 hours.</span>
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="input-field text-xs" /></label>
      )}

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        <button disabled={busy} className="btn-secondary" onClick={newLink}>New password link</button>
        {p.isLocked && <button disabled={busy} className="btn-secondary" onClick={() => call(`/api/admin/users/${p.userId}/actions`, 'POST', { action: 'unlock' }, 'Account unlocked')}>Unlock account</button>}
        <button disabled={busy} className="btn-secondary" onClick={() => confirm('Sign this user out of every device?') && call(`/api/admin/users/${p.userId}/actions`, 'POST', { action: 'revoke_sessions' }, 'All sessions revoked')}>Sign out everywhere</button>
        {p.canResetMfa && <button disabled={busy} className="btn-secondary" onClick={() => confirm('Reset MFA for this admin? They will need to enrol again.') && call(`/api/admin/users/${p.userId}/actions`, 'POST', { action: 'reset_mfa' }, 'MFA reset')}>Reset MFA</button>}
        {p.canDelete && !p.isSelf && (
          <button disabled={busy} className="ml-auto rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
            onClick={async () => { if (confirm('Permanently delete this account? This cannot be undone. Deactivating is safer if the user has records.')) { if (await call(`/api/admin/users/${p.userId}`, 'DELETE', undefined, 'Account deleted')) router.push('/users'); } }}>
            Delete account
          </button>
        )}
      </div>
    </div>
  );
}
