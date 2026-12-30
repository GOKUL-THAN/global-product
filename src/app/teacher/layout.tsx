import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { TEACHER_PORTAL_ROLES } from '@/lib/rbac';
import PortalShell from '@/components/portal/PortalShell';
import type { PortalNavGroup } from '@/components/portal/PortalNav';

export const metadata: Metadata = {
  title: 'Instructor Portal',
  robots: { index: false, follow: false },
};

const teacherNav: PortalNavGroup[] = [
  {
    items: [
      { icon: 'dashboard', label: 'Dashboard', href: '/teacher/dashboard', tab: 'Home' },
      { icon: 'pulse', label: 'Class Radar', href: '/teacher/radar' },
      { icon: 'schedule', label: 'My Schedule', href: '/teacher/schedule' },
    ],
  },
  {
    title: 'Teach',
    items: [
      { icon: 'courses', label: 'Courses & Lessons', href: '/teacher/courses' },
      { icon: 'classes', label: 'Live Classes', href: '/teacher/classes', tab: 'Classes' },
      { icon: 'attendance', label: 'Attendance', href: '/teacher/attendance' },
      { icon: 'students', label: 'Student Roster', href: '/teacher/students' },
      { icon: 'leave', label: 'Leave Requests', href: '/teacher/leave' },
      { icon: 'library', label: 'Study Library', href: '/teacher/library' },
    ],
  },
  {
    title: 'Assess',
    items: [
      { icon: 'assignments', label: 'Assignments', href: '/teacher/assignments', tab: 'Grading' },
      { icon: 'gradebook', label: 'Gradebook', href: '/teacher/gradebook' },
      { icon: 'questions', label: 'Question Bank', href: '/teacher/question-bank' },
      { icon: 'tests', label: 'Tests & Exams', href: '/teacher/tests' },
      { icon: 'monitor', label: 'Live Exam Monitor', href: '/teacher/exam-monitor' },
    ],
  },
  {
    title: 'Connect',
    items: [
      { icon: 'doubts', label: 'Doubt Queue', href: '/teacher/doubts', tab: 'Doubts' },
      { icon: 'diary', label: 'Class Diary', href: '/teacher/diary' },
      { icon: 'meetings', label: 'Parent Meetings', href: '/teacher/meetings' },
      { icon: 'surveys', label: 'Surveys', href: '/teacher/surveys' },
      { icon: 'syllabus', label: 'Syllabus Tracker', href: '/teacher/syllabus' },
      { icon: 'flashcards', label: 'Flashcards', href: '/teacher/flashcards' },
      { icon: 'forum', label: 'Class Forum', href: '/teacher/forum' },
      { icon: 'remarks', label: 'Student Remarks', href: '/teacher/remarks' },
      { icon: 'messages', label: 'Messages', href: '/teacher/messages' },
      { icon: 'announce', label: 'Announcements', href: '/teacher/announcements' },
      { icon: 'notifications', label: 'Notifications', href: '/teacher/notifications' },
    ],
  },
  {
    title: 'Account',
    items: [
      { icon: 'staff', label: 'My Attendance', href: '/teacher/staff' },
      { icon: 'books', label: 'My Books', href: '/teacher/books' },
      { icon: 'payslips', label: 'My Payslips', href: '/teacher/payslips' },
      { icon: 'idcard', label: 'ID Card', href: '/teacher/documents' },
      { icon: 'helpdesk', label: 'Help Desk', href: '/teacher/helpdesk' },
      { icon: 'profile', label: 'My Profile', href: '/teacher/profile' },
    ],
  },
];

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/teacher/dashboard');
  if (!TEACHER_PORTAL_ROLES.includes(user.role)) {
    if (user.role === 'STUDENT') redirect('/student/dashboard');
    if (user.role === 'PARENT') redirect('/parent/dashboard');
    redirect('/login');
  }

  return (
    <PortalShell
      portalName="Faculty Portal"
      homeHref="/teacher/dashboard"
      notificationsHref="/teacher/notifications"
      user={user}
      groups={teacherNav}
    >
      {children}
    </PortalShell>
  );
}
