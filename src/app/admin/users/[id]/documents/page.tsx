import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { hasPermission } from '@/lib/rbac';
import { Bonafide, getPerson, IdCard } from '@/components/documents/Documents';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Documents — Admin', robots: { index: false, follow: false } };

export default async function Page({ params }: { params: { id: string } }) {
  const admin = await getCurrentUser();
  if (!admin) return null;
  if (!hasPermission(admin.role, 'monitoring:read')) redirect('/');
  const person = await getPerson(params.id);
  if (!person) notFound();
  return (
    <div className="max-w-3xl space-y-4">
      <Link href={`/users/${params.id}`} className="text-sm font-semibold text-blue-700">← User</Link>
      <IdCard person={person} />
      {person.role === 'STUDENT' && <Bonafide person={person} />}
    </div>
  );
}
