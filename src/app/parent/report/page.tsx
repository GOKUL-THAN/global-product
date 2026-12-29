import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { getReportCard } from '@/lib/reportCard';
import { childName, getParentLinkedChildren } from '@/lib/parentData';
import ReportCard from '@/components/report/ReportCard';
import NoChildren from '../NoChildren';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Report Cards — Parent Portal' };

export default async function ParentReportPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  // Only children who have approved the link.
  const links = await getParentLinkedChildren(user.id, { user: childName });
  const reports = await Promise.all(links.map((link) => getReportCard(link.student.userId)));

  return (
    <div className="max-w-4xl space-y-6">
      <h1 className="text-2xl font-display font-bold text-gray-900">Report Cards</h1>
      {!links.length && <NoChildren />}
      {reports.map((report) => report && <ReportCard key={report.student.userId} report={report} />)}
    </div>
  );
}
