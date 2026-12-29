import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { ADMIN_PANEL_ROLES, hasPermission, type Permission } from '@/lib/rbac';
import AdminShell from '@/components/admin/AdminShell';
import './admin.css';

type NavItem = { label: string; href: string; icon: string; permission?: Permission };

// Links have no "/admin" prefix: the admin host adds it (see middleware.ts).
const adminNav: { title: string; items: NavItem[] }[] = [
  { title: 'Overview', items: [
    { label: 'Dashboard', href: '/', icon: 'BarChart3' },
    { label: 'Command Center', href: '/command', icon: 'Activity', permission: 'monitoring:read' },
    { label: 'Leave Requests', href: '/leave', icon: 'ClipboardList', permission: 'monitoring:read' },
    { label: 'Study Library', href: '/library', icon: 'BookOpen', permission: 'courses:publish' },
    { label: 'Course Feedback', href: '/feedback', icon: 'Quote', permission: 'courses:publish' },
    { label: 'Reports & Exports', href: '/reports', icon: 'FileText', permission: 'monitoring:read' },
    { label: 'Schedule & Events', href: '/schedule', icon: 'CalendarDays', permission: 'monitoring:read' },
    { label: 'Enquiries & Admissions', href: '/enquiries', icon: 'MessageSquare', permission: 'enquiries:read' },
  ] },
  { title: 'Website', items: [
    { label: 'Website Content', href: '/content', icon: 'LayoutTemplate', permission: 'cms:manage' },
    { label: 'Page Text', href: '/text', icon: 'FileText', permission: 'cms:manage' },
    { label: 'Testimonials', href: '/testimonials', icon: 'Quote', permission: 'testimonials:manage' },
    { label: 'Announcements & Colleges', href: '/cms', icon: 'FileText', permission: 'cms:manage' },
    { label: 'Site Settings', href: '/settings', icon: 'Settings', permission: 'settings:manage' },
  ] },
  { title: 'Academics', items: [
    { label: 'Courses', href: '/courses', icon: 'BookOpen', permission: 'courses:read' },
    { label: 'Subjects & Topics', href: '/subjects', icon: 'Layers', permission: 'subjects:write' },
    { label: 'Tuitions & Batches', href: '/tuitions', icon: 'CalendarDays', permission: 'tuitions:manage' },
    { label: 'Question Bank', href: '/question-bank', icon: 'FileText', permission: 'questions:read' },
    { label: 'Tests & Mocks', href: '/tests', icon: 'ClipboardCheck', permission: 'tests:write' },
    { label: 'Exam Catalogue', href: '/exams', icon: 'GraduationCap', permission: 'exams:write' },
  ] },
  { title: 'Control Center', items: [
    { label: 'Portal Monitoring', href: '/monitoring', icon: 'Eye', permission: 'monitoring:read' },
    { label: 'Teacher Approvals', href: '/approvals', icon: 'ClipboardList', permission: 'approvals:review' },
    { label: 'Security & Alerts', href: '/security', icon: 'ShieldAlert', permission: 'admin:dashboard' },
    { label: 'SEO & Visibility', href: '/seo', icon: 'BarChart3', permission: 'monitoring:read' },
  ] },
  { title: 'Operations', items: [
    { label: 'Users & Roles', href: '/users', icon: 'Users', permission: 'users:read' },
    { label: 'Fees & Payments', href: '/payments', icon: 'CreditCard', permission: 'payments:read' },
    { label: 'Notifications', href: '/notifications', icon: 'Bell', permission: 'notifications:send' },
    { label: 'Audit Logs', href: '/audit-logs', icon: 'Shield', permission: 'audit:read' },
    { label: 'System Health', href: '/health', icon: 'Activity', permission: 'settings:manage' },
  ] },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || !ADMIN_PANEL_ROLES.includes(user.role)) redirect('/login');

  const groups = adminNav
    .map((group) => ({
      title: group.title,
      items: group.items
        .filter((item) => !item.permission || hasPermission(user.role, item.permission))
        .map(({ label, href, icon }) => ({ label, href, icon })),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <AdminShell groups={groups} user={{ name: user.firstName, role: user.role.replace(/_/g, ' ') }}>
      {children}
    </AdminShell>
  );
}
