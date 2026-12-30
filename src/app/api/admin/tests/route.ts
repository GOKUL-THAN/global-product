import { NextRequest, NextResponse } from 'next/server';
import { testActions, checkAction, dataError } from '@/lib/adminSchemas';
import { readBody } from '@/lib/apiAuth';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { publishProblem } from '@/lib/examRules';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const admin = await requirePermission('tests:write');
    const body = await readBody(request);
    const invalid = checkAction(testActions, body).error;
    if (invalid) return invalid;

    if (body?.action === 'ADD_QUESTION_TO_TEST') {
      const count = await prisma.testQuestion.count({ where: { testId: body.testId } });
      const tq = await prisma.testQuestion.create({
        data: {
          testId: body.testId,
          sectionId: body.sectionId || null,
          questionId: body.questionId,
          number: count + 1,
          marks: body.marks !== undefined ? Number(body.marks) : null,
          negMarks: body.negMarks !== undefined ? Number(body.negMarks) : null,
        },
      });
      return NextResponse.json({ testQuestion: tq }, { status: 201 });
    }

    if (body?.action === 'PUBLISH_TEST') {
      if (body.isPublished) {
        const draft = await prisma.test.findUnique({ where: { id: body.testId }, select: { examCategory: true, _count: { select: { questions: true } } } });
        const problem = draft ? publishProblem(draft.examCategory, draft._count.questions) : 'Test not found';
        if (problem) return NextResponse.json({ error: problem }, { status: 400 });
      }
      const test = await prisma.test.update({
        where: { id: body.testId },
        data: { isPublished: Boolean(body.isPublished) },
      });
      await prisma.auditLog
        .create({
          data: {
            userId: admin.id,
            action: 'TOGGLE_TEST_PUBLISH',
            entity: 'Test',
            entityId: test.id,
            metadata: { isPublished: test.isPublished },
          },
        })
        .catch(() => {});
      return NextResponse.json({ test });
    }

    if (body?.action === 'CREATE_SECTION') {
      const count = await prisma.testSection.count({ where: { testId: body.testId } });
      const section = await prisma.testSection.create({
        data: {
          testId: body.testId,
          title: body.title,
          number: count + 1,
          instructions: body.instructions || null,
        },
      });
      return NextResponse.json({ section }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to update test' }, { status: 500 });
  }
}
