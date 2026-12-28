import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { AlertCircle, ArrowRight, ExternalLink } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

export const metadata: Metadata = pageMetadata({
  title: 'Exam Results & Official Result Portals',
  description: 'Official result portals for CBSE, Tamil Nadu Board, JEE, NEET and other examinations.',
  path: '/results',
});

const officialLinks = [
  { label: 'JEE Main', url: 'https://jeemain.nta.nic.in/', source: 'National Testing Agency' },
  { label: 'NEET UG', url: 'https://neet.nta.nic.in/', source: 'National Testing Agency' },
];

export default function ResultsPage() {
  return (
    <>
      <Navbar />
      <main>
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Results"}]}
          badge="Global Minds Academy"
          title="Exam results & official portals"
          text="Use the relevant examination authority for official results, dates and eligibility information."
          actions={[{"label":"Explore examinations","href":"/entrance-exams","accent":true},{"label":"Ask the academy","href":"/contact"}]}
        />

        <section className="section-padding">
          <div className="container-wide max-w-4xl">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6 mb-10">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-semibold text-amber-900 mb-1"><T>Student results</T></h2>
                  <p className="text-sm leading-relaxed text-amber-800">
                    <T>Global Minds Academy does not currently publish student result listings on this page.
                    Any future achievements will be published only after verification and appropriate consent.</T>
                  </p>
                </div>
              </div>
            </div>

            <h2 className="section-title text-center mb-3"><T>Official Exam Websites</T></h2>
            <p className="text-center text-slate-600 mb-8">
              <T>Exam schedules and result links may change. Confirm the latest information with the official authority.</T>
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {officialLinks.map((item) => (
                <a
                  key={item.label}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-400 hover:shadow-md"
                >
                  <span>
                    <span className="block font-semibold text-slate-900"><T>{item.label}</T></span>
                    <span className="mt-1 block text-sm text-slate-500"><T>{item.source}</T></span>
                  </span>
                  <ExternalLink className="h-4 w-4 shrink-0 text-blue-600" />
                </a>
              ))}
            </div>
          </div>
        </section>

        <section className="section-padding bg-slate-50">
          <div className="container-wide text-center">
            <h2 className="section-title mb-3"><T>Continue Your Preparation</T></h2>
            <p className="text-slate-600 max-w-xl mx-auto mb-7">
              <T>Browse available study resources or explore preparation information for entrance exams.</T>
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/student/practice" className="btn-primary">
                <T>Student Practice</T>{' '}<ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/entrance-exams" className="btn-secondary"><T>View Entrance Exams</T></Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
