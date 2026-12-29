import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { hasPermission } from '@/lib/rbac';
import { getReportCard } from '@/lib/reportCard';
import ReportCard from '@/components/report/ReportCard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Report card — Admin', robots: { index: false, follow: false } };

export default async function AdminReportPage({ params }: { params: { id: string } }) {
  const admin = await getCurrentUser();
  if (!admin) return null;
  if (!hasPermission(admin.role, 'monitoring:read')) redirect('/');
  const report = await getReportCard(params.id);
  if (!report) notFound();

  return (
    <div className="max-w-4xl space-y-4">
      <Link href={`/users/${params.id}/record`} className="text-sm font-semibold text-blue-700">← Portal record</Link>
      <ReportCard report={report} />
    </div>
  );
}
