import type { User } from '@prisma/client';
import prisma from './db';
import { loadPulses } from './pulseData';
import { isTeachingAdmin, manageableTestWhere, ownCourseWhere, ownStudentWhere } from './teacherAccess';

/** Marks for a teacher's students, and how each of their tests went. */
export async function getGradebook(user: User) {
  const students = await loadPulses(ownStudentWhere(user), 500);
  const marks = await prisma.assignmentSubmission.findMany({
    where: {
      userId: { in: students.map((s) => s.userId) },
      marks: { not: null },
      ...(isTeachingAdmin(user.role) ? {} : { assignment: { teacher: { userId: user.id } } }),
    },
    select: { userId: true, marks: true, assignment: { select: { totalMarks: true } } },
  });

  return students.map((s) => {
    const mine = marks.filter((m) => m.userId === s.userId && m.assignment.totalMarks);
    const assignmentAverage = mine.length ? Math.round(mine.reduce((sum, m) => sum + ((m.marks as number) / (m.assignment.totalMarks as number)) * 100, 0) / mine.length) : null;
    return {
      userId: s.userId, name: s.name, className: s.className, board: s.board,
      attendance: s.pulse.attendanceRate, tests: s.pulse.testAverage, assignments: assignmentAverage,
      marked: mine.length, overdue: s.pulse.assignmentsOverdue, score: s.pulse.score,
    };
  });
}

export async function getTestAnalytics(user: User) {
  const tests = await prisma.test.findMany({
    where: { AND: [manageableTestWhere(user), { attempts: { some: { status: { in: ['SUBMITTED', 'GRADED'] } } } }] },
    orderBy: { updatedAt: 'desc' }, take: 30,
    select: {
      id: true, title: true, passingMarks: true,
      questions: { select: { number: true, question: { select: { text: true } } } },
      attempts: {
        where: { status: { in: ['SUBMITTED', 'GRADED'] }, user: { studentProfile: ownStudentWhere(user) } },
        select: { scored: true, percentage: true, responses: { select: { questionNum: true, isCorrect: true } } },
      },
    },
  });

  return tests.filter((t) => t.attempts.length).map((t) => {
    const scores = t.attempts.map((a) => a.percentage).filter((p): p is number => p !== null);
    const answered = new Map<number, { wrong: number; total: number }>();
    for (const attempt of t.attempts) {
      for (const r of attempt.responses) {
        if (r.isCorrect === null) continue;
        const stat = answered.get(r.questionNum) ?? { wrong: 0, total: 0 };
        stat.total += 1;
        if (!r.isCorrect) stat.wrong += 1;
        answered.set(r.questionNum, stat);
      }
    }
    const hardest = Array.from(answered, ([number, s]) => ({ number, wrongPercent: Math.round((s.wrong / s.total) * 100), text: t.questions.find((q) => q.number === number)?.question.text ?? '' }))
      .filter((q) => q.wrongPercent > 0).sort((a, b) => b.wrongPercent - a.wrongPercent).slice(0, 3);
    return {
      id: t.id, title: t.title, attempts: t.attempts.length,
      average: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      highest: scores.length ? Math.round(Math.max(...scores)) : null,
      passed: t.passingMarks === null ? null : t.attempts.filter((a) => (a.scored ?? 0) >= (t.passingMarks as number)).length,
      hardest,
    };
  });
}

export async function courseRatings(user: User) {
  const courses = await prisma.course.findMany({
    where: { AND: [ownCourseWhere(user), { reviews: { some: { isApproved: true } } }] },
    select: { title: true, reviews: { where: { isApproved: true }, select: { rating: true } } },
  });
  return courses.map((c) => ({ title: c.title, count: c.reviews.length, rating: (c.reviews.reduce((s, r) => s + r.rating, 0) / c.reviews.length).toFixed(1) }));
}
