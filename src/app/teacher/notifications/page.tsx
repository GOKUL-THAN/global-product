import NotificationList from '@/components/dashboard/NotificationList';

export const metadata = { title: 'Notifications' };

export default function NotificationsPage() {
  return <NotificationList title="Faculty Notifications" subtitle="Messages, submissions, and academic updates." />;
}
