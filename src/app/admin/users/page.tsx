import Link from 'next/link';
import prisma from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { redirect } from 'next/navigation';
import CreateStudentForm from './CreateStudentForm';
import UserRowActions from './UserRowActions';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'User Management — Admin',
  robots: { index: false, follow: false },
};

export default async function AdminUsersPage({ searchParams }: { searchParams: Record<string, string | undefined> }) {
  const user = await getCurrentUser();
  if (!user) return null;
  if (!['ACADEMIC_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/');

  const [users, courses, classes] = await Promise.all([
    prisma.user.findMany({
      where: {
        ...(searchParams.role ? { role: searchParams.role as never } : {}),
        ...(searchParams.status ? { status: searchParams.status as never } : {}),
        ...(searchParams.q ? { OR: [
          { firstName: { contains: searchParams.q, mode: 'insensitive' as const } },
          { lastName: { contains: searchParams.q, mode: 'insensitive' as const } },
          { email: { contains: searchParams.q, mode: 'insensitive' as const } },
        ] } : {}),
      },
      select: {
        id: true, email: true, firstName: true, lastName: true,
        role: true, status: true, emailVerified: true, createdAt: true, lastLoginAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    }),
    prisma.course.findMany({
      where: { status: 'PUBLISHED' },
      select: { id: true, title: true },
      orderBy: { title: 'asc' },
    }),
    prisma.class.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  ]);

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">User &amp; Role Management</h1>
        <p className="text-gray-500 mt-1 text-sm">Create student, parent and teacher accounts, assign roles, and manage account status.</p>
      </div>

      <CreateStudentForm courses={courses} classes={classes} canCreateAdmin={user.role === 'SUPER_ADMIN'} />

      <form action="/users" className="card flex flex-wrap items-center gap-2 p-3">
        <input name="q" defaultValue={searchParams.q} placeholder="Search name or email" className="input-field w-56" />
        <select name="role" defaultValue={searchParams.role ?? ''} className="input-field w-44"><option value="">All roles</option>{['STUDENT', 'PARENT', 'TEACHER', 'MENTOR', 'ADMISSION_COUNSELLOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'].map((r) => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}</select>
        <select name="status" defaultValue={searchParams.status ?? ''} className="input-field w-44"><option value="">Any status</option>{['ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'DEACTIVATED'].map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}</select>
        <button className="btn-primary">Filter</button>
        <Link href="/users" className="btn-secondary">Reset</Link>
      </form>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="text-left px-4 py-3 font-medium text-gray-700">User</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Role &amp; Status Controls</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700 hidden md:table-cell">Joined</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700 hidden lg:table-cell">Last Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-brand-100 flex items-center justify-center text-brand-600 font-semibold text-xs">
                        {u.firstName[0]}{u.lastName[0]}
                      </div>
                      <div>
                        <Link href={`/users/${u.id}`} className="font-medium text-blue-700 hover:underline">{u.firstName} {u.lastName}</Link>
                        <p className="text-xs text-gray-400">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <UserRowActions
                      userId={u.id}
                      currentRole={u.role}
                      currentStatus={u.status}
                      canChangeRole={user.role === 'SUPER_ADMIN'}
                    />
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-gray-500 text-xs">
                    {new Date(u.createdAt).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-3 hidden lg:table-cell text-gray-500 text-xs">
                    {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString('en-IN') : 'Never'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
