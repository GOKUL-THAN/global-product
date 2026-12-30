import { notInPendingExam } from '@/lib/examIntegrity';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { queryParam, readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const submitDiagnosticSchema = z.object({
  examCategory: z.string().min(1).max(100),
  academicProfile: z
    .object({
      board: z.string().optional(),
      classGrade: z.string().optional(),
      targetYear: z.string().optional(),
    })
    .optional(),
  subjects: z.array(z.string()).min(1),
  timeSpentSec: z.number().int().min(0).default(0),
  answers: z.array(
    z.object({
      questionId: z.string().min(1),
      selectedOptionId: z.string().optional().nullable(),
      textAnswer: z.string().optional().nullable(),
    })
  ),
});

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    const { searchParams } = new URL(request.url);
    const mode = searchParams.get('mode');

    if (mode === 'questions') {
      const subjectSlugs = (queryParam(searchParams, 'subjects') ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      // Teachers' shared questions are for their allowed students only, not this open test.
      const teachers = await prisma.user.findMany({ where: { role: { in: ['TEACHER', 'MENTOR'] } }, select: { id: true } });
      const questions = await prisma.question.findMany({
        where: {
          isPublished: true,
          authorId: { notIn: teachers.map((t) => t.id) },
          ...(user ? notInPendingExam(user.id) : {}),
          // The diagnostic screen takes one choice or a typed value per question.
          type: { notIn: ['MULTI_MCQ', 'MATCH', 'LONG_ANSWER'] },
          ...(subjectSlugs.length > 0
            ? { subject: { slug: { in: subjectSlugs } } }
            : {}),
        },
        select: {
          id: true,
          text: true,
          type: true,
          difficulty: true,
          marks: true,
          subject: { select: { id: true, name: true, slug: true } },
          chapter: { select: { id: true, name: true } },
          options: {
            select: { id: true, text: true, sortOrder: true },
            orderBy: { sortOrder: 'asc' },
          },
        },
        take: 20,
        orderBy: { createdAt: 'desc' },
      });

      return NextResponse.json({ questions });
    }

    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const reports = await prisma.diagnosticReport.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return NextResponse.json({ reports });
  } catch (error) {
    console.error('Diagnostic GET error:', error);
    return NextResponse.json({ error: 'Failed to load diagnostic data' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await readBody(request);
    const parsed = submitDiagnosticSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { examCategory, academicProfile, subjects, timeSpentSec, answers } = parsed.data;
    const questionIds = answers.map((a) => a.questionId);

    const dbQuestions = await prisma.question.findMany({
      // Never marks a question that is in an exam the student has not finished: that would reveal its answer.
      where: { id: { in: questionIds }, isPublished: true, ...notInPendingExam(user.id) },
      include: {
        subject: { select: { name: true, slug: true } },
        chapter: { select: { name: true } },
        options: true,
      },
    });
    const qMap = new Map(dbQuestions.map((q) => [q.id, q]));

    let totalMarks = 0;
    let score = 0;
    let correctCount = 0;
    const subjectStats: Record<string, { total: number; correct: number; score: number; maxScore: number }> = {};
    const weakTopicsSet = new Set<string>();
    const strongTopicsSet = new Set<string>();

    for (const ans of answers) {
      const q = qMap.get(ans.questionId);
      if (!q) continue;

      const subjName = q.subject?.name || 'General';
      const chapterName = q.chapter?.name || subjName;
      if (!subjectStats[subjName]) {
        subjectStats[subjName] = { total: 0, correct: 0, score: 0, maxScore: 0 };
      }

      subjectStats[subjName].total += 1;
      subjectStats[subjName].maxScore += q.marks;
      totalMarks += q.marks;

      const correctOpts = q.options.filter((o) => o.isCorrect);
      let isCorrect = false;
      if (q.type === 'NUMERICAL' || q.type === 'INTEGER' || q.type === 'SHORT_ANSWER') {
        const val = (ans.textAnswer || '').trim().toLowerCase();
        isCorrect = val.length > 0 && correctOpts.some((o) => o.text.trim().toLowerCase() === val);
      } else if (ans.selectedOptionId) {
        isCorrect = correctOpts.some((o) => o.id === ans.selectedOptionId);
      }

      if (isCorrect) {
        correctCount += 1;
        score += q.marks;
        subjectStats[subjName].correct += 1;
        subjectStats[subjName].score += q.marks;
        strongTopicsSet.add(`${subjName}: ${chapterName}`);
      } else {
        weakTopicsSet.add(`${subjName}: ${chapterName}`);
        await prisma.errorNotebookEntry
          .upsert({
            where: { userId_questionId: { userId: user.id, questionId: q.id } },
            create: { userId: user.id, questionId: q.id, resolved: false },
            update: { resolved: false },
          })
          .catch(() => {});
      }
    }

    const totalQuestions = answers.length;
    const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 1000) / 10 : 0;
    const weakTopics = Array.from(weakTopicsSet);
    const strongTopics = Array.from(strongTopicsSet).filter((t) => !weakTopicsSet.has(t));

    // Fetch recommended published courses matching weak/selected subjects
    const recommendedCourses = await prisma.course.findMany({
      where: {
        status: 'PUBLISHED',
        ...(subjects.length > 0 ? { subject: { slug: { in: subjects } } } : {}),
      },
      select: { id: true, title: true, slug: true, level: true },
      take: 4,
    });

    const recommendations = {
      summary:
        percentage >= 75
          ? 'Strong foundational readiness. Focus on speed drills and hard-level mock papers.'
          : percentage >= 45
          ? 'Moderate readiness. Strengthen weak chapters with Chapter Drills before full mock tests.'
          : 'Build foundational clarity first using concept lessons and NCERT/board-level exercises.',
      retestInDays: percentage >= 75 ? 21 : 14,
      recommendedTopics: weakTopics.slice(0, 6),
      suggestedCourses: recommendedCourses,
      suggestedExercises: [
        'Daily 15-minute Chapter Drill on weak topics',
        'Review missed questions in your Error Notebook',
        'Schedule 3 topic blocks in your Study Planner',
      ],
    };

    const report = await prisma.diagnosticReport.create({
      data: {
        userId: user.id,
        examCategory,
        academicProfile: academicProfile ?? {},
        subjects,
        totalQuestions,
        correctCount,
        score,
        percentage,
        timeSpentSec,
        subjectBreakdown: subjectStats,
        weakTopics,
        strongTopics,
        recommendations,
      },
    });

    await createNotification({
      userId: user.id,
      title: 'Diagnostic Assessment Report Ready',
      message: `Scored ${correctCount}/${totalQuestions} (${percentage}%). View your personalised roadmap.`,
      type: 'TEST',
      category: 'ACADEMIC',
      link: '/student/diagnostic',
    });

    return NextResponse.json({ report }, { status: 201 });
  } catch (error) {
    console.error('Diagnostic POST error:', error);
    return NextResponse.json({ error: 'Failed to evaluate diagnostic test' }, { status: 500 });
  }
}
