import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import { apiError } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import prisma from '@/lib/db';
import { saveUpload } from '@/lib/files';
import { MAX_UPLOAD } from '@/lib/fileTypes';
import { assignmentPrefix } from '@/lib/assignmentFiles';
import { isTeachingAdmin } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

/** Adds one file to an assignment the teacher set. */
export async function POST(request: NextRequest) {
  try {
    const user = await requirePermission('teacher:portal');
    if (Number(request.headers.get('content-length')) > MAX_UPLOAD + 100_000) {
      return NextResponse.json({ error: 'The file must be 3 MB or smaller.' }, { status: 413 });
    }
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a file.' }, { status: 400 });
    const assignmentId = String(form!.get('assignmentId') ?? '');
    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      select: { teacher: { select: { userId: true } } },
    });
    if (!assignment || (!isTeachingAdmin(user.role) && assignment.teacher.userId !== user.id)) {
      return NextResponse.json({ error: 'You can only add files to your own assignments.' }, { status: 403 });
    }
    const saved = await saveUpload(file, assignmentPrefix(assignmentId));
    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'ADD_ASSIGNMENT_FILE', entity: 'Assignment', entityId: assignmentId,
      metadata: { file: saved.name },
    });
    return NextResponse.json({ name: saved.name }, { status: 201 });
  } catch (error) {
    if (error instanceof TypeError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'Failed to upload the file');
  }
}
