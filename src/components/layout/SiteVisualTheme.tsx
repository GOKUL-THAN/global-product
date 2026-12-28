'use client';

import { usePathname, useSelectedLayoutSegment } from 'next/navigation';
import ScrollReveal from '@/components/media/ScrollReveal';

type Topic =
  | 'learning'
  | 'school'
  | 'exams'
  | 'languages'
  | 'courses'
  | 'pathways'
  | 'support'
  | 'resources'
  | 'portal'
  | 'documents';

function getTopic(pathname: string | null): Topic {
  if (!pathname || pathname === '/') return 'learning';

  const root = pathname.split('/').filter(Boolean)[0];
  if (!root) return 'learning';

  if (['boards', 'classes', 'school-tuition', 'subjects'].includes(root)) return 'school';
  if ([
    'jee', 'jee-main', 'jee-advanced', 'neet', 'neet-pg', 'entrance-exams',
    'answer-keys', 'olympiads', 'diagnostic-test',
  ].includes(root)) return 'exams';
  if (root === 'languages') return 'languages';
  if (root === 'courses') return 'courses';
  if (['contact', 'login', 'register', 'forgot-password', 'reset-password', 'verify-email'].includes(root)) {
    return 'support';
  }
  if (['about', 'admissions', 'teachers', 'activities', 'career-paths', 'batches', 'online-learning', 'offline-classes'].includes(root)) {
    return 'pathways';
  }
  if (['study-planner', 'college-guide', 'practice', 'results', 'search'].includes(root)) {
    return 'resources';
  }
  if (['student', 'parent', 'teacher', 'admin'].includes(root)) return 'portal';
  if (['privacy', 'terms', 'refund-policy', 'cookie-policy', 'content-licensing', 'accessibility'].includes(root)) {
    return 'documents';
  }

  return 'learning';
}

export default function SiteVisualTheme({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // On the admin site the address has no "/admin", so go by the rendered route.
  const segment = useSelectedLayoutSegment();
  const topic = segment === 'admin' ? 'portal' : getTopic(pathname);

  return (
    <div id="site-visual-theme" data-topic={topic} data-audience={topic === 'portal' ? 'portal' : 'public'} data-page={pathname?.split('/').filter(Boolean).slice(0, 2).join('-') || 'home'} className="flex min-h-screen flex-col">
      {children}
      <ScrollReveal />
    </div>
  );
}
