import NotificationList from '@/components/dashboard/NotificationList';

export const metadata = { title: 'Notifications' };

export default function NotificationsPage() {
  return <NotificationList title="Notifications" subtitle="Academic, exam, assignment, and fee updates." />;
}
