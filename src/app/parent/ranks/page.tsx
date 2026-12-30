import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { childrenOf } from '@/lib/groups';
import { ranksFor } from '@/lib/ranks';
import RankTable from '@/components/desk/RankTable';
import NoChildren from '../NoChildren';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Test Ranks — Parent Portal' };

export default async function Page() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const children = await Promise.all((await childrenOf(user.id)).map(async (c) => ({ ...c, rows: await ranksFor(c.id) })));
  return (
    <div className="max-w-5xl space-y-4">
      <h1 className="text-2xl font-display font-bold text-gray-900">Test Ranks</h1>
      {!children.length && <NoChildren />}
      {children.map((c) => (
        <section key={c.id} className="space-y-2">
          <h2 className="font-display text-lg font-bold text-gray-900">{c.name}</h2>
          <RankTable rows={c.rows} />
        </section>
      ))}
    </div>
  );
}
