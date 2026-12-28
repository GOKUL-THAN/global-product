import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import MfaPanel from './MfaPanel';
import SessionsPanel from './SessionsPanel';

/** Sign-in ID, two-factor setup and signed-in devices, shown on each portal's profile page. */
export default async function AccountSecurity() {
  const user = await getCurrentUser();
  if (!user) return null;
  const detail = await prisma.accountDetail.findUnique({ where: { userId: user.id }, select: { loginId: true } });
  return (
    <div className="card p-6 space-y-5">
      <h2 className="font-display font-bold text-sm text-gray-900">Sign-in security</h2>
      {detail && <p className="text-sm text-gray-600">Your user ID: <span className="font-mono font-bold text-gray-900">{detail.loginId}</span></p>}
      <MfaPanel enabled={user.mfaEnabled} />
      <SessionsPanel />
    </div>
  );
}
