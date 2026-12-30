import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getPerson, IdCard } from '@/components/documents/Documents';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'ID Card — Teacher Portal' };

export default async function Page() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const person = await getPerson(user.id);
  if (!person) redirect('/login');
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-display font-bold text-gray-900">ID Card</h1>
      <IdCard person={person} />
    </div>
  );
}
