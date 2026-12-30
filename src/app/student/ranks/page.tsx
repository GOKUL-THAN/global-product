import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { ranksFor } from '@/lib/ranks';
import RankTable from '@/components/desk/RankTable';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Test Ranks — Student Portal' };

export default async function Page() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return (
    <div className="max-w-5xl space-y-4">
      <h1 className="text-2xl font-display font-bold text-gray-900">Test Ranks</h1>
      <p className="text-sm text-gray-500">Your best score in each test, compared with everyone who took it.</p>
      <RankTable rows={await ranksFor(user.id)} />
    </div>
  );
}
