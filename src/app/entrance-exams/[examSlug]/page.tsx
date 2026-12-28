import { T } from '@/components/site/SiteText';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import { notFound } from 'next/navigation';
import prisma from '@/lib/db';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import DetailHero from '@/components/layout/DetailHero';
import Link from 'next/link';
import { ArrowRight, ExternalLink, GraduationCap, AlertCircle, CheckCircle2, BookOpen, FileText, BarChart3, ClipboardCheck, Phone } from 'lucide-react';
import { PhoneLink, PhoneText } from '@/components/site/SiteContact';

import { EXAM_LANDING_PAGES } from '@/data/seo/canonicals';

interface ExamDetail {
  id: string; name: string; shortName: string; slug: string; category: string;
  conductingAuth: string | null; officialWebsite: string | null; description: string | null;
  eligibility: string | null; examPattern: string | null; syllabus: string | null;
  applicationOpen: string | null; applicationClose: string | null; examDate: string | null;
  resultDate: string | null; academicYear: string | null; status: string; feeInfo: string | null;
  prepRoadmap: string | null;
}

interface PageProps { params: Promise<{ examSlug: string }>; }

async function getExam(slug: string): Promise<ExamDetail | null> {
  // Query the database directly rather than fetching our own API over HTTP,
  // which broke whenever NEXT_PUBLIC_APP_URL did not match the running host.
  try {
    const exam = await prisma.examCatalogue.findFirst({
      where: { slug, category: { not: 'SCHOLARSHIP', mode: 'insensitive' } },
    });
    // Serialise dates to strings to keep the same shape the API returned.
    return exam ? (JSON.parse(JSON.stringify(exam)) as ExamDetail) : null;
  } catch (err) {
    console.error('[entrance-exams] getExam failed for slug', slug, err);
    return null;
  }
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return 'TBA — verify from official website';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

const CATEGORY_LABEL: Record<string, string> = {
  ENGINEERING: 'Engineering Entrance', MEDICAL: 'Medical Entrance',
  UNIVERSITY: 'University Entrance', PROFESSIONAL: 'Professional Entrance', OLYMPIAD: 'Olympiad',
};

const CATEGORY_COLOR: Record<string, string> = {
  ENGINEERING: 'from-midnight-950 via-electric-700 to-electric-500', MEDICAL: 'from-midnight-950 via-cyan-800 to-electric-500',
  UNIVERSITY: 'from-midnight-950 via-violet-800 to-purple-500', PROFESSIONAL: 'from-midnight-950 via-electric-700 to-electric-500', OLYMPIAD: 'from-midnight-950 via-amber-700 to-amber-500',
};

const GMA_OFFERINGS: Record<string, { offer: string[]; subjects: string[] }> = {
  ENGINEERING: {
    offer: ['Complete Physics, Chemistry & Mathematics courses (JEE-level)', 'Chapter-wise DPPs after every class', 'Weekly chapter tests in JEE pattern', 'Full-length mock exams with All India Rank prediction', 'Previous year papers (10 years) with detailed solutions', 'Error analysis sessions after every test', 'Small batches — maximum 15 students'],
    subjects: ['Physics', 'Chemistry', 'Mathematics'],
  },
  MEDICAL: {
    offer: ['Complete Biology, Physics & Chemistry courses (NEET-level)', 'NCERT-first strategy — word-by-word revision', 'Biology diagram bank (200+ NCERT diagrams)', 'Chapter-wise DPPs and PYQ analysis', 'Full-length NEET pattern mock tests (3h 20m)', 'Previous year papers (10 years) with solutions', 'Small batches — maximum 15 students'],
    subjects: ['Biology (Botany + Zoology)', 'Physics', 'Chemistry'],
  },
  UNIVERSITY: {
    offer: ['Domain-subject coaching for selected university courses', 'General Test aptitude preparation (Reasoning, Quantitative, GK)', 'English Language and comprehension skills', 'Mock tests in exam pattern', 'Previous year papers and analysis', 'Application and eligibility guidance'],
    subjects: ['Domain Subject', 'General Test (Aptitude)', 'English Language'],
  },
  PROFESSIONAL: {
    offer: ['Subject-specific coaching for the examination', 'Aptitude and reasoning preparation', 'English language and comprehension skills', 'Mock tests timed to exam duration', 'Previous year papers with detailed solutions', 'Application and eligibility guidance'],
    subjects: ['General Aptitude', 'Subject-Specific Sections', 'English Language'],
  },
  OLYMPIAD: {
    offer: ['Advanced problem-solving beyond school syllabus', 'Mock Olympiad tests in exam format', 'Topic-wise worksheets and worked examples', 'Weakness analysis and targeted practice', 'Previous year Olympiad papers'],
    subjects: ['Advanced Mathematics', 'Science (Physics / Chemistry / Biology)', 'Reasoning & Aptitude'],
  },
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { examSlug } = await params;
  const exam = await getExam(examSlug);
  if (!exam) return { title: 'Exam Not Found' };
  return pageMetadata({
    title: `${exam.name} — Eligibility, Pattern, Syllabus & Preparation`,
    description: `${exam.name}: eligibility, exam pattern, syllabus, key dates and official website. ${exam.description ?? ''}`.trim().slice(0, 158),
    path: EXAM_LANDING_PAGES[examSlug] ?? `/entrance-exams/${examSlug}`,
  });
}

export default async function ExamDetailPage({ params }: PageProps) {
  const { examSlug } = await params;
  const exam = await getExam(examSlug);

  if (!exam) {
    notFound();
  }

  const gradient = CATEGORY_COLOR[exam.category] ?? 'from-midnight-950 via-electric-700 to-electric-500';
  const offering = GMA_OFFERINGS[exam.category] ?? GMA_OFFERINGS['PROFESSIONAL'];

  return (
    <>
      <Navbar />
      <main>
        {/* Hero */}
        <DetailHero
          gradient={gradient}
          crumbs={[{ label: 'Home', href: '/' }, { label: 'Entrance Exams', href: '/entrance-exams' }, { label: exam.name }]}
          badge={CATEGORY_LABEL[exam.category] ?? exam.category}
          title={exam.name}
          text={exam.description ?? undefined}
          chips={exam.conductingAuth ? [`Conducting authority: ${exam.conductingAuth}`] : []}
          actions={[
            { label: 'Ask about preparation', href: '/contact', accent: true, arrow: true },
            { label: 'View all exams', href: '/entrance-exams' },
            ...(exam.officialWebsite ? [{ label: 'Official website', href: exam.officialWebsite, external: true }] : []),
          ]}
        />

        <section className="section-padding bg-white">
          <div className="container-wide max-w-4xl">
            <div className="grid md:grid-cols-2 gap-8 mb-12">
              {/* Key Dates */}
              <div className="card p-6">
                <h2 className="text-lg font-display font-bold text-gray-900 mb-5"><T>Key Dates</T></h2>
                <div className="space-y-3">
                  {[
                    { label: 'Application Opens', value: formatDate(exam.applicationOpen) },
                    { label: 'Application Closes', value: formatDate(exam.applicationClose) },
                    { label: 'Exam Date', value: formatDate(exam.examDate) },
                    { label: 'Result Date', value: formatDate(exam.resultDate) },
                  ].map(({ label, value }) => (
                    <div key={label} className="flex justify-between items-start py-2 border-b border-gray-50 last:border-0 gap-2">
                      <span className="text-sm text-gray-500 shrink-0"><T>{label}</T></span>
                      <span className="text-sm font-medium text-gray-800 text-right"><T>{value}</T></span>
                    </div>
                  ))}
                  {exam.academicYear && (
                    <div className="flex justify-between items-center py-2">
                      <span className="text-sm text-gray-500"><T>Academic Year</T></span>
                      <span className="text-sm font-medium text-gray-800"><T>{exam.academicYear}</T></span>
                    </div>
                  )}
                </div>
                <div className="mt-4 p-3 bg-amber-50 rounded-xl">
                  <p className="text-xs text-amber-700"><T>Dates are indicative — always verify from the official website before applying.</T></p>
                </div>
              </div>

              {/* Quick Info */}
              <div className="card p-6">
                <h2 className="text-lg font-display font-bold text-gray-900 mb-5"><T>Quick Info</T></h2>
                <div className="space-y-3">
                  <div className="flex justify-between items-center py-2 border-b border-gray-50">
                    <span className="text-sm text-gray-500"><T>Category</T></span>
                    <span className="text-sm font-medium text-gray-800"><T>{CATEGORY_LABEL[exam.category] ?? exam.category}</T></span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-gray-50">
                    <span className="text-sm text-gray-500"><T>Status</T></span>
                    <span className="text-sm font-medium text-gray-800"><T>{exam.status.replace(/_/g, ' ')}</T></span>
                  </div>
                  {exam.feeInfo && (
                    <div className="flex justify-between items-center py-2 border-b border-gray-50">
                      <span className="text-sm text-gray-500"><T>Application Fee</T></span>
                      <span className="text-sm font-medium text-gray-800"><T>{exam.feeInfo}</T></span>
                    </div>
                  )}
                  {exam.conductingAuth && (
                    <div className="flex justify-between items-start py-2">
                      <span className="text-sm text-gray-500 shrink-0"><T>Conducting Body</T></span>
                      <span className="text-sm font-medium text-gray-800 text-right max-w-[60%]"><T>{exam.conductingAuth}</T></span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Eligibility */}
            {exam.eligibility && (
              <div className="card p-6 mb-8">
                <h2 className="text-lg font-display font-bold text-gray-900 mb-4"><T>Eligibility</T></h2>
                <p className="text-gray-600 text-sm leading-relaxed whitespace-pre-line"><T>{exam.eligibility}</T></p>
              </div>
            )}

            {/* Exam Pattern */}
            {exam.examPattern && (
              <div className="card p-6 mb-8">
                <h2 className="text-lg font-display font-bold text-gray-900 mb-4"><T>Exam Pattern</T></h2>
                <p className="text-gray-600 text-sm leading-relaxed whitespace-pre-line"><T>{exam.examPattern}</T></p>
              </div>
            )}
          </div>
        </section>

        {/* GMA Preparation Offering */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide max-w-4xl">
            <h2 className="section-title mb-3"><T>How GMA Prepares You for</T>{' '}<T>{exam.shortName}</T></h2>
            <p className="section-subtitle mb-10"><T>Everything included in your</T>{' '}<T>{exam.name}</T>{' '}<T>preparation at Global Minds Academy, Perumbakkam Chennai.</T></p>

            <div className="grid md:grid-cols-2 gap-6 mb-10">
              {/* Subjects covered */}
              <div className="card p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-brand-100 flex items-center justify-center">
                    <BookOpen className="w-5 h-5 text-brand-600" />
                  </div>
                  <h3 className="font-display font-bold text-gray-900"><T>Subjects Covered</T></h3>
                </div>
                <div className="flex flex-wrap gap-2">
                  {offering.subjects.map((s) => (
                    <span key={s} className="px-3 py-1.5 rounded-full bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold"><T>{s}</T></span>
                  ))}
                </div>
              </div>

              {/* Batch info */}
              <div className="card p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center">
                    <GraduationCap className="w-5 h-5 text-emerald-600" />
                  </div>
                  <h3 className="font-display font-bold text-gray-900"><T>Batch Info</T></h3>
                </div>
                <dl className="space-y-2 text-sm">
                  {[
                    { label: 'Batch size', value: 'Max 15 students' },
                    { label: 'Format', value: 'Offline (Perumbakkam) + Online' },
                    { label: 'Doubt sessions', value: '1:1 available, 6 days/week' },
                  ].map((item) => (
                    <div key={item.label} className="flex gap-2">
                      <dt className="text-gray-500 w-28 shrink-0"><T>{item.label}</T></dt>
                      <dd className="font-semibold text-gray-900"><T>{item.value}</T></dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            {/* What's included */}
            <div className="grid sm:grid-cols-2 gap-4">
              {offering.offer.map((item) => (
                <div key={item} className="flex items-start gap-3 bg-white rounded-xl border border-gray-100 p-4 shadow-xs">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                  <span className="text-sm text-slate-700"><T>{item}</T></span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* What We Offer strip */}
        <section className="section-padding bg-white">
          <div className="container-wide max-w-4xl">
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                { icon: BookOpen, title: 'Complete Courses', desc: 'All subjects covered chapter by chapter' },
                { icon: ClipboardCheck, title: 'Mock Tests', desc: 'Full-length exam-pattern tests with scoring' },
                { icon: FileText, title: 'Study Material', desc: 'Notes, formula sheets, PYQs with solutions' },
                { icon: BarChart3, title: 'Analytics', desc: 'Score trends, accuracy, and weak chapter tracking' },
              ].map((f, i) => (
                <div key={i} className="card-hover p-5 text-center">
                  <div className="w-10 h-10 rounded-xl bg-brand-100 flex items-center justify-center mx-auto mb-3">
                    <f.icon className="w-5 h-5 text-brand-600" />
                  </div>
                  <h3 className="font-semibold text-gray-900 text-sm mb-1"><T>{f.title}</T></h3>
                  <p className="text-xs text-gray-500"><T>{f.desc}</T></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="section-padding bg-brand-600">
          <div className="container-wide max-w-4xl text-center">
            <h2 className="text-2xl sm:text-3xl font-display font-bold text-white mb-3"><T>Start</T>{' '}<T>{exam.shortName}</T>{' '}<T>Preparation at GMA</T></h2>
            <p className="text-blue-100/80 mb-6 max-w-lg mx-auto">
              <T>Call</T>{' '}<PhoneLink className="text-white font-bold hover:underline"><PhoneText /></PhoneLink>{' '}<T>to book a free demo class or fill the enquiry form.</T>
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link href="/admissions" className="inline-flex items-center gap-2 bg-white text-brand-700 px-8 py-3 rounded-xl font-semibold hover:bg-gray-50 shadow-xl">
                <T>Enrol Now</T>{' '}<ArrowRight className="w-4 h-4" />
              </Link>
              <PhoneLink className="inline-flex items-center gap-2 border-2 border-white/30 text-white px-8 py-3 rounded-xl font-semibold hover:bg-white/10">
                <Phone className="w-4 h-4" />{' '}<T>Call Us</T>
              </PhoneLink>
            </div>
          </div>
        </section>

        {/* Disclaimer */}
        <section className="bg-gray-50 py-6">
          <div className="container-wide max-w-4xl">
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex gap-4">
              <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs text-amber-700 leading-relaxed">
                  <T>Examination dates, eligibility, fees, and patterns are subject to change.
                  Always verify from</T>{' '}<strong><T>{exam.conductingAuth || 'the official conducting authority'}</T></strong><T>.
                  Global Minds Academy is an independent preparation platform — not affiliated with any exam authority or government body.</T>
                  {exam.officialWebsite && (
                    <a href={exam.officialWebsite} target="_blank" rel="noopener noreferrer" className="ml-1 underline font-semibold"><T>Visit official website.</T></a>
                  )}
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}