import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { CheckCircle2, ArrowRight, BookOpen, FileText, BarChart3, ExternalLink, AlertCircle, Stethoscope, GraduationCap, Phone } from 'lucide-react';
import { PhoneLink, PhoneText } from '@/components/site/SiteContact';

export const metadata: Metadata = pageMetadata({
  title: 'NEET PG — Exam Information',
  description: 'NEET PG exam information: eligibility, pattern and official sources.',
  path: '/neet-pg',
});

const examHighlights = [
  { label: 'Conducted by', value: 'National Medical Commission (NMC) / National Board of Examinations (NBE)' },
  { label: 'Exam mode', value: 'Computer-based test (CBT)' },
  { label: 'Total questions', value: '200 MCQs (single best answer)' },
  { label: 'Duration', value: '3 hours 30 minutes' },
  { label: 'Total marks', value: '800 marks' },
  { label: 'Marking scheme', value: '+4 for correct, −1 for incorrect' },
  { label: 'Eligibility', value: 'MBBS degree + 1-year compulsory rotating internship completed' },
  { label: 'Purpose', value: 'Admission to MD, MS, Diploma, and DNB programmes across India' },
];

const subjects = [
  {
    category: 'Pre-Clinical Subjects',
    color: 'bg-blue-50 border-blue-200',
    badge: 'bg-blue-100 text-blue-800',
    list: ['Anatomy', 'Physiology', 'Biochemistry'],
  },
  {
    category: 'Para-Clinical Subjects',
    color: 'bg-violet-50 border-violet-200',
    badge: 'bg-violet-100 text-violet-800',
    list: ['Pathology', 'Pharmacology', 'Microbiology', 'Forensic Medicine', 'Community Medicine (PSM)'],
  },
  {
    category: 'Clinical Subjects',
    color: 'bg-emerald-50 border-emerald-200',
    badge: 'bg-emerald-100 text-emerald-800',
    list: [
      'General Medicine',
      'Paediatrics',
      'Dermatology',
      'Psychiatry',
      'General Surgery',
      'Orthopaedics',
      'Obstetrics & Gynaecology',
      'ENT (Ear, Nose, Throat)',
      'Ophthalmology',
      'Radiology',
      'Anaesthesia',
    ],
  },
];

const gmaOffering = [
  {
    icon: BookOpen,
    title: 'High-Yield Subject Coaching',
    desc: 'Targeted coverage of high-yield topics in Pathology, Pharmacology, Medicine, Surgery, OBG, and Community Medicine — the subjects that carry the most weight in NEET PG.',
  },
  {
    icon: FileText,
    title: 'Question Pattern Analysis',
    desc: 'Chapter-wise practice builds familiarity with NEET PG question patterns and frequently tested concepts.',
  },
  {
    icon: BarChart3,
    title: 'Mock Tests',
    desc: 'Full 200-question NEET PG pattern mock tests timed at 3.5 hours. Performance analytics show weak subjects and time management gaps.',
  },
  {
    icon: GraduationCap,
    title: 'Revision Notes',
    desc: 'Concise, exam-ready revision notes for all 19 subjects. Specially designed for quick recall in the final 2 months before the exam.',
  },
];

const preparationTips = [
  {
    tip: 'Start with high-weightage subjects',
    detail: 'Pathology, Pharmacology, Medicine, and Surgery collectively contribute around 40–45% of the paper. Begin here.',
  },
  {
    tip: 'Practise questions daily',
    detail: 'Focused daily practice builds subject knowledge, recall, and speed.',
  },
  {
    tip: 'Use standard reference books',
    detail: 'Robbins for Pathology, KD Tripathi for Pharmacology, Davidson or Harrison for Medicine, Bailey & Love for Surgery.',
  },
  {
    tip: 'Revision over new content in final 2 months',
    detail: 'The last 2 months before NEET PG should be entirely revision and mock testing. No new topics.',
  },
  {
    tip: 'Full-length mocks under real conditions',
    detail: 'Simulate the 3.5-hour exam under timed conditions at least 6–8 times before the actual exam.',
  },
];

export default function NEETPGPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1">
        {/* Hero */}
        <section className="bg-gradient-to-b from-slate-50 via-blue-50/25 to-white pt-32 pb-20 relative overflow-hidden border-b border-slate-200/80">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(37,99,235,0.06),transparent_60%)] pointer-events-none" />
          <div className="container-wide relative z-10">
            <nav className="flex items-center gap-2 text-sm text-slate-500 mb-6 font-medium" aria-label="Breadcrumb">
              <Link href="/" className="hover:text-slate-900 transition-colors"><T>Home</T></Link>
              <span>/</span>
              <Link href="/neet" className="hover:text-slate-900 transition-colors"><T>NEET UG</T></Link>
              <span>/</span>
              <span className="text-slate-900 font-semibold"><T>NEET PG</T></span>
            </nav>
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200/80 text-blue-900 text-xs font-semibold mb-6 shadow-xs">
                <Stethoscope className="w-4 h-4 text-blue-600" />
                <T>Postgraduate Medical Entrance</T>
              </div>
              <h1 className="text-4xl sm:text-5xl font-display font-black text-slate-900 mb-6 tracking-tight">
                <T>NEET PG</T>{' '}<span className="text-blue-600"><T>Preparation</T></span>
              </h1>
              <p className="text-lg text-slate-600 mb-8 max-w-2xl leading-relaxed">
                <T>NEET PG is the national entrance examination for admission to MD, MS, Diploma, and DNB
                postgraduate medical programmes across India. Open to MBBS graduates who have completed
                their compulsory rotatory internship.</T>
              </p>
              <div className="flex flex-wrap gap-4">
                <Link href="/admissions" className="btn bg-blue-600 text-white hover:bg-blue-700 shadow-md shadow-blue-500/25 px-7 py-3.5 text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-2">
                  <T>Enrol Now</T>{' '}<ArrowRight className="w-4 h-4" />
                </Link>
                <Link href="/contact" className="btn border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 px-7 py-3.5 text-sm font-semibold rounded-xl shadow-xs transition-colors inline-flex items-center gap-2">
                  <T>Free Counselling</T>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Exam Highlights */}
        <section className="section-padding bg-white">
          <div className="container-wide">
            <h2 className="section-title mb-3 text-center"><T>NEET PG — Exam at a Glance</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>Key exam facts. Always verify the current year&apos;s notification from</T>{' '}<a href="https://natboard.edu.in/" target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline"><T>natboard.edu.in</T></a>.
            </p>
            <div className="max-w-2xl mx-auto">
              <div className="card overflow-hidden">
                <dl className="divide-y divide-gray-100">
                  {examHighlights.map((item, i) => (
                    <div key={item.label} className={`flex items-start gap-4 px-6 py-4 ${i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}>
                      <dt className="text-sm font-semibold text-gray-500 w-36 shrink-0"><T>{item.label}</T></dt>
                      <dd className="text-sm text-gray-900 font-medium"><T>{item.value}</T></dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          </div>
        </section>

        {/* Subjects */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Subjects Covered</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>NEET PG tests all 19 MBBS subjects across pre-clinical, para-clinical, and clinical categories.</T>
            </p>
            <div className="grid md:grid-cols-3 gap-6">
              {subjects.map((group) => (
                <div key={group.category} className={`rounded-2xl border p-5 ${group.color}`}>
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${group.badge} mb-4 inline-block`}>
                    <T>{group.category}</T>
                  </span>
                  <ul className="space-y-2">
                    {group.list.map((sub) => (
                      <li key={sub} className="flex items-center gap-2 text-sm text-gray-700">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> <T>{sub}</T>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* GMA Offering */}
        <section className="section-padding bg-white">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>What GMA Offers for NEET PG</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>Targeted preparation for MBBS graduates — focused on high-yield topics and exam strategy.</T>
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {gmaOffering.map((item, i) => (
                <div key={i} className="card-hover p-6 text-center">
                  <div className="w-12 h-12 rounded-xl bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                    <item.icon className="w-6 h-6 text-emerald-600" />
                  </div>
                  <h3 className="font-semibold text-gray-900 mb-2"><T>{item.title}</T></h3>
                  <p className="text-sm text-gray-500 leading-relaxed"><T>{item.desc}</T></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Preparation Tips */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide max-w-3xl mx-auto">
            <h2 className="section-title text-center mb-3"><T>Preparation Strategy</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>Five evidence-based strategies used by successful NEET PG candidates.</T>
            </p>
            <div className="space-y-4">
              {preparationTips.map((item, i) => (
                <div key={i} className="card p-5 flex items-start gap-4">
                  <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-black text-sm flex items-center justify-center shrink-0">
                    {i + 1}
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900 mb-1"><T>{item.tip}</T></h3>
                    <p className="text-sm text-gray-600"><T>{item.detail}</T></p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Official Links */}
        <section className="section-padding bg-white">
          <div className="container-wide max-w-2xl mx-auto">
            <h2 className="section-title text-center mb-6"><T>Official Sources</T></h2>
            <div className="space-y-3 mb-6">
              {[
                { label: 'NEET PG — National Board of Examinations (NBE)', url: 'https://natboard.edu.in/' },
                { label: 'MCC — Medical Counselling Committee (PG Counselling)', url: 'https://mcc.nic.in/' },
                { label: 'NMC — National Medical Commission', url: 'https://www.nmc.org.in/' },
                { label: 'NEET UG (prerequisite)', url: 'https://neet.nta.nic.in/' },
              ].map((r) => (
                <a key={r.label} href={r.url} target="_blank" rel="noopener noreferrer"
                  className="flex items-center justify-between p-4 card hover:border-blue-300 transition-colors group">
                  <span className="text-sm font-medium text-gray-700 group-hover:text-blue-700"><T>{r.label}</T></span>
                  <ExternalLink className="w-4 h-4 text-gray-400 group-hover:text-blue-500" />
                </a>
              ))}
            </div>
            <div className="card p-4 bg-amber-50 border-amber-200">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-800">
                  <T>Exam dates, pattern, and eligibility change annually. Global Minds Academy is an independent preparation platform.
                  We are not affiliated with NBE, NMC, MCC, or any government medical authority. Always verify from official sources.</T>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="section-padding bg-brand-600">
          <div className="container-wide text-center">
            <h2 className="text-3xl font-display font-bold text-white mb-3"><T>Start NEET PG Preparation</T></h2>
            <p className="text-blue-100/80 mb-6 max-w-lg mx-auto">
              <T>Call us at</T>{' '}<PhoneLink className="text-white font-bold hover:underline"><PhoneText /></PhoneLink>{' '}<T>for a free counselling session on your NEET PG preparation plan.</T>
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link href="/admissions" className="inline-flex items-center gap-2 bg-white text-brand-700 px-8 py-3 rounded-xl font-semibold hover:bg-gray-50 shadow-xl">
                <T>Enrol Now</T>{' '}<ArrowRight className="w-4 h-4" />
              </Link>
              <PhoneLink className="inline-flex items-center gap-2 border-2 border-white/30 text-white px-8 py-3 rounded-xl font-semibold hover:bg-white/10">
                <Phone className="w-4 h-4" />{' '}<T>Call Us</T>
              </PhoneLink>
              <Link href="/neet" className="inline-flex items-center gap-2 border-2 border-white/30 text-white px-8 py-3 rounded-xl font-semibold hover:bg-white/10">
                <T>NEET UG Info</T>
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
