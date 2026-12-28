import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import FaqBlock from '@/components/seo/FaqBlock';
import { pageMetadata } from '@/lib/seo';
import { PAGE_FAQS } from '@/data/seo/pageFaqs';
import { CheckCircle2, ArrowRight, BookOpen, Zap, Target } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import FaqSection from '@/components/layout/FaqSection';
import BenefitCards from '@/components/layout/BenefitCards';

export const metadata: Metadata = pageMetadata({
  title: "JEE Advanced Coaching in Chennai (Perumbakkam, OMR) — Global Minds Academy",
  description: "JEE Advanced preparation in Perumbakkam, Chennai: conceptual depth, problem-solving workshops and Advanced-pattern mock tests in small batches.",
  path: '/jee-advanced',
});

const papers = [
  { name: 'Paper 1', details: '3 sections — Physics, Chemistry, Mathematics. Mixed question types including MCQ (single & multiple correct), numerical value, and matching.' },
  { name: 'Paper 2', details: '3 sections — Physics, Chemistry, Mathematics. Different question type mix each year. Both papers are mandatory.' },
];

const keyDifferences = [
  'More complex problems requiring multi-step reasoning',
  'Multiple-correct MCQ questions carry partial/zero marks for partial selection',
  'Integer-type and matching questions',
  'Questions test deep conceptual understanding, not formula recall',
  'Higher time pressure per question',
  'No fixed syllabus document — questions cover a broad range of concepts and applications',
];

export default function JEEAdvancedPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        {/* Hero — Premium Light Theme */}
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"JEE","href":"/jee"},{"label":"JEE Advanced"}]}
          badge="IIT Admission Pathway"
          icon="target"
          title="JEE Advanced Preparation"
          text="A subject and strategy resource for JEE Main-qualified candidates preparing for the advanced IIT admission process."
          actions={[{"label":"Review JEE Main","href":"/jee-main","accent":true},{"label":"Ask about preparation","href":"/contact"}]}
        />

        <BenefitCards
          items={[{"icon":"target","title":"Deep concepts","text":"Develop multi-step reasoning across Physics, Chemistry and Mathematics."},{"icon":"zap","title":"Advanced problem solving","text":"Practise unfamiliar, multi-concept and numerical problems."},{"icon":"clock","title":"Time management","text":"Plan paper selection and time allocation under realistic conditions."},{"icon":"bar-chart3","title":"Error analysis","text":"Classify mistakes and revise weak concepts before the next timed attempt."}]}
        />

      {/* Eligibility note */}
      <section className="bg-amber-50 border-b border-amber-200">
        <div className="container-wide py-4">
          <p className="text-sm text-amber-800">
            <strong><T>Eligibility:</T></strong>{' '}<T>Only candidates who qualify JEE Main (top ~2.5 lakh) can appear for JEE Advanced.
            Additionally, candidates must meet the qualifying-examination criteria published for the current year.
            Always verify current eligibility criteria from</T>{' '}
            <a href="https://jeeadv.ac.in/" target="_blank" rel="noopener noreferrer" className="text-amber-900 underline"><T>jeeadv.ac.in</T></a>.
          </p>
        </div>
      </section>

      {/* Paper pattern */}
      <section className="section-padding bg-white">
        <div className="container-wide">
          <h2 className="section-title mb-2"><T>Exam Structure</T></h2>
          <p className="text-gray-500 text-sm mb-8"><T>The pattern changes annually. Verify from the official brochure before preparation.</T></p>
          <div className="grid md:grid-cols-2 gap-6 mb-8">
            {papers.map((p) => (
              <div key={p.name} className="card p-6 border-l-4 border-l-violet-500">
                <h3 className="font-display font-bold text-gray-900 mb-2"><T>{p.name}</T></h3>
                <p className="text-sm text-gray-600 leading-relaxed"><T>{p.details}</T></p>
              </div>
            ))}
          </div>

          <div className="card p-6 bg-violet-50 border-violet-200">
            <h3 className="font-display font-bold text-gray-900 mb-4 flex items-center gap-2">
              <Zap className="w-5 h-5 text-violet-600" />
              <T>What makes JEE Advanced different?</T>
            </h3>
            <ul className="space-y-2">
              {keyDifferences.map((d) => (
                <li key={d} className="flex items-start gap-2 text-sm text-gray-700">
                  <CheckCircle2 className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" />
                  <T>{d}</T>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Subjects */}
      <section className="section-padding bg-gray-50">
        <div className="container-wide">
          <h2 className="section-title mb-8"><T>Subject-wise Focus Areas</T></h2>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { name: 'Physics', areas: ['Mechanics & Rotational Dynamics', 'Electromagnetism', 'Modern Physics', 'Optics', 'Thermodynamics', 'Waves'] },
              { name: 'Chemistry', areas: ['Organic Reaction Mechanisms', 'Inorganic Chemistry', 'Physical Chemistry Numericals', 'Coordination Compounds', 'Electrochemistry'] },
              { name: 'Mathematics', areas: ['Complex Numbers', 'Matrices & Determinants', 'Differential & Integral Calculus', 'Probability', 'Vectors & 3D Geometry', 'Permutations & Combinations'] },
            ].map((sub) => (
              <div key={sub.name} className="card p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-violet-100 flex items-center justify-center">
                    <BookOpen className="w-5 h-5 text-violet-600" />
                  </div>
                  <h3 className="font-display font-bold text-gray-900"><T>{sub.name}</T></h3>
                </div>
                <ul className="space-y-1.5">
                  {sub.areas.map((a) => (
                    <li key={a} className="flex items-center gap-2 text-sm text-gray-700">
                      <Target className="w-3 h-3 text-violet-400 shrink-0" />
                      <T>{a}</T>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Official links */}
      <section className="section-padding bg-white">
        <div className="container-wide max-w-2xl mx-auto text-center">
          <h2 className="section-title mb-4"><T>Official Sources</T></h2>
          <p className="text-gray-500 text-sm mb-8">
            <T>Global Minds Academy is an independent preparation platform. We are not affiliated with any IIT or the JEE Advanced organising committee.</T>
          </p>
          <div className="space-y-3">
            {[
              { label: 'JEE Advanced Official Website', url: 'https://jeeadv.ac.in/' },
              { label: 'JoSAA Counselling Portal', url: 'https://josaa.admissions.nic.in/' },
              { label: 'NTA — JEE Main (prerequisite)', url: 'https://jeemain.nta.nic.in/' },
            ].map((r) => (
              <a key={r.label} href={r.url} target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-between p-4 card hover:border-violet-300 transition-colors group">
                <span className="text-sm font-medium text-gray-700 group-hover:text-violet-700"><T>{r.label}</T></span>
                <ArrowRight className="w-4 h-4 text-gray-400 group-hover:text-violet-500" />
              </a>
            ))}
          </div>
          <div className="mt-8 flex gap-4 justify-center">
            <Link href="/admissions" className="btn-primary"><T>Start Preparation</T></Link>
            <Link href="/contact" className="btn-secondary"><T>Book Counselling</T></Link>
          </div>
        </div>
      </section>
        <FaqSection
          title="JEE Advanced FAQs"
          items={[{"q":"How is JEE Advanced related to JEE Main?","a":"JEE Advanced is only for candidates who meet the JEE Main shortlisting rules for the current year. JEE Main and JEE Advanced are separate examinations with separate official notices."},{"q":"How many papers are there?","a":"JEE Advanced is conducted in two compulsory papers. The official brochure provides the current format and question types."},{"q":"Which subjects are included?","a":"Physics, Chemistry and Mathematics are the core subjects across both papers."},{"q":"What preparation style works best?","a":"Build deep conceptual understanding, practise multi-concept problems, review mistakes and use timed papers only after strong fundamentals."},{"q":"How does JoSAA fit in?","a":"JoSAA manages counselling and seat allocation for participating institutions, subject to the current scheme. Verify choices, eligibility and rounds on josaa.nic.in."},{"q":"Can the pattern change?","a":"Yes. The paper structure, question types and marking rules can change by year. Always use the official JEE Advanced brochure."}]}
        />
      </main>
      <FaqBlock faqs={PAGE_FAQS["jee-advanced"]} />
      <Footer />
    </div>
  );
}
