import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import PortalShell from '@/components/portal/PortalShell';
import type { PortalNavGroup } from '@/components/portal/PortalNav';

export const metadata: Metadata = {
  title: 'Student Portal',
  robots: { index: false, follow: false },
};

const studentNav: PortalNavGroup[] = [
  {
    items: [
      { icon: 'dashboard', label: 'Dashboard', href: '/student/dashboard', tab: 'Home' },
      { icon: 'pulse', label: 'Learning Pulse', href: '/student/pulse' },
      { icon: 'schedule', label: 'My Schedule', href: '/student/schedule' },
    ],
  },
  {
    title: 'Learn',
    items: [
      { icon: 'courses', label: 'My Courses', href: '/student/courses', tab: 'Courses' },
      { icon: 'doubts', label: 'Doubts & AI Tutor', href: '/student/doubts' },
      { icon: 'planner', label: 'Study Planner', href: '/student/planner' },
      { icon: 'diary', label: 'Class Diary', href: '/student/diary' },
      { icon: 'leaderboard', label: 'Leaderboard', href: '/student/leaderboard' },
      { icon: 'surveys', label: 'Surveys', href: '/student/surveys' },
      { icon: 'syllabus', label: 'Syllabus Tracker', href: '/student/syllabus' },
      { icon: 'flashcards', label: 'Flashcards', href: '/student/flashcards' },
      { icon: 'forum', label: 'Class Forum', href: '/student/forum' },
      { icon: 'ranks', label: 'Test Ranks', href: '/student/ranks' },
      { icon: 'remarks', label: 'Teacher Remarks', href: '/student/remarks' },
      { icon: 'books', label: 'My Books', href: '/student/books' },
      { icon: 'library', label: 'Study Library', href: '/student/library' },
      { icon: 'leave', label: 'Leave', href: '/student/leave' },
      { icon: 'feedback', label: 'Course Feedback', href: '/student/feedback' },
      { icon: 'events', label: 'Activities', href: '/student/activities' },
      { icon: 'messages', label: 'Messages', href: '/student/messages' },
    ],
  },
  {
    title: 'Assess',
    items: [
      { icon: 'tests', label: 'Tests & Exams', href: '/student/tests', tab: 'Tests' },
      { icon: 'assignments', label: 'Assignments', href: '/student/assignments', tab: 'Tasks' },
      { icon: 'practice', label: 'Question Bank', href: '/student/practice' },
      { icon: 'diagnostic', label: 'Diagnostic Test', href: '/student/diagnostic' },
    ],
  },
  {
    title: 'Records',
    items: [
      { icon: 'attendance', label: 'Attendance', href: '/student/attendance' },
      { icon: 'report', label: 'Report Card', href: '/student/report' },
      { icon: 'certificates', label: 'Certificates', href: '/student/certificates' },
      { icon: 'fees', label: 'Fees & Invoices', href: '/student/fees' },
    ],
  },
  {
    title: 'Account',
    items: [
      { icon: 'idcard', label: 'ID Card', href: '/student/documents' },
      { icon: 'helpdesk', label: 'Help Desk', href: '/student/helpdesk' },
      { icon: 'notifications', label: 'Notifications', href: '/student/notifications' },
      { icon: 'profile', label: 'My Profile', href: '/student/profile' },
    ],
  },
];

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/student/dashboard');
  if (user.role !== 'STUDENT') {
    if (user.role === 'PARENT') redirect('/parent/dashboard');
    if (['TEACHER', 'MENTOR'].includes(user.role)) redirect('/teacher/dashboard');
    redirect('/login');
  }

  return (
    <PortalShell
      portalName="Student Portal"
      homeHref="/student/dashboard"
      notificationsHref="/student/notifications"
      user={user}
      groups={studentNav}
    >
      {children}
    </PortalShell>
  );
}
