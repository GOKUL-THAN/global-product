import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { apiError } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import prisma from '@/lib/db';
import { parseAnswerKey } from '@/lib/questionImport';
import { MAX_QUESTION_FILE, saveQuestionFile } from '@/lib/questionFiles';
import { draftTestWhere } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

/** A whole paper (PDF or picture) plus its answer key becomes a test students can answer on screen. */
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(['TEACHER', 'MENTOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);
    if (Number(request.headers.get('content-length')) > MAX_QUESTION_FILE + 100_000) {
      return NextResponse.json({ error: 'The file must be 3 MB or smaller.' }, { status: 413 });
    }
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'Choose the question paper.' }, { status: 400 });

    const answers = parseAnswerKey(String(form!.get('answerKey') ?? ''));
    if (!answers) {
      return NextResponse.json({ error: 'Type the answer key as letters A to D (or numbers) separated by commas, for example B, A, AC, 12.' }, { status: 400 });
    }
    const testId = String(form!.get('testId') ?? '');
    const test = await prisma.test.findFirst({
      where: { AND: [{ id: testId }, draftTestWhere(user)] },
      select: { id: true, _count: { select: { questions: true } } },
    });
    if (!test) return NextResponse.json({ error: 'Choose one of your draft tests.' }, { status: 400 });
    if (test._count.questions) {
      return NextResponse.json({ error: 'A question paper needs an empty test. Create a new one.' }, { status: 400 });
    }

    const url = await saveQuestionFile(file);
    if (!/t=(image|pdf)$/.test(url)) return NextResponse.json({ error: 'A question paper must be a PDF or a picture.' }, { status: 400 });

    await prisma.$transaction(
      async (tx) => {
        for (let i = 0; i < answers.length; i++) {
          const answer = answers[i];
          const question = await tx.question.create({
            data: {
              text: `Question ${i + 1} of the question paper`,
              type: answer.type,
              marks: 4,
              negativeMarks: answer.type === 'NUMERICAL' ? 0 : 1,
              diagramUrl: url,
              authorId: user.id,
              options: { create: answer.options.map((o, sortOrder) => ({ ...o, sortOrder })) },
            },
            select: { id: true },
          });
          await tx.testQuestion.create({ data: { testId, questionId: question.id, number: i + 1 } });
        }
        await tx.test.update({ where: { id: testId }, data: { totalMarks: answers.length * 4 } });
      },
      { timeout: 30_000 }
    );
    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'IMPORT_QUESTIONS', entity: 'Test', entityId: testId,
      metadata: { file: file.name, count: answers.length },
    });
    return NextResponse.json({ imported: answers.length }, { status: 201 });
  } catch (error) {
    if (error instanceof TypeError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'Failed to add the question paper');
  }
}
