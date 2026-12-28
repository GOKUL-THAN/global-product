import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { formatDate } from '@/lib/dates';
import { Award } from 'lucide-react';
import PrintButton from './PrintButton';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Certificates — Student Portal' };

export default async function StudentCertificatesPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  const certificates = await prisma.certificate.findMany({
    where: { userId: user.id },
    include: {
      course: { select: { title: true } },
      activity: { select: { title: true } },
    },
    orderBy: { issuedAt: 'desc' },
  });

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">My Certificates</h1>
        <p className="text-sm text-gray-500 mt-1">Automatically awarded upon 100% course completion or activity participation.</p>
      </div>

      {certificates.length === 0 ? (
        <div className="card p-10 text-center text-gray-500">
          <Award className="w-10 h-10 text-brand-600 mx-auto mb-3" />
          Complete all lessons in an enrolled course to earn your first certificate.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {certificates.map((c) => (
            <div key={c.id} className="card p-6 border-2 border-brand-200 bg-gradient-to-br from-white to-brand-50/40 space-y-3">
              <div className="flex items-center justify-between">
                <Award className="w-8 h-8 text-amber-500" />
                <span className="font-mono text-xs text-gray-500">No: {c.certificateNo.slice(-10).toUpperCase()}</span>
              </div>
              <h2 className="font-display font-bold text-lg text-gray-900">{c.title}</h2>
              <p className="text-sm text-gray-600">
                Awarded to <strong>{user.firstName} {user.lastName}</strong>
              </p>
              <p className="text-xs text-gray-500">
                Issued on {formatDate(c.issuedAt, { dateStyle: 'long' })}
              </p>
              <PrintButton />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
