'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, useList, Badge, ErrorNote, card } from '@/components/ui';
import { useMe } from '@/lib/me';
import { TimeZoneSetting } from '@/components/time-zone';
import { formatDateTime } from '@/lib/format';

const EVENTS: Record<string, string> = {
  'auth.login': 'Signed in', 'auth.login_failed': 'Wrong password at sign-in', 'auth.logout': 'Signed out', 'auth.password_changed': 'Password changed',
  'auth.password_change_failed': 'Wrong current password', 'auth.password_reset': 'Password reset by email', 'auth.mfa_enabled': 'Two-factor turned on',
  'auth.mfa_disabled': 'Two-factor turned off', 'auth.refresh_reuse_detected': 'Old session token reused; session ended',
};

export default function Security() {
  const me = useMe(); const enabled = (me.user as any).mfaEnabled as boolean;
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null); const [qr, setQr] = useState('');
  const [code, setCode] = useState(''); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const sessions = useList(() => api('/auth/sessions'), []);
  const activity = useList(() => api('/auth/activity'), []);
  const [busy, setBusy] = useState(false);
  async function changePassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setMsg('');
    const form = e.currentTarget; const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (v.newPassword !== v.confirm) return setErr('The two new passwords do not match');
    setBusy(true);
    try {
      await post('/auth/change-password', { currentPassword: v.currentPassword, newPassword: v.newPassword });
      form.reset(); setMsg('Password changed. Your other sessions were signed out.'); sessions.reload(); activity.reload();
    } catch (x) { setErr(errMsg(x)); } finally { setBusy(false); }
  }
  useEffect(() => { if (setup) QRCode.toDataURL(setup.otpauthUrl).then(setQr); }, [setup]);
  const run = async (fn: () => Promise<unknown>, ok: string, reload = false) => { setErr(''); setMsg(''); try { await fn(); setMsg(ok); if (reload) setTimeout(() => location.reload(), 800); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Security</h1>
      {me.mfaRequired && <p role="alert" className="rounded-md bg-warn-soft p-3 text-sm text-warn">Your organization requires two-factor authentication. Set it up below to use the rest of the suite.</p>}
      <ErrorNote>{err}</ErrorNote>{msg && <p role="status" className="text-sm text-success">{msg}</p>}
      <section className={`${card} space-y-3 p-4`}>
        <h2 className="font-medium">Two-factor authentication (authenticator app)</h2>
        <p className="text-sm text-muted">Status: <Badge tone={enabled ? 'success' : 'warn'}>{enabled ? 'Enabled' : 'Not enabled'}</Badge></p>
        {!enabled && !setup && <button className={btn} onClick={() => run(async () => setSetup(await post('/auth/mfa/setup')), 'Scan the QR code, then enter a code to confirm.')}>Set up</button>}
        {!enabled && setup && <div className="space-y-2">
          {qr && <img src={qr} alt="MFA QR code" width={180} height={180} />}
          <p className="text-xs text-muted">Can’t scan? Enter this key manually: <code className="select-all break-all rounded bg-subtle px-1">{setup.secret}</code></p>
          <div className="flex flex-wrap gap-2"><input aria-label="Authenticator code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} inputMode="numeric" className={inputCls + ' max-w-[8rem]'} />
            <button className={btn} onClick={() => run(() => post('/auth/mfa/enable', { code }), 'Two-factor authentication enabled.', true)}>Enable</button></div></div>}
        {enabled && <div className="flex flex-wrap gap-2"><input aria-label="Authenticator code" placeholder="Code to disable" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} className={inputCls + ' max-w-[10rem]'} />
          <button className={btn2} onClick={() => run(() => post('/auth/mfa/disable', { code }), 'Two-factor authentication disabled.', true)}>Disable</button></div>}
      </section>
      <TimeZoneSetting scope="mine" />
      <form onSubmit={changePassword} className={`${card} space-y-3 p-4`}>
        <h2 className="font-medium">Change password</h2>
        <p className="text-sm text-muted">At least 10 characters with upper case, lower case and a digit. Your other sessions will be signed out.</p>
        {([['currentPassword', 'Current password', 'current-password'], ['newPassword', 'New password', 'new-password'], ['confirm', 'Repeat new password', 'new-password']] as const).map(([name, label, auto]) =>
          <label key={name} className="block max-w-sm text-sm">{label}<input name={name} type="password" autoComplete={auto} required className={inputCls} /></label>)}
        <button className={btn} disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      </form>
      <section className="space-y-2"><h2 className="font-medium">Active sessions</h2>
        <DataTable rows={sessions.data ?? null} error={sessions.error}
          columns={[{ header: 'Started', cell: (s: any) => formatDateTime(s.createdAt) }, { header: 'IP', cell: (s: any) => s.ip ?? '—' }, { header: 'Device', cell: (s: any) => (s.userAgent ?? '—').slice(0, 50) },
            { header: '', cell: (s: any) => <button className="text-danger" onClick={() => run(async () => { await api(`/auth/sessions/${s.id}`, { method: 'DELETE' }); sessions.reload(); }, 'Session revoked')}>Revoke</button> }]} /></section>
      <section className="space-y-2"><h2 className="font-medium">Recent sign-in and security activity</h2>
        <DataTable rows={activity.data ?? null} error={activity.error} empty="Nothing recorded yet"
          columns={[{ header: 'When', cell: (a: any) => formatDateTime(a.createdAt) }, { header: 'Event', cell: (a: any) => EVENTS[a.action] ?? a.action }, { header: 'IP', cell: (a: any) => a.ip ?? '—' }]} /></section>
    </div>
  );
}
