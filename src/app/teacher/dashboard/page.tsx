import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { BookOpen, Video, ClipboardList, HelpCircle, CalendarCheck, Users, Layers } from 'lucide-react';
import { ActionTile, Hero, HeroAction, StatTile } from '@/components/portal/Widgets';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Instructor Dashboard' };

export default async function TeacherDashboardPage() {
  const user = await getCurrentUser();
  if (!user) return null;

  // Read first: writing the profile on every visit cost several extra trips.
  const teacher =
    (await prisma.teacherProfile.findUnique({ where: { userId: user.id }, select: { id: true } })) ??
    (await prisma.teacherProfile.create({ data: { userId: user.id }, select: { id: true } }));

  const isAdmin = ['ACADEMIC_ADMIN', 'SUPER_ADMIN'].includes(user.role);

  const [coursesCount, batchesCount, liveCount, openDoubts, pendingSubmissions] = await Promise.all([
    prisma.course.count({
      where: isAdmin ? {} : { OR: [{ instructorId: teacher.id }, { creatorId: user.id }] },
    }),
    prisma.batch.count({ where: isAdmin ? { status: 'ACTIVE' } : { teacherId: teacher.id } }),
    prisma.liveSession.count({
      where: {
        ...(isAdmin ? {} : { instructorId: teacher.id }),
        status: { in: ['SCHEDULED', 'LIVE'] },
        endTime: { gte: new Date() },
      },
    }),
    prisma.doubt.count({ where: { status: { in: ['OPEN', 'ASSIGNED'] } } }),
    prisma.assignmentSubmission.count({
      where: {
        status: 'SUBMITTED',
        ...(isAdmin ? {} : { assignment: { teacherId: teacher.id } }),
      },
    }),
  ]);

  const waiting = pendingSubmissions + openDoubts;

  return (
    <div className="max-w-6xl space-y-6">
      <Hero
        eyebrow="Instructor dashboard"
        title={`Welcome, ${user.firstName} ${user.lastName}`}
        subtitle={waiting ? `${pendingSubmissions} to grade and ${openDoubts} open doubts are waiting for you.` : 'Nothing is waiting for your review.'}
      >
        <HeroAction href="/teacher/attendance" primary><CalendarCheck className="h-4 w-4" /> Mark attendance</HeroAction>
        <HeroAction href="/teacher/radar">Class Radar</HeroAction>
        <HeroAction href="/teacher/classes"><Video className="h-4 w-4" /> Schedule class</HeroAction>
      </Hero>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <StatTile icon={ClipboardList} label="To grade" value={pendingSubmissions} href="/teacher/assignments" tone={pendingSubmissions ? 'gold' : 'slate'} />
        <StatTile icon={HelpCircle} label="Open doubts" value={openDoubts} href="/teacher/doubts" tone={openDoubts ? 'gold' : 'slate'} />
        <StatTile icon={Video} label="Upcoming classes" value={liveCount} href="/teacher/classes" />
        <StatTile icon={BookOpen} label="Courses" value={coursesCount} href="/teacher/courses" />
        <StatTile icon={Layers} label="Active batches" value={batchesCount} href="/teacher/students" />
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        <ActionTile icon={BookOpen} title="Courses & lessons" description="Modules, videos and study notes" href="/teacher/courses" />
        <ActionTile icon={ClipboardList} title="Assignments & grading" description="Set homework and mark it" href="/teacher/assignments" />
        <ActionTile icon={Users} title="Student roster" description="Enrolments and progress" href="/teacher/students" />
      </div>
    </div>
  );
}
