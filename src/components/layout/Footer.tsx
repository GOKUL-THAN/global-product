import { T } from '@/components/site/SiteText';
import Link from 'next/link';
import Image from 'next/image';
import { PhoneText, EmailText, CityText } from '@/components/site/SiteContact';

const footerLinks = {
  Programmes: [
    { label: 'School Tuition',        href: '/school-tuition' },
    { label: 'CBSE Board',            href: '/boards/cbse' },
    { label: 'IB Board',              href: '/boards/ib' },
    { label: 'IGCSE Board',           href: '/boards/igcse' },
    { label: 'JEE Preparation',       href: '/jee' },
    { label: 'JEE Main',              href: '/jee-main' },
    { label: 'JEE Advanced',          href: '/jee-advanced' },
    { label: 'NEET Preparation',      href: '/neet' },
    { label: 'Entrance Exams',        href: '/entrance-exams' },
    { label: 'Olympiads',             href: '/olympiads' },
    { label: 'Language Hub',          href: '/languages' },
  ],
  'Learning Modes': [
    { label: 'Login / Portal',         href: '/login' },
  ],
  Resources: [
    { label: 'Study Planner',         href: '/study-planner' },
    { label: 'College Guide',         href: '/college-guide' },
    { label: 'Career Paths',          href: '/career-paths' },
    { label: 'Study Guides',          href: '/blog' },
    { label: 'FAQ',                   href: '/faq' },
    { label: 'Areas We Serve',        href: '/areas-we-serve' },
    { label: 'தமிழ்',                 href: '/ta' },
  ],
  Company: [
    { label: 'About Us',              href: '/about' },
    { label: 'Admissions',            href: '/admissions' },
    { label: 'Faculty',               href: '/teachers' },
    { label: 'Results',               href: '/results' },
    { label: 'Contact',               href: '/contact' },
  ],
  Legal: [
    { label: 'Privacy Policy',        href: '/privacy' },
    { label: 'Terms of Service',      href: '/terms' },
    { label: 'Refund Policy',         href: '/refund-policy' },
    { label: 'Cookie Policy',         href: '/cookie-policy' },
    { label: 'Content Licensing',     href: '/content-licensing' },
    { label: 'Accessibility',         href: '/accessibility' },
  ],
};

export default function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-white/10 bg-[#102544] text-slate-300">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,rgba(231,173,63,0.12),transparent_28rem)]" />
      <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full border-[42px] border-white/[0.025]" />
      <div className="relative">
      <div className="container-wide section-padding">
        <div className="mb-10 flex flex-col gap-5 border-b border-white/10 pb-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="shrink-0 rounded-2xl bg-white p-2 shadow-xl shadow-black/20">
              <Image src="/logo-new.png" alt="Global Minds Academy" width={176} height={44} className="h-11 w-44" />
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-slate-300">
              <T>Building confident learners through expert tuition, focused exam preparation, and personalised support.</T>
            </p>
          </div>
          <Link href="/contact" className="btn-accent w-fit shrink-0">
            <T>Talk to our academic team</T>
          </Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8">
          {Object.entries(footerLinks).map(([title, links]) => (
            <div key={title}>
              <h3 className="font-bold text-white mb-4 text-sm tracking-wide"><T>{title}</T></h3>
              <ul className="space-y-2.5">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm text-slate-300 hover:text-accent-300 font-medium transition-colors"
                    >
                      <T>{link.label}</T>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <p>© {new Date().getFullYear()}{' '}<T>Global Minds Academy,</T>{' '}<CityText /><T>. All rights reserved.</T></p>
          <p><T>Enquiries:</T>{' '}<PhoneText /> · <EmailText /></p>
        </div>
      </div>
      </div>
    </footer>
  );
}
