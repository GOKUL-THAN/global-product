import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import PortalShell from '@/components/portal/PortalShell';
import type { PortalNavGroup } from '@/components/portal/PortalNav';

export const metadata: Metadata = {
  title: 'Parent Portal',
  robots: { index: false, follow: false },
};

const parentNav: PortalNavGroup[] = [
  {
    items: [
      { icon: 'dashboard', label: 'Dashboard', href: '/parent/dashboard', tab: 'Home' },
      { icon: 'pulse', label: 'Child Pulse', href: '/parent/pulse' },
      { icon: 'schedule', label: 'Schedule', href: '/parent/schedule' },
    ],
  },
  {
    title: 'My child',
    items: [
      { icon: 'progress', label: 'Academic Progress', href: '/parent/progress', tab: 'Progress' },
      { icon: 'attendance', label: 'Attendance', href: '/parent/attendance', tab: 'Attendance' },
      { icon: 'assignments', label: 'Assignments', href: '/parent/assignments' },
      { icon: 'tests', label: 'Test Results', href: '/parent/test-results' },
      { icon: 'report', label: 'Report Cards', href: '/parent/report' },
      { icon: 'certificates', label: 'Achievements & Doubts', href: '/parent/achievements' },
      { icon: 'diary', label: 'Class Diary', href: '/parent/diary' },
      { icon: 'meetings', label: 'Teacher Meetings', href: '/parent/meetings' },
      { icon: 'surveys', label: 'Surveys & Consent', href: '/parent/surveys' },
      { icon: 'syllabus', label: 'Syllabus Progress', href: '/parent/syllabus' },
      { icon: 'ranks', label: 'Test Ranks', href: '/parent/ranks' },
      { icon: 'remarks', label: 'Teacher Remarks', href: '/parent/remarks' },
      { icon: 'leave', label: 'Leave', href: '/parent/leave' },
    ],
  },
  {
    title: 'Account',
    items: [
      { icon: 'children', label: 'My Children', href: '/parent/children' },
      { icon: 'fees', label: 'Fees & Receipts', href: '/parent/fees' },
      { icon: 'messages', label: 'Messages', href: '/parent/settings', tab: 'Messages' },
      { icon: 'helpdesk', label: 'Help Desk', href: '/parent/helpdesk' },
      { icon: 'notifications', label: 'Notifications', href: '/parent/notifications' },
    ],
  },
];

export default async function ParentLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login?next=/parent/dashboard');
  if (user.role !== 'PARENT') {
    if (user.role === 'STUDENT') redirect('/student/dashboard');
    if (['TEACHER', 'MENTOR'].includes(user.role)) redirect('/teacher/dashboard');
    redirect('/login');
  }

  return (
    <PortalShell
      portalName="Parent Portal"
      homeHref="/parent/dashboard"
      notificationsHref="/parent/notifications"
      user={user}
      groups={parentNav}
    >
      {children}
    </PortalShell>
  );
}
