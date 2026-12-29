import prisma from './db';
import { loadPulses } from './pulseData';

export async function getReportCard(userId: string) {
  const [student] = await loadPulses({ userId }, 1);
  if (!student) return null;
  const [courses, tests, assignments] = await Promise.all([
    prisma.enrolment.findMany({ where: { userId }, orderBy: { enrolledAt: 'desc' }, include: { course: { select: { title: true } } } }),
    prisma.testAttempt.findMany({ where: { userId, status: { in: ['SUBMITTED', 'GRADED'] } }, orderBy: { createdAt: 'desc' }, take: 15, include: { test: { select: { title: true } } } }),
    prisma.assignmentSubmission.findMany({ where: { userId }, orderBy: { submittedAt: 'desc' }, take: 15, include: { assignment: { select: { title: true, totalMarks: true } } } }),
  ]);
  return { student, courses, tests, assignments };
}
