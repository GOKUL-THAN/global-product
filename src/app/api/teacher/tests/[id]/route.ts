import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { Prisma, User } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import prisma from '@/lib/db';
import { deleteExamConfig, getExamConfig, saveExamConfig } from '@/lib/examConfig';
import { EXAM_CATEGORIES, EXAM_LANGUAGES, MAX_EXAM_QUESTIONS, publishProblem } from '@/lib/examRules';
import { parseText, type ImportedQuestion } from '@/lib/questionImport';
import { saveQuestions } from '@/lib/saveQuestions';
import { isTeachingAdmin, manageableTestWhere, ownStudentWhere } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const ids = z.array(z.string().max(60)).max(3000);
const when = z.string().max(40).refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Enter a valid date and time');

const settingsSchema = z.object({
  title: z.string().trim().min(2).max(300),
  category: z.enum(['', ...EXAM_CATEGORIES.map(([value]) => value)] as [string, ...string[]]),
  subject: z.string().trim().max(100),
  language: z.enum(EXAM_LANGUAGES as [string, ...string[]]),
  instructions: z.string().trim().max(2000),
  durationMinutes: z.number().int().min(1).max(360),
  marksPerQuestion: z.number().min(0.25).max(100).nullable(),
  negativePerQuestion: z.number().min(0).max(100).nullable(),
  negativeMarking: z.boolean(),
  passingMarks: z.number().min(0).max(100000).nullable(),
  maxAttempts: z.number().int().min(1).max(100),
  availableFrom: when,
  availableUntil: when,
  showResults: z.enum(['AFTER_SUBMIT', 'AFTER_DEADLINE', 'MANUAL']),
  isPublished: z.boolean(),
  maxViolations: z.number().int().min(1).max(20),
  onLimit: z.enum(['SUBMIT', 'FLAG']),
  studentIds: ids,
  batchIds: ids,
  classIds: ids,
});

const questionSchema = z.union([
  z.object({ action: z.literal('ADD_TEXT'), text: z.string().min(3).max(400_000) }),
  z.object({ action: z.literal('ADD_BANK'), questionIds: z.array(z.string()).min(1).max(MAX_EXAM_QUESTIONS) }),
  z.object({ action: z.literal('EDIT'), testQuestionId: z.string().min(1), text: z.string().min(3).max(10_000) }),
  z.object({ action: z.literal('REMOVE'), testQuestionId: z.string().min(1) }),
  z.object({ action: z.literal('DELETE_EXAM') }),
]);

const include = {
  questions: { orderBy: { number: 'asc' as const }, include: { question: { include: { options: { orderBy: { sortOrder: 'asc' as const } } } } } },
  _count: { select: { attempts: true } },
} satisfies Prisma.TestInclude;

async function load(params: Params['params']) {
  const user: User = await requireAuth(['TEACHER', 'MENTOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);
  const { id } = await params;
  const test = await prisma.test.findFirst({ where: { AND: [{ id }, manageableTestWhere(user)] }, include });
  return { user, test };
}

/** The students, batches and classes this person may assign an exam to. */
async function choices(user: User) {
  const admin = isTeachingAdmin(user.role);
  const [students, batches, classes] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { AND: [ownStudentWhere(user), { user: { role: 'STUDENT', status: 'ACTIVE' } }] },
      select: { user: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { user: { firstName: 'asc' } }, take: 3000,
    }),
    prisma.batch.findMany({ where: admin ? {} : { teacher: { userId: user.id } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    // A whole class includes other teachers' students, so only the academic team may pick one.
    admin ? prisma.class.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { sortOrder: 'asc' } }) : Promise.resolve([]),
  ]);
  return { students: students.map((s) => ({ id: s.user.id, name: `${s.user.firstName} ${s.user.lastName}` })), batches, classes };
}

/** A question written the way the import format reads it, for editing. */
function toTyped(question: { text: string; type: string; marks: number; explanation: string | null; options: { text: string; isCorrect: boolean }[] }) {
  const typed = !question.type.endsWith('MCQ');
  const letter = (i: number) => String.fromCharCode(65 + i);
  return [
    `1. ${question.text}`,
    ...(typed ? [] : question.options.map((o, i) => `${letter(i)}) ${o.text}`)),
    `Answer: ${typed ? question.options.find((o) => o.isCorrect)?.text ?? '' : question.options.flatMap((o, i) => (o.isCorrect ? [letter(i)] : [])).join(', ')}`,
    ...(question.explanation ? [`Explanation: ${question.explanation}`] : []),
  ].join('\n');
}

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { user, test } = await load(params);
    if (!test) return fail('Test not found', 404);

    // Questions from the bank that are not on this paper yet.
    const search = request.nextUrl.searchParams.get('bank');
    if (search !== null) {
      const bank = await prisma.question.findMany({
        where: {
          OR: [{ isPublished: true }, { authorId: user.id }],
          id: { notIn: test.questions.map((q) => q.questionId) },
          ...(search.trim() ? { text: { contains: search.trim(), mode: 'insensitive' as const } } : {}),
        },
        select: { id: true, text: true, difficulty: true }, orderBy: { createdAt: 'desc' }, take: 50,
      });
      return NextResponse.json({ bank });
    }

    const [config, pickers] = await Promise.all([getExamConfig(test.id), choices(user)]);
    const first = test.questions[0];
    return NextResponse.json({
      test: {
        title: test.title, category: test.examCategory ?? '', durationMinutes: test.durationMinutes, totalMarks: test.totalMarks,
        negativeMarking: test.negativeMarking, passingMarks: test.passingMarks, maxAttempts: test.maxAttempts,
        availableFrom: test.availableFrom, availableUntil: test.availableUntil, showResults: test.showResults, isPublished: test.isPublished,
        marksPerQuestion: first ? first.marks ?? first.question.marks : null,
        negativePerQuestion: first ? first.negMarks ?? first.question.negativeMarks : null,
      },
      config,
      attempts: test._count.attempts,
      questions: test.questions.map((tq) => ({
        id: tq.id, number: tq.number, text: tq.question.text, attachment: tq.question.diagramUrl, marks: tq.marks ?? tq.question.marks,
        options: tq.question.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })), typed: toTyped(tq.question),
      })),
      ...pickers,
    });
  } catch (error) {
    return apiError(error, 'Failed to load the exam');
  }
}

/** Settings, schedule, security limits and who the exam is for. */
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const { user, test } = await load(params);
    if (!test) return fail('Test not found', 404);
    const parsed = settingsSchema.safeParse(await readBody(request));
    if (!parsed.success) return fail(`Check ${String(parsed.error.issues[0].path[0] ?? 'the form')}: ${parsed.error.issues[0].message}`);
    const data = parsed.data;

    const from = data.availableFrom ? new Date(data.availableFrom) : null;
    const until = data.availableUntil ? new Date(data.availableUntil) : null;
    if (from && until && until <= from) return fail('The closing time must be after the opening time.');
    if (data.isPublished) {
      const problem = publishProblem(data.category, test.questions.length);
      if (problem) return fail(problem);
    }

    // A teacher changes only their own students and batches; choices made by others stay.
    const mine = await choices(user);
    const old = await getExamConfig(test.id);
    const merge = (before: string[], sent: string[], own: { id: string }[]) => {
      const allowed = new Set(own.map((o) => o.id));
      return isTeachingAdmin(user.role) ? sent.filter((id) => allowed.has(id)) : [...before.filter((id) => !allowed.has(id)), ...sent.filter((id) => allowed.has(id))];
    };
    const config = {
      testId: test.id, subject: data.subject, language: data.language, instructions: data.instructions, maxViolations: data.maxViolations, onLimit: data.onLimit,
      studentIds: merge(old.studentIds, data.studentIds, mine.students),
      batchIds: merge(old.batchIds, data.batchIds, mine.batches),
      classIds: merge(old.classIds, data.classIds, mine.classes),
    };
    await saveExamConfig(config);

    const marks = data.marksPerQuestion;
    const negative = data.negativePerQuestion;
    // Marks are fixed once anyone has started.
    if (!test._count.attempts && (marks !== null || negative !== null)) {
      await prisma.testQuestion.updateMany({ where: { testId: test.id }, data: { ...(marks !== null ? { marks } : {}), ...(negative !== null ? { negMarks: negative } : {}) } });
    }
    const totalMarks = !test._count.attempts && marks !== null ? marks * test.questions.length : test.totalMarks;

    await prisma.test.update({
      where: { id: test.id },
      data: {
        title: data.title, examCategory: data.category || null, durationMinutes: data.durationMinutes, negativeMarking: data.negativeMarking,
        passingMarks: data.passingMarks, maxAttempts: data.maxAttempts, availableFrom: from, availableUntil: until,
        showResults: data.showResults, isPublished: data.isPublished, totalMarks,
      },
    });
    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'UPDATE_EXAM', entity: 'Test', entityId: test.id,
      next: { isPublished: data.isPublished, students: config.studentIds.length, batches: config.batchIds.length, classes: config.classIds.length },
    });

    if (data.isPublished && !test.isPublished && (config.studentIds.length || config.batchIds.length || config.classIds.length)) {
      const people = await prisma.studentProfile.findMany({
        where: { OR: [{ userId: { in: config.studentIds } }, { classId: { in: config.classIds } }, { batchStudents: { some: { status: 'ACTIVE', batchId: { in: config.batchIds } } } }] },
        select: { userId: true },
      });
      await prisma.notification.createMany({ data: people.map((p) => ({ userId: p.userId, title: 'New examination assigned', message: data.title, type: 'TEST', link: '/student/tests' })) });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to save the exam');
  }
}

/** Questions can change only while the exam is a draft nobody has attempted. */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { user, test } = await load(params);
    if (!test) return fail('Test not found', 404);
    const parsed = questionSchema.safeParse(await readBody(request));
    if (!parsed.success) return fail('Check the question and try again.');
    const data = parsed.data;
    if (test._count.attempts) return fail('Students have attempted this exam, so its questions are locked.', 409);

    if (data.action === 'DELETE_EXAM') {
      await prisma.test.delete({ where: { id: test.id } });
      await deleteExamConfig(test.id);
      await recordAudit({ request, userId: user.id, userRole: user.role, action: 'DELETE_EXAM', entity: 'Test', entityId: test.id, metadata: { title: test.title } });
      return NextResponse.json({ ok: true });
    }
    if (test.isPublished) return fail('Unpublish the exam before changing its questions.', 409);

    const last = test.questions.at(-1)?.number ?? 0;
    const room = MAX_EXAM_QUESTIONS - test.questions.length;
    const negativeFor = (q: ImportedQuestion) => (q.type.endsWith('MCQ') ? 1 : 0);

    if (data.action === 'ADD_TEXT') {
      const result = parseText(data.text);
      if (result.errors.length) return fail(result.errors.slice(0, 3).join(' '));
      if (!result.questions.length) return fail('No questions found. Start each with a number, such as "1. ".');
      if (result.questions.length > room) return fail(`Only ${room} more questions fit (limit ${MAX_EXAM_QUESTIONS}).`);
      await prisma.$transaction((tx) => saveQuestions(tx, result.questions.map((q) => ({ ...q, negativeMarks: negativeFor(q) })), user.id, test.id, last), { timeout: 30_000 });
    } else if (data.action === 'ADD_BANK') {
      const found = await prisma.question.findMany({
        where: { id: { in: data.questionIds, notIn: test.questions.map((q) => q.questionId) }, OR: [{ isPublished: true }, { authorId: user.id }] },
        select: { id: true },
      });
      if (found.length > room) return fail(`Only ${room} more questions fit (limit ${MAX_EXAM_QUESTIONS}).`);
      await prisma.testQuestion.createMany({ data: found.map((q, i) => ({ testId: test.id, questionId: q.id, number: last + i + 1 })) });
    } else {
      const target = test.questions.find((q) => q.id === data.testQuestionId);
      if (!target) return fail('Question not found', 404);
      if (data.action === 'REMOVE') {
        // Renumbered from the first gap, one at a time because numbers must stay unique.
        await prisma.$transaction([
          prisma.testQuestion.delete({ where: { id: target.id } }),
          ...test.questions.filter((q) => q.number > target.number).map((q) => prisma.testQuestion.update({ where: { id: q.id }, data: { number: q.number - 1 } })),
        ]);
      } else {
        const result = parseText(data.text);
        if (result.errors.length || result.questions.length !== 1) return fail(result.errors[0] ?? 'Edit one question at a time.');
        const q = result.questions[0];
        const shared = await prisma.testQuestion.count({ where: { questionId: target.questionId } });
        await prisma.$transaction(async (tx) => {
          const fields = { text: q.text, type: q.type, explanation: q.explanation ?? null };
          let questionId = target.questionId;
          // A question used elsewhere is copied, so the other paper does not change.
          if (shared > 1 || target.question.authorId !== user.id) {
            const copy = await tx.question.create({
              data: { ...fields, marks: target.question.marks, negativeMarks: target.question.negativeMarks, diagramUrl: target.question.diagramUrl, authorId: user.id },
            });
            questionId = copy.id;
            await tx.testQuestion.update({ where: { id: target.id }, data: { questionId } });
          } else {
            await tx.question.update({ where: { id: questionId }, data: fields });
            await tx.questionOption.deleteMany({ where: { questionId } });
          }
          await tx.questionOption.createMany({ data: q.options.map((o, sortOrder) => ({ ...o, sortOrder, questionId })) });
        });
      }
    }

    const all = await prisma.testQuestion.findMany({ where: { testId: test.id }, select: { marks: true, question: { select: { marks: true } } } });
    await prisma.test.update({ where: { id: test.id }, data: { totalMarks: all.reduce((sum, t) => sum + (t.marks ?? t.question.marks), 0) } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to change the questions');
  }
}
