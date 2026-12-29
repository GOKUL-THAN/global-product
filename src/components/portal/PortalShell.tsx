import Image from 'next/image';
import Link from 'next/link';
import MobileLogoutButton from '@/components/dashboard/MobileLogoutButton';
import NotificationBell from './NotificationBell';
import PortalNav, { type PortalNavGroup } from './PortalNav';
import CommandPalette from '@/components/pulse/CommandPalette';

interface PortalShellProps {
  portalName: string;
  homeHref: string;
  notificationsHref: string;
  user: { firstName: string; lastName: string };
  groups: PortalNavGroup[];
  children: React.ReactNode;
}

export default function PortalShell({ portalName, homeHref, notificationsHref, user, groups, children }: PortalShellProps) {
  return (
    <div className="portal-shell min-h-screen">
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-gray-200 bg-white px-4 sm:px-6">
        <Link href={homeHref} className="flex min-w-0 items-center gap-3">
          <Image src="/logo-new.png" alt="Global Minds Academy" width={132} height={33} priority className="shrink-0" />
          <span className="hidden sm:inline truncate rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
            {portalName}
          </span>
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          <CommandPalette items={groups.flatMap((group) => group.items.map((item) => ({ label: item.label, href: item.href, group: group.title })))} />
          <NotificationBell href={notificationsHref} />
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-xs font-semibold text-white">
            {user.firstName[0]}{user.lastName[0]}
          </div>
          <span className="hidden md:inline text-sm font-medium text-gray-800">{user.firstName}</span>
          <MobileLogoutButton />
        </div>
      </header>

      <div className="flex">
        <PortalNav groups={groups} portalName={portalName} />
        <main className="min-w-0 flex-1 p-4 pb-36 sm:p-6 sm:pb-36 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
