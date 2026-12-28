'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { loginErrors, type LoginErrors } from '@/lib/validations';
import { Mail, Lock, Eye, EyeOff, ArrowRight, Loader2 } from 'lucide-react';

/** Only same-site paths are accepted, so "next" cannot send the user elsewhere. */
function safeNextPath(): string {
  const next = new URLSearchParams(window.location.search).get('next');
  return next && /^\/(?![/\\])/.test(next) ? next : '/';
}

export default function AdminLoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<LoginErrors>({});
  const [capsLock, setCapsLock] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const problems = loginErrors({ email, password, ...(mfaRequired ? { mfaCode } : {}) });
    setFieldErrors(problems);
    const first = Object.keys(problems)[0];
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portal: 'admin', email, password, ...(mfaRequired ? { mfaCode } : {}) }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.mfaRequired) setMfaRequired(true);
        setError(data.error || 'Login failed');
        setLoading(false);
        return;
      }

      // Full page load so the portal renders with the new session cookie.
      const next = safeNextPath();
      window.location.assign(next === '/' ? data.redirectTo : next);
    } catch {
      setError('Network error. Please check your connection.');
      setLoading(false);
    }
  };

  return (
    <main className="flex flex-1 items-center justify-center bg-gray-50 p-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image src="/logo-new.png" alt="Global Minds Academy" width={184} height={46} priority />
          <h1 className="mt-6 text-2xl font-display font-bold text-gray-900">Admin Sign In</h1>
          <p className="mt-1 text-sm text-gray-500">Authorised staff only.</p>
        </div>

        {error && (
          <div role="alert" className="bg-danger-50 text-danger-600 px-4 py-3 rounded-xl text-sm mb-6">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">Email or User ID</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                id="email"
                type="text"
                value={email}
                onChange={(e) => {
                    setEmail(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  maxLength={254}
                className="input-field pl-10"
                required
                autoComplete="username"
              />
            </div>
            {fieldErrors.email && <p id="email-error" className="mt-1 text-xs font-medium text-danger-600">{fieldErrors.email}</p>}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="password" className="text-sm font-medium text-gray-700">Password</label>
              <Link href="/forgot-password" className="text-sm text-brand-600 hover:text-brand-700 font-medium">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                    setPassword(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }}
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                  onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
                  maxLength={128}
                className="input-field pl-10 pr-10"
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {fieldErrors.password && <p id="password-error" className="mt-1 text-xs font-medium text-danger-600">{fieldErrors.password}</p>}
            {capsLock && <p className="mt-1 text-xs font-medium text-amber-700">Caps Lock is on</p>}
          </div>

          {mfaRequired && (
            <div>
              <label htmlFor="mfaCode" className="text-sm font-medium text-gray-700">Authenticator code</label>
              <input
                id="mfaCode"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={mfaCode}
                onChange={(e) => {
                  setMfaCode(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, mfaCode: undefined }));
                }}
                aria-invalid={Boolean(fieldErrors.mfaCode)}
                maxLength={20}
                className="input-field mt-1 tracking-widest"
                placeholder="6-digit code or backup code"
                required
              />
              {fieldErrors.mfaCode && <p id="mfaCode-error" className="mt-1 text-xs font-medium text-danger-600">{fieldErrors.mfaCode}</p>}
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary w-full btn-lg">
            {loading ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <>
                Sign In
                <ArrowRight className="w-5 h-5" />
              </>
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
