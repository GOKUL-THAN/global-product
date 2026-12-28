'use client';

import { T } from '@/components/site/SiteText';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { isLoginPortal, LOGIN_PORTALS, type LoginPortal } from '@/lib/rbac';
import { isAdminAllowedOnHost } from '@/lib/adminHost';
import { loginErrors, type LoginErrors } from '@/lib/validations';
import { Mail, Lock, Eye, EyeOff, ArrowRight, Loader2, CheckCircle } from 'lucide-react';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const verified = searchParams.get('verified');
  const reset = searchParams.get('reset');
  const closed = searchParams.get('closed');

  // A link such as /login?next=/parent/fees opens on the matching tab.
  const hinted = searchParams.get('role') ?? searchParams.get('next')?.split('/')[1];
  const [portal, setPortal] = useState<LoginPortal>(isLoginPortal(hinted) ? hinted : 'student');
  const [showAdminLink, setShowAdminLink] = useState(false);
  useEffect(() => setShowAdminLink(isAdminAllowedOnHost(window.location.host)), []);
  const [email, setEmail] = useState('');
  const [remember, setRemember] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<LoginErrors>({});
  const [capsLock, setCapsLock] = useState(false);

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
        body: JSON.stringify({ portal, email, password, remember, ...(mfaRequired ? { mfaCode } : {}) }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.mfaRequired) setMfaRequired(true);
        setError(data.error || 'Login failed');
        return;
      }

      const next = searchParams.get('next');
      const safeNext = next && /^\/(?![/\\])/.test(next) ? next : null;
      let target = '/student/dashboard';
      if (data.user.role === 'STUDENT') {
        target = safeNext?.startsWith('/student/') ? safeNext : '/student/dashboard';
      } else if (data.user.role === 'PARENT') {
        target = safeNext?.startsWith('/parent/') ? safeNext : '/parent/dashboard';
      } else if (['TEACHER', 'MENTOR'].includes(data.user.role)) {
        target = safeNext?.startsWith('/teacher/') ? safeNext : '/teacher/dashboard';
      } else if (data.redirectTo) {
        target = safeNext?.startsWith('/admin') ? safeNext : data.redirectTo;
      } else {
        target = '/admin';
      }
      window.location.assign(target);
      return;
    } catch {
      setError('Network error. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      {/* Left Panel - Brand */}
      <div className="auth-visual hidden lg:flex lg:w-1/2 bg-gradient-to-br from-slate-50 via-teal-50/50 to-emerald-50/50 border-r border-slate-200 relative items-center justify-center p-12">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(26,107,90,0.06),transparent_60%)] pointer-events-none" />
        <div className="relative z-10 text-center max-w-md">
          <Link href="/" className="inline-flex items-center gap-3.5 mb-8">
            <Image src="/logo-new.png" alt="Global Minds Academy" width={224} height={56} priority className="shrink-0" />
            <div className="text-left">
              <span className="font-display font-black text-2xl text-brand-800 block"><T>GLOBAL MINDS</T></span>
              <span className="text-[10px] uppercase tracking-widest text-accent-600 font-bold"><T>BUILD SKILLS | OWN THE FUTURE</T></span>
            </div>
          </Link>
          <h1 className="text-3xl font-display font-black text-slate-900 mb-4">
            <T>Welcome back to your learning workspace</T>
          </h1>
          <p className="text-slate-600 font-medium leading-relaxed">
            <T>Sign in to access your Student Portal, Parent Dashboard, Faculty Workspace, or Administration Panel.</T>
          </p>
        </div>
      </div>

      {/* Right Panel - Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12 bg-gray-50">
        <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-7 shadow-[0_24px_70px_-32px_rgba(5,12,38,0.38)] sm:p-9">
          <Link href="/" className="lg:hidden flex items-center gap-2.5 mb-8">
            <Image src="/logo-new.png" alt="Global Minds Academy" width={160} height={40} priority className="shrink-0" />
            <div className="text-left">
              <span className="font-display font-black text-base text-brand-800 block"><T>GLOBAL MINDS</T></span>
              <span className="text-[9px] uppercase tracking-widest text-accent-600 font-bold"><T>BUILD SKILLS | OWN THE FUTURE</T></span>
            </div>
          </Link>

          <h2 className="text-2xl font-display font-bold text-gray-900 mb-2"><T>Sign in to your account</T></h2>
          <p className="text-gray-500 mb-8"><T>Choose who you are, then enter your own email and password.</T></p>

          {closed === '1' && (
            <div role="status" className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <T>New registrations are closed. Please contact the academy.</T>
            </div>
          )}

          {verified === '1' && (
            <div className="flex items-center gap-2 bg-success-50 text-success-700 px-4 py-3 rounded-xl text-sm mb-6">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <T>Email verified successfully! You can now sign in.</T>
            </div>
          )}

          {reset === '1' && (
            <div className="flex items-center gap-2 bg-success-50 text-success-700 px-4 py-3 rounded-xl text-sm mb-6">
              <CheckCircle className="w-4 h-4 shrink-0" />
              <T>Password reset successfully. Please sign in with your new password.</T>
            </div>
          )}

          {error && (
            <div role="alert" className="bg-danger-50 text-danger-600 px-4 py-3 rounded-xl text-sm mb-6">
              <T>{error}</T>
            </div>
          )}

          <div role="group" aria-label="Who is signing in" className="mb-6 grid grid-cols-3 gap-2 rounded-2xl bg-slate-100 p-1.5">
            {(Object.keys(LOGIN_PORTALS) as LoginPortal[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={portal === key}
                onClick={() => {
                  setPortal(key);
                  setError('');
                  setEmail('');
                  setPassword('');
                  setFieldErrors({});
                  setMfaRequired(false);
                  setMfaCode('');
                }}
                className={`rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                  portal === key ? 'bg-white text-brand-700 shadow' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <T>{LOGIN_PORTALS[key].label}</T>
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1"><T>Email or User ID</T></label>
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
                  placeholder="you@example.com"
                  name={`${portal}-email`}
                  required
                  autoComplete="username"
                />
              </div>
              {fieldErrors.email && <p id="email-error" className="mt-1 text-xs font-medium text-danger-600"><T>{fieldErrors.email}</T></p>}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="password" className="text-sm font-medium text-gray-700"><T>Password</T></label>
                <Link href="/forgot-password" className="text-sm text-brand-600 hover:text-brand-700 font-medium">
                  <T>Forgot password?</T>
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
                  placeholder="Enter your password"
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
              {fieldErrors.password && <p id="password-error" className="mt-1 text-xs font-medium text-danger-600"><T>{fieldErrors.password}</T></p>}
              {capsLock && <p className="mt-1 text-xs font-medium text-amber-700"><T>Caps Lock is on</T></p>}
            </div>

            {mfaRequired && (
              <div>
                <label htmlFor="mfaCode" className="block text-sm font-medium text-gray-700 mb-1"><T>Authenticator code</T></label>
                <input id="mfaCode" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} inputMode="numeric" maxLength={20} autoComplete="one-time-code" className="input-field tracking-widest" />
                {fieldErrors.mfaCode && <p className="mt-1 text-xs font-medium text-danger-600"><T>{fieldErrors.mfaCode}</T></p>}
              </div>
            )}

            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              <T>Remember me on this device for 7 days</T>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full btn-lg"
            >
              {loading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <T>Sign In</T>
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          </form>

          {showAdminLink && (
            <p className="mt-6 text-center text-sm text-gray-600">
              <Link href="/admin-login" className="font-semibold text-brand-600 hover:text-brand-700">
                <T>Administrator sign in</T>
              </Link>
            </p>
          )}

          <p className="mt-6 text-center text-sm text-gray-600">
            <T>New student, parent or teacher? The academy creates your account.</T>{' '}
            <Link href="/contact" className="font-semibold text-brand-600 hover:text-brand-700">
              <T>Contact us</T>
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-gray-50" />}>
      <LoginForm />
    </Suspense>
  );
}
