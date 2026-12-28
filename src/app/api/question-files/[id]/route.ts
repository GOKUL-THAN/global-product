import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { QUESTION_FILE_PREFIX } from '@/lib/questionFiles';

export const dynamic = 'force-dynamic';

const STAFF = ['TEACHER', 'MENTOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN'];

/** Exam attachments: staff, or a student who has started a test that contains the question. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  if (!STAFF.includes(user.role)) {
    const allowed = await prisma.testAttempt.count({
      where: {
        userId: user.id,
        test: { questions: { some: { question: { diagramUrl: { startsWith: `/api/question-files/${id}?` } } } } },
      },
    });
    if (!allowed) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const asset = await prisma.uploadedAsset.findUnique({ where: { id } });
  if (!asset || !asset.filename.startsWith(QUESTION_FILE_PREFIX)) {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }

  return new NextResponse(Buffer.from(asset.dataBase64, 'base64'), {
    headers: {
      'Content-Type': asset.mimeType,
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, no-store',
    },
  });
}
