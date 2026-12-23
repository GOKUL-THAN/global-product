'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api, post } from '@/lib/api';
import { btn, btn2, DataTable, errMsg, inputCls, useList } from '@/components/ui';
import { useMe } from '@/lib/me';

export default function Security() {
  const me = useMe(); const enabled = (me.user as any).mfaEnabled as boolean;
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null); const [qr, setQr] = useState('');
  const [code, setCode] = useState(''); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const sessions = useList(() => api('/auth/sessions'), []);
  useEffect(() => { if (setup) QRCode.toDataURL(setup.otpauthUrl).then(setQr); }, [setup]);
  const run = async (fn: () => Promise<unknown>, ok: string, reload = false) => { setErr(''); setMsg(''); try { await fn(); setMsg(ok); if (reload) setTimeout(() => location.reload(), 800); } catch (e) { setErr(errMsg(e)); } };
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Security</h1>
      {err && <p role="alert" className="text-sm text-red-600">{err}</p>}{msg && <p role="status" className="text-sm text-green-700">{msg}</p>}
      <section className="space-y-3 rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <h2 className="font-medium">Two-factor authentication (authenticator app)</h2>
        <p className="text-sm text-slate-600">Status: <b>{enabled ? 'Enabled' : 'Not enabled'}</b></p>
        {!enabled && !setup && <button className={btn} onClick={() => run(async () => setSetup(await post('/auth/mfa/setup')), 'Scan the QR code, then enter a code to confirm.')}>Set up</button>}
        {!enabled && setup && <div className="space-y-2">
          {qr && <img src={qr} alt="MFA QR code" width={180} height={180} />}
          <p className="text-xs text-slate-600">Can’t scan? Enter this key manually: <code className="select-all rounded bg-slate-100 px-1">{setup.secret}</code></p>
          <div className="flex gap-2"><input aria-label="Authenticator code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} inputMode="numeric" className={inputCls + ' max-w-[8rem]'} />
            <button className={btn} onClick={() => run(() => post('/auth/mfa/enable', { code }), 'Two-factor authentication enabled.', true)}>Enable</button></div></div>}
        {enabled && <div className="flex gap-2"><input aria-label="Authenticator code" placeholder="Code to disable" value={code} onChange={(e) => setCode(e.target.value)} maxLength={6} className={inputCls + ' max-w-[10rem]'} />
          <button className={btn2} onClick={() => run(() => post('/auth/mfa/disable', { code }), 'Two-factor authentication disabled.', true)}>Disable</button></div>}
      </section>
      <section className="space-y-2"><h2 className="font-medium">Active sessions</h2>
        <DataTable rows={sessions.data ?? null} error={sessions.error}
          columns={[{ header: 'Started', cell: (s: any) => new Date(s.createdAt).toLocaleString() }, { header: 'IP', cell: (s: any) => s.ip ?? '—' }, { header: 'Device', cell: (s: any) => (s.userAgent ?? '—').slice(0, 50) },
            { header: '', cell: (s: any) => <button className="text-red-600" onClick={() => run(async () => { await api(`/auth/sessions/${s.id}`, { method: 'DELETE' }); sessions.reload(); }, 'Session revoked')}>Revoke</button> }]} /></section>
    </div>
  );
}
