import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { apiError } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { parseQuestionFile, type ImportResult } from '@/lib/questionImport';
import { draftTestWhere } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

const STAFF = ['TEACHER', 'MENTOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN'] as const;
const MAX_FILE = 2 * 1024 * 1024;

/** Draft tests the teacher may add imported questions to. */
export async function GET() {
  try {
    const user = await requireAuth([...STAFF]);
    const tests = await prisma.test.findMany({
      where: draftTestWhere(user),
      select: { id: true, title: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return NextResponse.json({ tests });
  } catch (error) {
    return apiError(error, 'Failed to load tests');
  }
}

/** `save` absent: preview only. `save=1`: create the questions, optionally inside a draft test. */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth([...STAFF]);
    if (Number(request.headers.get('content-length')) > MAX_FILE + 100_000) {
      return NextResponse.json({ error: 'The file must be 2 MB or smaller.' }, { status: 413 });
    }
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File) || file.size > MAX_FILE) {
      return NextResponse.json({ error: 'Choose a file of 2 MB or smaller.' }, { status: 400 });
    }

    let result: ImportResult;
    try {
      result = parseQuestionFile(file.name, Buffer.from(await file.arrayBuffer()));
    } catch (error) {
      const message = error instanceof TypeError ? error.message : 'The file could not be read. Is it damaged or password protected?';
      return NextResponse.json({ error: message }, { status: 400 });
    }

    if (form?.get('save') !== '1') return NextResponse.json(result);
    if (result.errors.length) {
      return NextResponse.json({ error: 'Correct the errors in the file, then upload it again.' }, { status: 400 });
    }

    const testId = String(form.get('testId') ?? '');
    if (testId && !(await prisma.test.count({ where: { AND: [{ id: testId }, draftTestWhere(user)] } }))) {
      return NextResponse.json({ error: 'That test is published or not yours to edit.' }, { status: 403 });
    }

    await prisma.$transaction(
      async (tx) => {
        const last = testId ? await tx.testQuestion.aggregate({ where: { testId }, _max: { number: true } }) : null;
        let number = last?._max.number ?? 0;
        for (const q of result.questions) {
          const created = await tx.question.create({
            data: {
              text: q.text,
              type: q.type,
              marks: q.marks ?? 4,
              negativeMarks: q.type.endsWith('MCQ') ? 1 : 0,
              explanation: q.explanation,
              authorId: user.id,
              options: { create: q.options.map((o, sortOrder) => ({ ...o, sortOrder })) },
            },
            select: { id: true },
          });
          if (testId) await tx.testQuestion.create({ data: { testId, questionId: created.id, number: ++number } });
        }
        if (testId) {
          const all = await tx.testQuestion.findMany({ where: { testId }, select: { marks: true, question: { select: { marks: true } } } });
          await tx.test.update({ where: { id: testId }, data: { totalMarks: all.reduce((sum, t) => sum + (t.marks ?? t.question.marks), 0) } });
        }
      },
      { timeout: 30_000 }
    );

    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'IMPORT_QUESTIONS', entity: testId ? 'Test' : 'Question', entityId: testId || null,
      metadata: { file: file.name, count: result.questions.length },
    });
    return NextResponse.json({ imported: result.questions.length }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to import questions');
  }
}
