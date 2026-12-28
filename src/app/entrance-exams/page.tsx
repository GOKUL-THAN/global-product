import { T } from '@/components/site/SiteText';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import Link from 'next/link';
import { ArrowRight, BookOpen, Target, Stethoscope, Atom, FileText, GraduationCap, Scale, Palette, Shield, Landmark } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import FaqSection from '@/components/layout/FaqSection';

export const metadata: Metadata = pageMetadata({
  title: 'Entrance Exams After 12th — JEE, NEET, BITSAT, CUET & More',
  description: 'Eligibility, pattern, syllabus and official websites for JEE, NEET, BITSAT, CUET, CLAT, NDA and other entrance exams.',
  path: '/entrance-exams',
});

const examCategories = [
  {
    category: 'Engineering',
    summary: 'Preparation for the most competitive engineering pathways, including IIT admissions, top technical universities, and national-level engineering counselling.',
    exams: [
      {
        name: 'JEE Main',
        slug: 'jee-main',
        authority: 'NTA',
        icon: Atom,
        color: 'from-blue-600 to-indigo-600',
        desc: 'A national-level engineering entrance exam that serves as the gateway to NITs, IIITs, and other CFTIs, while also acting as the qualifier for JEE Advanced.',
      },
      {
        name: 'JEE Advanced',
        slug: 'jee-advanced',
        authority: 'IIT',
        icon: Target,
        color: 'from-violet-600 to-purple-600',
        desc: 'The rigorous IIT entrance exam designed to test advanced problem-solving, analytical thinking, and deep conceptual understanding in Physics, Chemistry, and Mathematics.',
      },
      {
        name: 'BITSAT',
        slug: 'bitsat',
        authority: 'BITS Pilani',
        icon: GraduationCap,
        color: 'from-orange-500 to-red-500',
        desc: 'A fast-paced computer-based exam for admission to BITS Pilani, BITS Goa, and BITS Hyderabad campuses, with a strong emphasis on speed and accuracy.',
      },
      {
        name: 'VITEEE',
        slug: 'viteee',
        authority: 'VIT',
        icon: BookOpen,
        color: 'from-blue-500 to-emerald-500',
        desc: 'The entrance test for VIT campuses, focusing on core science concepts and aptitude with a competitive selection process for engineering aspirants.',
      },
      {
        name: 'SRMJEEE',
        slug: 'srmjeee',
        authority: 'SRM',
        icon: BookOpen,
        color: 'from-cyan-500 to-blue-500',
        desc: 'SRM Institute of Science and Technology admission test for students aiming for top engineering institutions with a strong exam-focused curriculum.',
      },
      {
        name: 'NATA',
        slug: 'nata',
        authority: 'Council of Architecture',
        icon: Palette,
        color: 'from-fuchsia-600 to-purple-600',
        desc: 'A national test for architecture admissions covering drawing, visual perception, mathematical reasoning, and aptitude.',
      },
      {
        name: 'IISER Aptitude Test',
        slug: 'iiser-iat',
        authority: 'IISERs',
        icon: Atom,
        color: 'from-teal-500 to-cyan-600',
        desc: 'Admission test for BS-MS and integrated science programmes offered by IISERs and related institutions.',
      },
    ],
  },
  {
    category: 'Medical',
    summary: 'Focused preparation for the medical pathway, covering the NEET UG exam and the subject mastery needed to secure seats in top healthcare programmes.',
    exams: [
      {
        name: 'NEET UG',
        slug: 'neet-ug',
        authority: 'NTA',
        icon: Stethoscope,
        color: 'from-emerald-600 to-cyan-600',
        desc: 'The national medical entrance exam for MBBS, BDS, AYUSH courses, and other allied healthcare programmes across India.',
      },
    ],
  },
  {
    category: 'University & Professional',
    summary: 'Preparation for university admissions, aptitude-based competitive tests, and academic excellence pathways beyond the standard school syllabus.',
    exams: [
      {
        name: 'CUET UG',
        slug: 'cuet-ug',
        authority: 'NTA',
        icon: GraduationCap,
        color: 'from-indigo-500 to-violet-500',
        desc: 'The common university entry test used by central universities and participating institutions to streamline undergraduate admissions.',
      },
      {
        name: 'Olympiads',
        slug: 'olympiads',
        authority: 'Various',
        icon: FileText,
        color: 'from-amber-500 to-orange-500',
        desc: 'High-level academic competitions such as IMO and NSO that reward conceptual depth, reasoning, and excellence in mathematics and science.',
      },
      {
        name: 'CLAT',
        slug: 'clat',
        authority: 'Consortium of NLUs',
        icon: Scale,
        color: 'from-slate-700 to-blue-600',
        desc: 'Common Law Admission Test for undergraduate and postgraduate law programmes at National Law Universities.',
      },
      {
        name: 'NCHM JEE',
        slug: 'nchm-jee',
        authority: 'NTA',
        icon: Landmark,
        color: 'from-rose-500 to-orange-500',
        desc: 'National Council for Hotel Management Joint Entrance Examination for hospitality and hotel administration programmes.',
      },
      {
        name: 'NDA',
        slug: 'nda',
        authority: 'UPSC',
        icon: Shield,
        color: 'from-green-700 to-emerald-500',
        desc: 'National Defence Academy and Naval Academy Examination for entry into the Army, Navy, and Air Force wings.',
      },
      {
        name: 'AFCAT',
        slug: 'afcat',
        authority: 'Indian Air Force',
        icon: Shield,
        color: 'from-sky-600 to-indigo-600',
        desc: 'Air Force Common Admission Test for officers in the flying and ground duty branches of the Indian Air Force.',
      },
    ],
  },
  {
    category: 'Government & International',
    summary: 'Preparation pathways for central government recruitment, postgraduate eligibility, graduate engineering, and major international admissions and language tests.',
    exams: [
      { name: 'ACT', slug: 'act', authority: 'ACT, Inc.', icon: GraduationCap, color: 'from-red-500 to-orange-500', desc: 'A standardised US college admissions test covering English, mathematics, reading, science, and optional writing.' },
      { name: 'GATE', slug: 'gate', authority: 'IITs / IISc', icon: Target, color: 'from-indigo-600 to-violet-600', desc: 'Graduate Aptitude Test in Engineering for postgraduate engineering admissions and PSU recruitment.' },
      { name: 'IBPS', slug: 'ibps', authority: 'Institute of Banking Personnel Selection', icon: Landmark, color: 'from-blue-600 to-cyan-500', desc: 'Recruitment examinations for clerical, probationary officer, specialist officer, and regional rural bank posts.' },
      { name: 'Joint Entrance Examination', slug: 'joint-entrance-examination', authority: 'NTA / IITs', icon: Atom, color: 'from-blue-600 to-indigo-600', desc: 'Engineering entrance pathway covering JEE Main and JEE Advanced preparation stages.' },
      { name: 'Medical Entrance', slug: 'medical-entrance', authority: 'NTA', icon: Stethoscope, color: 'from-emerald-600 to-cyan-600', desc: 'Guidance and preparation for national medical and allied healthcare entrance examinations.' },
      { name: 'SAT', slug: 'sat', authority: 'College Board', icon: GraduationCap, color: 'from-purple-600 to-pink-500', desc: 'A standardised college admissions test used for undergraduate applications in the US and internationally.' },
      { name: 'SSC', slug: 'ssc', authority: 'Staff Selection Commission', icon: Landmark, color: 'from-green-600 to-emerald-500', desc: 'Central government recruitment examinations for CGL, CHSL, GD, CPO, MTS, and other posts.' },
      { name: 'TOEFL', slug: 'toefl', authority: 'ETS', icon: BookOpen, color: 'from-sky-600 to-blue-500', desc: 'English-language proficiency test commonly required for study and admissions in English-speaking countries.' },
      { name: 'UGC NET', slug: 'ugc-net', authority: 'National Testing Agency', icon: GraduationCap, color: 'from-violet-600 to-purple-600', desc: 'National eligibility test for assistant professorship and Junior Research Fellowship in Indian universities.' },
      { name: 'IELTS', slug: 'ielts', authority: 'British Council / IDP / Cambridge', icon: BookOpen, color: 'from-rose-500 to-red-500', desc: 'International English Language Testing System for study, work, and migration in English-speaking destinations.' },
      { name: 'UPSC Civil Services', slug: 'upsc-cse', authority: 'Union Public Service Commission', icon: Landmark, color: 'from-slate-700 to-amber-600', desc: 'Civil Services Examination for IAS, IPS, IFS, IRS, and other central services.' },
      { name: 'RRB NTPC', slug: 'rrb-ntpc', authority: 'Railway Recruitment Boards', icon: Landmark, color: 'from-red-600 to-orange-500', desc: 'Non-Technical Popular Categories recruitment examination for railway posts.' },
      { name: 'RBI Grade B', slug: 'rbi-grade-b', authority: 'Reserve Bank of India', icon: Landmark, color: 'from-teal-700 to-cyan-500', desc: 'Officer recruitment examination for the Reserve Bank of India.' },
      { name: 'CSIR NET', slug: 'csir-net', authority: 'NTA / CSIR', icon: Atom, color: 'from-violet-700 to-blue-500', desc: 'National eligibility test for Junior Research Fellowship and lectureship in science subjects.' },
    ],
  },
];

export default function EntranceExamsPage() {
  return (
    <>
      <Navbar />
      <main>
        {/* Hero — Premium Light Theme */}
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Entrance Exams"}]}
          badge="National & State Level Entrances"
          icon="graduation-cap"
          title="Entrance examination resources"
          text="Explore engineering, medical, university, law, defence and professional examinations. Each pathway is presented as information; actual coaching availability must be confirmed."
          actions={[{"label":"Explore JEE Main","href":"/jee-main","accent":true},{"label":"Explore NEET UG","href":"/neet"}]}
        />

        <section className="section-padding">
          <div className="container-wide">
            {examCategories.map((cat) => (
              <div key={cat.category} className="mb-14">
                <h2 className="text-2xl font-display font-bold text-gray-900 mb-2"><T>{cat.category}</T></h2>
                <p className="text-sm text-gray-600 mb-6 max-w-2xl"><T>{cat.summary}</T></p>
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {cat.exams.map((exam) => (
                    <Link key={exam.slug} href={exam.slug === 'olympiads' ? '/olympiads' : `/entrance-exams/${exam.slug}`} className="card-hover group p-6">
                      <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${exam.color} flex items-center justify-center mb-4 shadow-lg group-hover:scale-110 transition-transform`}>
                        <exam.icon className="w-6 h-6 text-white" />
                      </div>
                      <h3 className="font-display font-bold text-lg text-gray-900 mb-1 group-hover:text-brand-600 transition-colors"><T>{exam.name}</T></h3>
                      <p className="text-xs text-gray-500 mb-2"><T>Conducted by:</T>{' '}<T>{exam.authority}</T></p>
                      <p className="text-sm text-gray-600 mb-4 leading-relaxed"><T>{exam.desc}</T></p>
                      <div className="flex items-center text-sm font-semibold text-brand-600">
                        <T>Start Preparing</T>{' '}<ArrowRight className="w-4 h-4 ml-1 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ))}

            <div className="bg-gray-50 rounded-2xl p-8 text-center">
              <h3 className="font-display font-bold text-gray-900 mb-2"><T>Looking for Another Exam?</T></h3>
              <p className="text-sm text-gray-500 mb-4">
                <T>Contact us to ask about an entrance exam that is not listed here. We will share information only when it is available and can be verified.</T>
              </p>
              <p className="text-xs text-gray-600">
                <T>All examination information is sourced from official websites. Dates and patterns may change — always verify with the official conducting authority.</T>
              </p>
            </div>
          </div>
        </section>
        <FaqSection
          title="Entrance Examination FAQs"
          items={[{"q":"Does every listed examination have academy coaching?","a":"No. The entrance-exam catalogue includes information resources as well as programmes that may be available. Coaching availability is confirmed by enquiry."},{"q":"Where should I verify eligibility and dates?","a":"Use the official conducting authority website linked from the relevant examination page or the official authority named in the exam notice."},{"q":"Can examination patterns change?","a":"Yes. Patterns, fees, dates and eligibility can change from one academic year to another."},{"q":"How do I choose an examination?","a":"Start with your class or degree stage, intended course, eligibility and career goal. The academy can help discuss the appropriate public information and learning pathway."}]}
        />
      </main>
      <Footer />
    </>
  );
}
