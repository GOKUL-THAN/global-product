'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Activity, Award, BarChart3, CalendarDays, CalendarOff, MonitorCheck, ClipboardPenLine, Clock, BookCopy, Contact, MessagesSquare, NotebookPen, Package, Hash, Wallet, Handshake, LifeBuoy, ListChecks, Medal, FileText, Library, Megaphone, Star, Table, Trophy, Bell, BookOpen, CalendarCheck, ClipboardCheck, ClipboardList, CreditCard,
  Database, HelpCircle, LayoutDashboard, ListTodo, Menu, MessageSquare, Target, TrendingUp,
  User, Users, Video, X, type LucideIcon,
} from 'lucide-react';
import clsx from 'clsx';

// Layouts are server components, so they name icons instead of passing components.
const ICONS = {
  dashboard: LayoutDashboard, courses: BookOpen, tests: ClipboardCheck, practice: Target,
  diagnostic: BarChart3, assignments: ClipboardList, doubts: HelpCircle, planner: ListTodo,
  attendance: CalendarCheck, certificates: Award, fees: CreditCard, notifications: Bell,
  profile: User, children: Users, progress: TrendingUp, messages: MessageSquare,
  classes: Video, students: Users, questions: Database, pulse: Activity,
  schedule: CalendarDays, monitor: MonitorCheck, leave: CalendarOff, diary: ClipboardPenLine, staff: Clock, meetings: Handshake, helpdesk: LifeBuoy, surveys: ListChecks, leaderboard: Medal, syllabus: ListTodo, ranks: Hash, flashcards: BookCopy, forum: MessagesSquare, remarks: NotebookPen, idcard: Contact, books: Package, payslips: Wallet, library: Library, feedback: Star, gradebook: Table, report: FileText, announce: Megaphone, events: Trophy,
} satisfies Record<string, LucideIcon>;

export interface PortalNavItem {
  icon: keyof typeof ICONS;
  label: string;
  href: string;
  /** Shown directly in the phone tab bar; everything else sits under "More". */
  tab?: string;
}

export interface PortalNavGroup {
  title?: string;
  items: PortalNavItem[];
}

export default function PortalNav({ groups, portalName }: { groups: PortalNavGroup[]; portalName: string }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');
  const tabs = groups.flatMap((group) => group.items).filter((item) => item.tab);
  const inMore = !tabs.some((item) => isActive(item.href));

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  const links = (dark: boolean) =>
    groups.map((group, index) => (
      <div key={group.title ?? index}>
        {group.title && (
          <p className={clsx('px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider', dark ? 'text-white/45' : 'text-gray-400')}>
            {group.title}
          </p>
        )}
        <ul className={dark ? 'space-y-0.5' : 'grid grid-cols-2 gap-2'}>
          {group.items.map((item) => {
            const Icon = ICONS[item.icon];
            const active = isActive(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={clsx(
                    'flex items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
                    dark
                      ? ['py-2', active ? 'bg-white text-brand-900' : 'text-white/75 hover:bg-white/10 hover:text-white']
                      : ['min-h-[48px] border py-2', active ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-gray-200 text-gray-700'],
                  )}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  <span className="leading-tight">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    ));

  return (
    <>
      <aside className="hidden lg:block w-60 shrink-0 self-start sticky top-16 h-[calc(100vh-64px)] overflow-y-auto overscroll-contain bg-brand-900">
        <nav className="space-y-5 p-3 pb-6 pt-5" aria-label={`${portalName} navigation`}>
          {links(true)}
        </nav>
      </aside>

      <nav
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)]"
        aria-label={`${portalName} mobile navigation`}
      >
        {tabs.map((item) => {
          const Icon = ICONS[item.icon];
          const active = isActive(item.href) && !menuOpen;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              aria-current={active ? 'page' : undefined}
              className={clsx('flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-semibold', active ? 'text-brand-700' : 'text-gray-500')}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {item.tab}
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-expanded={menuOpen}
          className={clsx('flex min-h-[56px] flex-col items-center justify-center gap-1 text-[11px] font-semibold', menuOpen || inMore ? 'text-brand-700' : 'text-gray-500')}
        >
          {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          More
        </button>
      </nav>

      {menuOpen && (
        <div className="lg:hidden fixed inset-x-0 bottom-[56px] top-16 z-[60] overflow-y-auto bg-white p-4" role="dialog" aria-label="All pages">
          <div className="space-y-5 pb-4">{links(false)}</div>
        </div>
      )}
    </>
  );
}
