import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import FaqBlock from '@/components/seo/FaqBlock';
import { pageMetadata } from '@/lib/seo';
import { PAGE_FAQS } from '@/data/seo/pageFaqs';
import prisma from '@/lib/db';
import { CheckCircle2, ArrowRight, BookOpen, Target, Clock, FileText } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import FaqSection from '@/components/layout/FaqSection';
import BenefitCards from '@/components/layout/BenefitCards';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = pageMetadata({
  title: "JEE Main Coaching in Chennai (Perumbakkam, OMR) — Global Minds Academy",
  description: "JEE Main preparation in Perumbakkam, Chennai: Class 11, Class 12 and dropper batches, chapter-wise practice, timed mocks and error analysis. Small batches of up to 15. Free demo class.",
  path: '/jee-main',
});

const subjects = [
  { name: 'Physics', topics: ['Mechanics', 'Thermodynamics', 'Electrostatics', 'Optics', 'Modern Physics', 'Waves & Sound'] },
  { name: 'Chemistry', topics: ['Physical Chemistry', 'Organic Chemistry', 'Inorganic Chemistry', 'Electrochemistry', 'Chemical Bonding'] },
  { name: 'Mathematics', topics: ['Algebra', 'Calculus', 'Coordinate Geometry', 'Trigonometry', 'Vectors & 3D', 'Probability'] },
];

const examPattern = [
  { paper: 'Paper 1 — B.E. / B.Tech', subjects: 'Physics, Chemistry, Mathematics', questions: '75 compulsory Q (20 MCQ + 5 Numerical per subject)', marks: '300 marks', duration: '3 hours' },
  { paper: 'Paper 2A — B.Arch', subjects: 'Mathematics, Aptitude, Drawing', questions: '77–82 questions (per NTA bulletin)', marks: '400 marks', duration: '3 hours' },
  { paper: 'Paper 2B — B.Planning', subjects: 'Mathematics, Aptitude, Planning', questions: '100–105 questions (per NTA bulletin)', marks: '400 marks', duration: '3 hours' },
];

export default async function JEEMainPage() {
  let dbExam: { academicYear: string | null; examPattern: string | null } | null = null;
  try {
    dbExam = await prisma.examCatalogue.findUnique({
      where: { slug: 'jee-main' },
      select: { academicYear: true, examPattern: true },
    });
  } catch {
    // Non-fatal fallback
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        {/* Hero — Premium Light Theme */}
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Entrance Exams","href":"/entrance-exams"},{"label":"JEE Main"}]}
          badge="Engineering Entrance"
          icon="target"
          title="JEE Main Preparation"
          text="A national entrance-examination resource covering subject preparation, B.E./B.Tech and architecture/planning pathways, revision planning and official updates."
          actions={[{"label":"Apply for admission","href":"/admissions","accent":true},{"label":"Ask about preparation","href":"/contact"}]}
        />

        <BenefitCards
          items={[{"icon":"target","title":"Concept clarity","text":"Build a strong foundation in Physics, Chemistry and Mathematics."},{"icon":"book-open","title":"Chapter practice","text":"Work through current syllabus topics with increasing difficulty."},{"icon":"file-text","title":"Official resources","text":"Compare preparation plans with the latest NTA notification and syllabus."},{"icon":"clock","title":"Timed preparation","text":"Use mock work to improve selection, speed and error review."}]}
        />

      {/* Exam pattern */}
      <section className="section-padding bg-white">
        <div className="container-wide">
          <h2 className="section-title mb-2"><T>Exam Pattern</T></h2>
          <p className="text-gray-500 mb-8 text-sm">
            {dbExam?.examPattern && <span className="block text-brand-700 font-medium mb-1"><T>Verified</T>{' '}<T>{dbExam.academicYear || 'Current'}</T>{' '}<T>Cycle:</T>{' '}<T>{dbExam.examPattern}</T></span>}
            <T>Based on the official NTA exam pattern (no optional Section B choices). Always verify the current year&apos;s pattern from the official JEE Main notification at</T>{' '}
            <a href="https://jeemain.nta.nic.in/" target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline"><T>jeemain.nta.nic.in</T></a>.
          </p>
          <div className="grid md:grid-cols-3 gap-5">
            {examPattern.map((p) => (
              <div key={p.paper} className="card p-6">
                <h3 className="font-display font-bold text-gray-900 text-sm mb-4 leading-snug"><T>{p.paper}</T></h3>
                <dl className="space-y-2 text-sm">
                  {[
                    { label: 'Subjects', value: p.subjects },
                    { label: 'Questions', value: p.questions },
                    { label: 'Total Marks', value: p.marks },
                    { label: 'Duration', value: p.duration },
                  ].map((item) => (
                    <div key={item.label} className="flex justify-between gap-2">
                      <dt className="text-gray-500"><T>{item.label}</T></dt>
                      <dd className="text-gray-900 font-medium text-right"><T>{item.value}</T></dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Syllabus */}
      <section className="section-padding bg-gray-50">
        <div className="container-wide">
          <h2 className="section-title mb-2"><T>Syllabus Overview</T></h2>
          <p className="text-gray-500 mb-8 text-sm">
            <T>Key topic areas. For the complete official syllabus refer to the NTA notification.</T>
          </p>
          <div className="grid md:grid-cols-3 gap-6">
            {subjects.map((sub) => (
              <div key={sub.name} className="card p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-brand-100 flex items-center justify-center">
                    <BookOpen className="w-5 h-5 text-brand-600" />
                  </div>
                  <h3 className="font-display font-bold text-gray-900"><T>{sub.name}</T></h3>
                </div>
                <ul className="space-y-2">
                  {sub.topics.map((t) => (
                    <li key={t} className="flex items-center gap-2 text-sm text-gray-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-brand-500 shrink-0" />
                      <T>{t}</T>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Preparation tips */}
      <section className="section-padding bg-white">
        <div className="container-wide">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div>
              <h2 className="section-title mb-6"><T>Our Preparation Approach</T></h2>
              <div className="space-y-4">
                {[
                  { icon: Target, title: 'Concept Clarity First', desc: 'Strong fundamentals over shortcuts. We build deep conceptual understanding aligned with NCERT and beyond.' },
                  { icon: FileText, title: 'Chapter-wise Practice', desc: 'Structured question banks with increasing difficulty — easy to very hard — with detailed explanations.' },
                  { icon: Clock, title: 'Timed Mock Tests', desc: 'Full-length JEE Main pattern mocks with NTA-style interface, automatic scoring, and performance analytics.' },
                  { icon: BookOpen, title: 'Error Analysis', desc: 'Identify weak topics through our analytics dashboard and get targeted revision recommendations.' },
                ].map((item) => (
                  <div key={item.title} className="flex gap-4">
                    <div className="w-10 h-10 rounded-xl bg-brand-100 flex items-center justify-center flex-shrink-0">
                      <item.icon className="w-5 h-5 text-brand-600" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-gray-900 text-sm"><T>{item.title}</T></h3>
                      <p className="text-sm text-gray-600 mt-0.5"><T>{item.desc}</T></p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex gap-3 mt-8">
                <Link href="/admissions" className="btn-primary"><T>Enrol Now</T></Link>
                <Link href="/admissions" className="btn-secondary"><T>Explore Admissions</T></Link>
              </div>
            </div>
          </div>
        </div>
      </section>
        <FaqSection
          title="JEE Main FAQs"
          items={[{"q":"Who conducts JEE Main?","a":"JEE Main is conducted by the National Testing Agency (NTA). Confirm the latest conducting process, dates and notices from the official NTA website."},{"q":"Which courses can JEE Main lead to?","a":"JEE Main is associated with engineering, architecture and planning admission pathways in participating institutions. Eligibility and course options depend on the current official notification."},{"q":"Which subjects are covered?","a":"The standard B.E./B.Tech pathway covers Physics, Chemistry and Mathematics. Architecture and planning papers include additional subjects or aptitude components."},{"q":"How should I begin preparation?","a":"Start with the current syllabus, build NCERT and core concept clarity, practise chapter questions, review errors and schedule timed mock tests."},{"q":"Can JEE Main eligibility rules change?","a":"Yes. Qualifying examinations, age or attempt rules, domicile requirements and category provisions must be checked in the current information bulletin."},{"q":"Are the numbers shown here guaranteed?","a":"No. Exam patterns and numbers are variable. Use this page as an orientation and verify the current details on jeemain.nta.nic.in."}]}
        />
      </main>
      <FaqBlock faqs={PAGE_FAQS["jee-main"]} />
      <Footer />
    </div>
  );
}
