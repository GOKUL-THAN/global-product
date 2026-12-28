import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { hasPermission } from '@/lib/rbac';
import prisma from '@/lib/db';
import { getSecurityAlerts } from '@/lib/adminAnalytics';
import SessionsPanel from '@/components/account/SessionsPanel';
import MfaPanel from '@/components/account/MfaPanel';
import UnlockButton from './UnlockButton';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Security & Alerts — Admin', robots: { index: false, follow: false } };

const fmt = (d: Date) => d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card p-5"><h2 className="mb-3 font-display font-bold text-slate-900">{title}</h2>{children}</section>;
}

export default async function SecurityPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const canMonitor = hasPermission(user.role, 'security:manage');
  const [alerts, notifications, mySessions] = await Promise.all([
    canMonitor ? getSecurityAlerts(7).catch(() => null) : Promise.resolve(null),
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 15 }).catch(() => []),
    prisma.session.findMany({ where: { userId: user.id, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' }, take: 10, select: { id: true, ipAddress: true, userAgent: true, createdAt: true, lastSeenAt: true } }).catch(() => []),
  ]);

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1>Security &amp; Alerts</h1>
        <p className="admin-subtitle">Sign-in threats, locked accounts, your two-factor setup and admin notifications.</p>
      </div>

      <Card title="Your two-factor authentication"><MfaPanel enabled={user.mfaEnabled} /></Card>
      <Card title="Your devices"><SessionsPanel /></Card>

      {alerts && (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title={`Suspicious addresses (${alerts.windowDays} days)`}>
              {alerts.suspiciousIps.length === 0 ? <p className="text-sm text-slate-500">No address has 3 or more failed sign-ins.</p> : (
                <table className="w-full text-sm"><thead><tr><th className="py-1 text-left">IP address</th><th className="text-left">Failures</th><th className="text-left">Accounts</th><th className="text-left">Last</th></tr></thead>
                  <tbody>{alerts.suspiciousIps.map((r) => <tr key={r.ip} className="border-t border-slate-100"><td className="py-1.5 font-mono">{r.ip}</td><td className="font-bold text-red-600">{r.failures}</td><td>{r.accounts}</td><td className="text-xs text-slate-500">{fmt(new Date(r.last))}</td></tr>)}</tbody></table>
              )}
            </Card>
            <Card title="Locked accounts">
              {alerts.locked.length === 0 ? <p className="text-sm text-slate-500">No accounts are locked.</p> : (
                <ul className="divide-y divide-slate-100 text-sm">{alerts.locked.map((u) => (
                  <li key={u.id} className="flex items-center gap-3 py-2"><div className="min-w-0 flex-1"><Link href={`/users/${u.id}`} className="font-semibold text-blue-700">{u.firstName} {u.lastName}</Link><p className="text-xs text-slate-400">{u.email} · until {u.lockedUntil ? fmt(u.lockedUntil) : ''}</p></div><UnlockButton userId={u.id} /></li>
                ))}</ul>
              )}
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Inactive accounts"><p className="text-3xl font-display font-black">{alerts.inactiveAccounts}</p><p className="text-sm text-slate-500">active students and teachers with no sign-in for 30 days.</p><Link href="/monitoring?filter=inactive" className="mt-2 inline-block text-sm font-semibold text-blue-700">Review them</Link></Card>
            <Card title="Admins without MFA">
              {alerts.adminsWithoutMfa.length === 0 ? <p className="text-sm text-emerald-700">Every admin uses two-factor authentication.</p> : <ul className="space-y-1 text-sm">{alerts.adminsWithoutMfa.map((a) => <li key={a.id}>{a.email} <span className="text-xs text-slate-400">{a.role.replace(/_/g, ' ')}</span></li>)}</ul>}
            </Card>
            <Card title="Policy">
              <ul className="space-y-1 text-sm text-slate-600"><li>Lockout after {process.env.LOGIN_MAX_ATTEMPTS || 5} failed attempts for {process.env.LOGIN_LOCKOUT_MINUTES || 15} min</li><li>Admin session: {process.env.ADMIN_SESSION_HOURS || 12} h, idle timeout {process.env.ADMIN_IDLE_MINUTES || 60} min</li><li>Admin IP allow-list: {process.env.ADMIN_ALLOWED_IPS ? 'on' : 'off'}</li></ul>
            </Card>
          </div>

          <Card title="Recent failed or blocked events">
            <ul className="divide-y divide-slate-100 text-sm">
              {alerts.recent.slice(0, 25).map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-2 py-2"><span className="font-mono text-xs rounded bg-slate-100 px-2 py-0.5">{l.action}</span><span className="text-slate-600">{l.user ? l.user.email : (l.metadata as { attemptedEmail?: string } | null)?.attemptedEmail ?? 'unknown account'}</span><span className="text-xs text-slate-400">{l.ipAddress ?? ''}</span><span className="ml-auto text-xs text-slate-400">{fmt(l.createdAt)}</span></li>
              ))}
              {!alerts.recent.length && <li className="py-2 text-slate-500">Nothing to report.</li>}
            </ul>
            <Link href="/audit-logs?status=FAILURE" className="mt-3 inline-block text-sm font-semibold text-blue-700">Open in the audit log</Link>
          </Card>
        </>
      )}

      <Card title="Your notifications">
        <ul className="divide-y divide-slate-100 text-sm">
          {notifications.map((n) => (
            <li key={n.id} className="py-2"><p className="font-semibold text-slate-900">{n.title}</p><p className="text-slate-600">{n.message}</p><p className="text-xs text-slate-400">{fmt(n.createdAt)}{n.link ? <> · <Link className="text-blue-700" href={n.link}>Open</Link></> : null}</p></li>
          ))}
          {!notifications.length && <li className="py-2 text-slate-500">No notifications.</li>}
        </ul>
      </Card>

      <Card title="Your active sessions">
        <ul className="divide-y divide-slate-100 text-sm">
          {mySessions.map((s) => <li key={s.id} className="py-2"><b>{s.ipAddress ?? 'Unknown IP'}</b> <span className="text-slate-500">· {s.userAgent?.slice(0, 80) ?? 'Unknown device'}</span><p className="text-xs text-slate-400">Started {fmt(s.createdAt)} · last seen {fmt(s.lastSeenAt)}</p></li>)}
          {!mySessions.length && <li className="py-2 text-slate-500">No tracked sessions.</li>}
        </ul>
      </Card>
    </div>
  );
}
