import Link from 'next/link';
import { ArrowRight, type LucideIcon } from 'lucide-react';
import clsx from 'clsx';

export function Hero({ eyebrow, title, subtitle, children }: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-gradient-to-br from-brand-900 to-brand-600 p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-7">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-white/70">{eyebrow}</p>
        <h1 className="mt-1 font-display font-bold !text-white">{title}</h1>
        <p className="mt-1 max-w-xl text-sm text-white/80">{subtitle}</p>
      </div>
      {children && <div className="flex shrink-0 flex-wrap gap-2">{children}</div>}
    </section>
  );
}

export function HeroAction({ href, primary, children }: { href: string; primary?: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={clsx(
        'inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 text-sm font-semibold',
        primary ? 'bg-white text-brand-900 hover:bg-brand-50' : 'border border-white/35 text-white hover:bg-white/10',
      )}
    >
      {children}
    </Link>
  );
}

const TONES = {
  teal: 'bg-brand-50 text-brand-700',
  gold: 'bg-accent-50 text-accent-700',
  red: 'bg-red-50 text-red-700',
  slate: 'bg-slate-100 text-slate-600',
};

export function StatTile({ icon: Icon, label, value, hint, href, tone = 'teal' }: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: string;
  href: string;
  tone?: keyof typeof TONES;
}) {
  return (
    <Link href={href} className="card block p-4 sm:p-5">
      <span className={clsx('flex h-9 w-9 items-center justify-center rounded-lg', TONES[tone])}>
        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
      </span>
      <span className="mt-3 block font-display text-2xl font-bold text-gray-900">{value}</span>
      <span className="block text-sm text-gray-600">{label}</span>
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </Link>
  );
}

export function ActionTile({ icon: Icon, title, description, href }: {
  icon: LucideIcon;
  title: string;
  description: string;
  href: string;
}) {
  return (
    <Link href={href} className="card group flex items-center gap-3 p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-gray-900">{title}</span>
        <span className="block text-xs text-gray-500">{description}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-gray-300 group-hover:text-brand-600" aria-hidden="true" />
    </Link>
  );
}
