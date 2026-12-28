import Link from 'next/link';
import { ArrowRight, BarChart3, Calendar, CheckCircle2, Layers, ShieldCheck, Users } from 'lucide-react';

const portals = [
  {
    icon: Layers,
    role: 'Student LMS Portal',
    description:
      'Access enrolled courses, video/PDF lessons, daily Practice Hub, Error Notebook, timed CBT mocks, study planner, and certificates.',
    href: '/login',
    cta: 'Student Login',
  },
  {
    icon: Users,
    role: 'Parent Portal',
    description:
      'Monitor your linked child’s attendance, homework status, CBT test scores, weak topics, fee invoices, and faculty messages.',
    href: '/login',
    cta: 'Parent Login',
  },
  {
    icon: BarChart3,
    role: 'Teacher Workspace',
    description:
      'Manage assigned batches, live sessions, digital attendance, assignments, question bank authoring, and student doubt tickets.',
    href: '/login',
    cta: 'Faculty Login',
  },
];

export default function PortalHighlightsSection() {
  return (
    <section className="section-padding bg-slate-950 text-white relative overflow-hidden" id="portals">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(20,184,166,0.16),transparent_55%)]" />
      <div className="container-wide relative z-10 space-y-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-300 mb-2 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4" />
              Connected Learning Portals
            </p>
            <h2 className="text-3xl sm:text-4xl font-display font-black tracking-tight">
              One Unified Platform for Students, Parents &amp; Faculty
            </h2>
            <p className="text-slate-300 mt-3 text-sm sm:text-base leading-relaxed">
              Every classroom, mock test, assignment, and attendance log synchronises automatically inside role-protected portals.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/admissions"
              className="inline-flex items-center gap-2 rounded-xl bg-accent-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-accent-400 transition"
            >
              Apply for Admission <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/study-planner"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-semibold text-white hover:border-teal-400 transition"
            >
              <Calendar className="h-4 w-4 text-teal-300" /> Study Planner
            </Link>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {portals.map((item) => (
            <div
              key={item.role}
              className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 flex flex-col justify-between gap-5 hover:border-teal-500/60 transition"
            >
              <div>
                <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-500/15 text-teal-300 border border-teal-500/30">
                  <item.icon className="h-5 w-5" />
                </span>
                <h3 className="font-display text-lg font-bold mb-2">{item.role}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{item.description}</p>
              </div>
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Role-Protected
                </span>
                <Link
                  href={item.href}
                  className="inline-flex items-center gap-1 text-xs font-bold text-teal-300 hover:text-white"
                >
                  {item.cta} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
