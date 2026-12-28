import NotificationList from '@/components/dashboard/NotificationList';

export const metadata = { title: 'Notifications' };

export default function NotificationsPage() {
  return <NotificationList title="Parent Notifications" subtitle="Attendance alerts, progress reports, and fee updates." />;
}
