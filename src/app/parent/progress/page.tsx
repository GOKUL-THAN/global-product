import { getCurrentUser } from '@/lib/auth';
import { getParentLinkedChildren } from '@/lib/parentData';
import NoChildren from '../NoChildren';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Academic Progress — Parent Portal' };

export default async function ParentProgressPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  const links = await getParentLinkedChildren(user.id, {
    user: { select: { firstName: true, lastName: true, enrolments: { include: { course: { select: { title: true } } } } } },
    batchStudents: { where: { status: 'ACTIVE' }, include: { batch: true } },
  });

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-gray-900">Academic Progress &amp; Timetable</h1>
        <p className="text-sm text-gray-500 mt-1">Course completion, diagnostic insights, and batch schedules.</p>
      </div>

      {links.length === 0 ? (
        <NoChildren />
      ) : (
        links.map((l) => (
          <div key={l.id} className="card p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-gray-900">
              {l.student.user.firstName} {l.student.user.lastName}
            </h2>
            {l.student.user.enrolments.length === 0 ? (
              <p className="text-xs text-gray-500">No course enrolments yet.</p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {l.student.user.enrolments.map((enr) => (
                  <div key={enr.id} className="p-4 rounded-xl bg-slate-50 border border-slate-100">
                    <p className="font-semibold text-sm text-gray-900">{enr.course.title}</p>
                    <p className="text-xs text-gray-500 mt-1">Progress: {Math.round(enr.progress)}% · {enr.status}</p>
                    <div className="h-2 rounded-full bg-gray-200 mt-2 overflow-hidden">
                      <div className="h-full bg-brand-600 rounded-full" style={{ width: `${Math.round(enr.progress)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {l.student.batchStudents.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase text-gray-500 mb-2">Batch Timetable</h3>
                <div className="space-y-2">
                  {l.student.batchStudents.map((bs) => (
                    <div key={bs.id} className="p-3 rounded-xl bg-amber-50/50 border border-amber-100 text-xs">
                      <p className="font-bold text-gray-900">{bs.batch.name} ({bs.batch.mode})</p>
                      <p className="text-gray-600">{bs.batch.scheduleText || 'Regular schedule'}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
