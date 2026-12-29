import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getReportCard } from '@/lib/reportCard';
import ReportCard from '@/components/report/ReportCard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Report Card — Student Portal' };

export default async function StudentReportPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const report = await getReportCard(user.id);

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-display font-bold text-gray-900">Report Card</h1>
      {report ? <ReportCard report={report} /> : <p className="card p-8 text-center text-sm text-gray-500">Your report appears once your student profile is set up.</p>}
    </div>
  );
}
