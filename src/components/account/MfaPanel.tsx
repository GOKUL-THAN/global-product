'use client';

import { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';

export default function MfaPanel({ enabled }: { enabled: boolean }) {
  const [isEnabled, setIsEnabled] = useState(enabled);
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const post = async (body: Record<string, unknown>) => {
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/account/mfa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || 'Request failed'); return null; }
      return data;
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-slate-900">
        <ShieldCheck className={`h-5 w-5 ${isEnabled ? 'text-emerald-600' : 'text-slate-400'}`} aria-hidden="true" />
        Two-factor authentication is {isEnabled ? 'ON' : 'OFF'} for your account.
      </p>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}

      {!isEnabled && !setup && (
        <button disabled={busy} className="btn-primary" onClick={async () => { const d = await post({ step: 'setup' }); if (d) setSetup(d); }}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}Set up authenticator app
        </button>
      )}

      {!isEnabled && setup && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-4">
          <p>1. In Google Authenticator, Microsoft Authenticator or Authy, add an account with this key:</p>
          <code className="block break-all rounded bg-slate-100 px-3 py-2 font-mono text-base tracking-wider">{setup.secret}</code>
          <p className="text-xs text-slate-500">Or open this link on the device that has the app: <a className="text-blue-700 underline" href={setup.otpauthUrl}>add to authenticator</a></p>
          <p>2. Enter the 6-digit code it shows to confirm:</p>
          <div className="flex gap-2">
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={6} placeholder="123456" className="input-field w-40 tracking-widest" />
            <button disabled={busy || code.length !== 6} className="btn-primary" onClick={async () => { const d = await post({ step: 'enable', code }); if (d) { setIsEnabled(true); setSetup(null); setCode(''); setBackupCodes(d.backupCodes ?? []); } }}>Turn on MFA</button>
          </div>
        </div>
      )}

      {backupCodes.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="font-semibold text-amber-900">Save these one-time backup codes now — they are shown only once.</p>
          <ul className="mt-2 grid grid-cols-2 gap-1 font-mono">{backupCodes.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}

      {isEnabled && (
        <div className="space-y-2 rounded-xl border border-slate-200 p-4">
          <p className="text-slate-600">To turn MFA off, confirm your password and a current code.</p>
          <div className="flex flex-wrap gap-2">
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="input-field w-48" autoComplete="current-password" />
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code" className="input-field w-32 tracking-widest" />
            <button disabled={busy || !password || !code} className="btn-secondary" onClick={async () => { const d = await post({ step: 'disable', code, password }); if (d) { setIsEnabled(false); setCode(''); setPassword(''); setBackupCodes([]); } }}>Turn off MFA</button>
          </div>
        </div>
      )}
    </div>
  );
}
