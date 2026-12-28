import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { fileResponse } from '@/lib/files';
import { QUESTION_FILE_PREFIX } from '@/lib/questionFiles';
import { notInPendingExam } from '@/lib/examIntegrity';
import { bankAuthorsBlocking } from '@/lib/studentAccess';

export const dynamic = 'force-dynamic';

const STAFF = ['TEACHER', 'MENTOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN'];

/**
 * Question attachments: staff, a student who has started a test containing the question, or a student
 * allowed to write the question bank it is shared in.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  if (!STAFF.includes(user.role)) {
    const attached = { diagramUrl: { startsWith: `/api/question-files/${id}?` } };
    const allowed =
      (await prisma.testAttempt.count({ where: { userId: user.id, test: { questions: { some: { question: attached } } } } })) ||
      (user.role === 'STUDENT' &&
        (await prisma.question.count({
          where: { ...attached, ...notInPendingExam(user.id), isPublished: true, authorId: { notIn: await bankAuthorsBlocking(user.id) } },
        })));
    if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const asset = await prisma.uploadedAsset.findUnique({ where: { id } });
  if (!asset || !asset.filename.startsWith(QUESTION_FILE_PREFIX)) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }

  return fileResponse(asset);
}
