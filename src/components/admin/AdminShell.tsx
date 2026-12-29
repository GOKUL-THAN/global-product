'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter, useSelectedLayoutSegment } from 'next/navigation';
import {
  Activity, BarChart3, Bell, BookOpen, CalendarDays, ClipboardCheck, CreditCard, FileText, GraduationCap,
  Layers, LayoutTemplate, LogOut, Menu, MessageSquare, Quote, Settings, Shield, ShieldAlert, Eye, ClipboardList, Users, X, type LucideIcon,
} from 'lucide-react';
import AdminErrorToast from './AdminErrorToast';
import CommandPalette from '@/components/pulse/CommandPalette';

const ICONS: Record<string, LucideIcon> = {
  Activity, BarChart3, Bell, BookOpen, CalendarDays, ClipboardCheck, CreditCard, FileText, GraduationCap,
  Layers, LayoutTemplate, MessageSquare, Quote, Settings, Shield, ShieldAlert, Eye, ClipboardList, Users,
};

export interface AdminNavGroup {
  title: string;
  items: { label: string; href: string; icon: string }[];
}

export default function AdminShell({ groups, user, children }: {
  groups: AdminNavGroup[];
  user: { name: string; role: string };
  children: React.ReactNode;
}) {
  // The segment, not the address: the admin site's URLs have no "/admin" prefix.
  const segment = useSelectedLayoutSegment() ?? '';
  const current = segment === 'dashboard' ? '/' : `/${segment}`;
  // Links here are written without "/admin". The admin site adds it itself; other addresses need it.
  const router = useRouter();
  const prefix = /^\/(super-)?admin(\/|$)/.test(usePathname() ?? '') ? '/admin' : '';
  const adminHref = (href: string) => (prefix && href === '/' ? prefix : `${prefix}${href}`);
  const followInside = (event: React.MouseEvent) => {
    if (!prefix || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = (event.target as HTMLElement).closest('a');
    const href = link?.getAttribute('href');
    if (!href?.startsWith('/') || /^\/(api|admin|super-admin)(\/|\?|$)/.test(href) || link?.hasAttribute('data-site')) return;
    event.preventDefault();
    router.push(adminHref(href));
  };
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [current]);

  const title = groups.flatMap((g) => g.items).find((item) => item.href === current)?.label ?? 'Admin';

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.assign('/login');
  };

  return (
    <div className="admin-shell" onClickCapture={followInside}>
      <AdminErrorToast />
      {open && <button type="button" className="admin-backdrop" aria-label="Close menu" onClick={() => setOpen(false)} />}

      <aside className={`admin-sidebar ${open ? 'is-open' : ''}`}>
        <Link href={adminHref('/')} className="admin-brand">
          <span className="rounded-xl bg-white px-2 py-1"><Image src="/logo-new.png" alt="Global Minds Academy" width={120} height={30} priority /></span>
          <span className="admin-brand-tag">Admin</span>
        </Link>
        <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto px-3 pb-4">
          {groups.map((group) => (
            <div key={group.title} className="mt-5">
              <p className="admin-nav-title">{group.title}</p>
              {group.items.map((item) => {
                const Icon = ICONS[item.icon] ?? FileText;
                const active = item.href === current;
                return (
                  <Link key={item.href} href={adminHref(item.href)} aria-current={active ? 'page' : undefined} className={`admin-nav-link ${active ? 'is-active' : ''}`}>
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button type="button" className="admin-icon-btn admin-menu-btn" onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <p className="font-display font-bold text-slate-900">{title}</p>
          <div className="ml-auto flex items-center gap-3">
            <CommandPalette
              items={groups.flatMap((group) => group.items.map((item) => ({ label: item.label, href: adminHref(item.href), group: group.title })))}
              className="admin-icon-btn"
            />
            <span className="admin-avatar">{user.name[0]}</span>
            <div className="hidden sm:block leading-tight">
              <p className="text-sm font-semibold text-slate-800">{user.name}</p>
              <p className="text-[11px] uppercase tracking-wide text-slate-500">{user.role}</p>
            </div>
            <button type="button" onClick={logout} className="admin-icon-btn" aria-label="Log out" title="Log out"><LogOut className="h-4 w-4" /></button>
          </div>
        </header>
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
