import { requirePermission } from '@/lib/auth';
import { apiError } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import { csvResponse, toCsv } from '@/lib/csv';
import { getGradebook } from '@/lib/gradebook';
import { todayIST } from '@/lib/dates';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await requirePermission('teacher:portal');
    const rows = await getGradebook(user);
    await recordAudit({ request, userId: user.id, userRole: user.role, action: 'EXPORT_GRADEBOOK', entity: 'StudentProfile' });
    return csvResponse(`gradebook-${todayIST()}`, toCsv(
      ['Student', 'Class', 'Board', 'Attendance %', 'Test average %', 'Assignment average %', 'Marked assignments', 'Overdue', 'Overall'],
      rows.map((r) => [r.name, r.className, r.board, r.attendance, r.tests, r.assignments, r.marked, r.overdue, r.score]),
    ));
  } catch (error) {
    return apiError(error, 'Failed to export the gradebook');
  }
}
