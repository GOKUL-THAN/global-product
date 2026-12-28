import { T } from '@/components/site/SiteText';
import { Metadata } from 'next';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import FaqBlock from '@/components/seo/FaqBlock';
import { pageMetadata } from '@/lib/seo';
import { PAGE_FAQS } from '@/data/seo/pageFaqs';
import Link from 'next/link';
import {
  ArrowRight, Target, BookOpen, GraduationCap, CheckCircle2,
  Atom, Clock, FileText, BarChart3, ClipboardCheck, Users, Zap, Phone,
} from 'lucide-react';
import { PhoneLink, PhoneText } from '@/components/site/SiteContact';
import DetailHero from '@/components/layout/DetailHero';
import FaqSection from '@/components/layout/FaqSection';
import BenefitCards from '@/components/layout/BenefitCards';

export const metadata: Metadata = pageMetadata({
  title: "JEE Coaching in Chennai (Perumbakkam, OMR) — Main & Advanced | Global Minds Academy",
  description: "JEE Main and Advanced coaching in Perumbakkam, Chennai. Full syllabus, chapter-wise DPPs, mock tests, small batches and dropper batches from ₹5,000/month.",
  path: '/jee',
});

const syllabus = [
  {
    subject: 'Physics',
    color: 'from-blue-500 to-indigo-600',
    partOne: [
      'Kinematics & Vectors',
      'Laws of Motion',
      'Work, Energy & Power',
      'Rotational Motion',
      'Gravitation',
      'Fluid Mechanics',
      'Thermal Properties of Matter',
      'Kinetic Theory of Gases (KTG)',
      'Thermodynamics',
      'Oscillations & Waves',
    ],
    partTwo: [
      'Electrostatics',
      'Current Electricity',
      'Moving Charges & Magnetism',
      'Magnetism & Matter',
      'Electromagnetic Induction (EMI)',
      'Alternating Current (AC)',
      'Electromagnetic Waves',
      'Ray Optics & Wave Optics',
      'Dual Nature of Radiation',
      'Atoms, Nuclei & Modern Physics',
    ],
  },
  {
    subject: 'Chemistry',
    color: 'from-emerald-500 to-cyan-600',
    partOne: [
      'Some Basic Concepts of Chemistry (Mole Concept)',
      'Atomic Structure',
      'Chemical Bonding & Molecular Structure',
      'States of Matter (Gases & Liquids)',
      'Thermodynamics',
      'Equilibrium (Chemical & Ionic)',
      'Redox Reactions',
      'Hydrogen & s-Block Elements',
      'p-Block Elements (Group 13–14)',
      'Basic Organic Chemistry (GOC)',
    ],
    partTwo: [
      'Solutions',
      'Electrochemistry',
      'Chemical Kinetics',
      'Surface Chemistry',
      'd & f-Block Elements',
      'Coordination Compounds',
      'Haloalkanes & Haloarenes',
      'Alcohols, Phenols & Ethers',
      'Aldehydes, Ketones & Carboxylic Acids',
      'Amines, Biomolecules & Polymers',
    ],
  },
  {
    subject: 'Mathematics',
    color: 'from-violet-500 to-purple-600',
    partOne: [
      'Sets, Relations & Functions',
      'Trigonometric Functions',
      'Complex Numbers & Quadratic Equations',
      'Linear Inequalities & Permutations',
      'Binomial Theorem',
      'Sequences & Series (AP/GP/HP)',
      'Straight Lines & Conic Sections',
      'Limits & Derivatives (Introduction to Calculus)',
      'Mathematical Reasoning',
      'Statistics & Probability (Basic)',
    ],
    partTwo: [
      'Relations & Functions (Advanced)',
      'Inverse Trigonometric Functions',
      'Matrices & Determinants',
      'Continuity & Differentiability',
      'Application of Derivatives',
      'Integrals (Definite & Indefinite)',
      'Application of Integrals (Area)',
      'Differential Equations',
      'Vectors & Three-Dimensional Geometry',
      'Probability (Advanced)',
    ],
  },
];

const batches = [
  {
    name: 'Foundation I',
    eligibility: 'Aspirants beginning JEE preparation',
    duration: '12 months (June – May)',
    format: 'Offline (Perumbakkam) + Online recordings',
    frequency: '5 days/week · 2 hrs/day',
    fee: '₹5,000/month',
    color: 'bg-blue-50 border-blue-300',
    badge: 'bg-blue-100 text-blue-800',
  },
  {
    name: 'Foundation II',
    eligibility: 'Aspirants continuing JEE preparation',
    duration: '12 months (June – May)',
    format: 'Offline (Perumbakkam) + Online recordings',
    frequency: '5 days/week · 2.5 hrs/day',
    fee: '₹5,500/month',
    color: 'bg-violet-50 border-violet-300',
    badge: 'bg-violet-100 text-violet-800',
  },
  {
    name: 'Two-Year Integrated',
    eligibility: 'Aspirants seeking a structured two-year programme',
    duration: '24 months',
    format: 'Offline + Online',
    frequency: '5 days/week',
    fee: '₹4,800/month (bundled)',
    color: 'bg-emerald-50 border-emerald-300',
    badge: 'bg-emerald-100 text-emerald-800',
  },
  {
    name: 'Dropper Batch',
    eligibility: 'Repeat JEE aspirants',
    duration: '10 months (Aug – May)',
    format: 'Offline (Perumbakkam) · Intensive',
    frequency: '6 days/week · 3 hrs/day',
    fee: '₹6,000/month',
    color: 'bg-rose-50 border-rose-300',
    badge: 'bg-rose-100 text-rose-800',
  },
];

const methodology = [
  {
    step: '1',
    title: 'Concept Class',
    desc: 'Each chapter starts with a structured concept class — theory explained from first principles, not just formulas.',
    color: 'bg-blue-600',
  },
  {
    step: '2',
    title: 'Daily Practice Problems (DPP)',
    desc: 'Every session ends with 10–15 targeted DPP questions covering the day\'s concept at three difficulty levels.',
    color: 'bg-violet-600',
  },
  {
    step: '3',
    title: 'Weekly Chapter Test',
    desc: 'Full chapter tests every Saturday — JEE-pattern questions, timed, auto-scored on the GMA platform.',
    color: 'bg-emerald-600',
  },
  {
    step: '4',
    title: 'Error Analysis Session',
    desc: 'Each test is followed by an error analysis session — teachers review every wrong answer and common traps.',
    color: 'bg-amber-600',
  },
  {
    step: '5',
    title: 'Full Mock Tests + Rank Prediction',
    desc: 'Full-length JEE Main pattern mocks with detailed score, accuracy, and weak-topic analysis.',
    color: 'bg-rose-600',
  },
];

export default function JEEPage() {
  return (
    <>
      <Navbar />
      <main>
        {/* Hero */}
        <DetailHero
          crumbs={[{ label: 'Home', href: '/' }, { label: 'Entrance Exams', href: '/entrance-exams' }, { label: 'JEE' }]}
          badge="Engineering Entrance · JEE Main & Advanced"
          icon="atom"
          title="JEE preparation with conceptual clarity"
          text="Explore preparation information for Physics, Chemistry and Mathematics. Confirm current programme availability, format and schedule directly with the academy."
          actions={[
            { label: 'Explore JEE Main', href: '/jee-main', accent: true, arrow: true },
            { label: 'Explore JEE Advanced', href: '/jee-advanced' },
            { label: 'Official website', href: 'https://jeemain.nta.nic.in/', external: true },
          ]}
        />

        <BenefitCards
          items={[{"icon":"target","title":"Concept foundations","text":"Build the principles behind Physics, Chemistry and Mathematics topics."},{"icon":"book-open","title":"Chapter practice","text":"Practise progressively harder questions from the current syllabus."},{"icon":"clipboard-check","title":"Timed review","text":"Use mock work to practise selection, speed and error review."},{"icon":"bar-chart3","title":"Progress planning","text":"Review mistakes and revise weak topics in a structured plan."}]}
        />

        {/* JEE Main vs Advanced */}
        <section className="section-padding bg-white">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>JEE Main vs JEE Advanced</T></h2>
            <p className="section-subtitle text-center mb-10"><T>Two separate exams — one pathway to India&apos;s top engineering colleges.</T></p>
            <div className="grid lg:grid-cols-2 gap-8">
              {[
                {
                  title: 'JEE Main',
                  authority: 'National Testing Agency (NTA)',
                  desc: 'Gateway to NITs, IIITs, and other centrally funded technical institutions. Tests core PCM concepts.',
                  features: [
                    'Computer-based exam (CBT)',
                    'Two sessions per year (Jan & Apr)',
                    'MCQ + Numerical value questions',
                    'Paper 1: 300 marks, 90 questions (75 to attempt)',
                    'Qualifying score for JEE Advanced',
                    'Admission to 31 NITs, 26 IIITs, and GFTIs',
                  ],
                  color: 'from-blue-600 to-indigo-600',
                  link: '/jee-main',
                },
                {
                  title: 'JEE Advanced',
                  authority: 'Conducting IIT (rotates annually)',
                  desc: 'The IIT entrance — only JEE Main qualifiers (top ~2.5 lakh) are eligible. Tests deep conceptual understanding and multi-step problem-solving.',
                  features: [
                    'Two mandatory papers (Paper 1 & 2)',
                    'MCQ (single & multi-correct), Integer, Matching types',
                    'Partial marking for multi-correct questions',
                    'Requires JEE Main qualification',
                    'Entry to 23 IITs across India',
                    'JoSAA counselling for seat allotment',
                  ],
                  color: 'from-violet-600 to-purple-600',
                  link: '/jee-advanced',
                },
              ].map((exam) => (
                <div key={exam.title} className="card p-8">
                  <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${exam.color} flex items-center justify-center mb-5 shadow-lg`}>
                    <Target className="w-7 h-7 text-white" />
                  </div>
                  <h2 className="text-2xl font-display font-bold text-gray-900 mb-1"><T>{exam.title}</T></h2>
                  <p className="text-sm text-gray-500 mb-3"><T>Conducted by:</T>{' '}<T>{exam.authority}</T></p>
                  <p className="text-gray-600 mb-5 leading-relaxed text-sm"><T>{exam.desc}</T></p>
                  <ul className="space-y-2 mb-5">
                    {exam.features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm text-gray-600">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" /> <T>{f}</T>
                      </li>
                    ))}
                  </ul>
                  <Link href={exam.link} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700">
                    <T>Detailed</T>{' '}<T>{exam.title}</T>{' '}<T>Guide</T>{' '}<ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Syllabus */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Chapter-Wise Syllabus</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>The JEE syllabus spans a broad range of concepts across all three subjects.</T>{' '}<br className="hidden sm:block" />
              <T>Every chapter listed here is covered systematically in our batches.</T>
            </p>
            <div className="grid md:grid-cols-3 gap-6">
              {syllabus.map((sub) => (
                <div key={sub.subject} className="card overflow-hidden">
                  <div className={`bg-gradient-to-r ${sub.color} px-5 py-4`}>
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
                        <BookOpen className="w-4 h-4 text-white" />
                      </div>
                      <h3 className="font-display font-bold text-white text-lg"><T>{sub.subject}</T></h3>
                    </div>
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2"><T>Part 1</T></p>
                    <ul className="space-y-1 mb-4">
                      {sub.partOne.map((ch) => (
                        <li key={ch} className="flex items-center gap-2 text-xs text-gray-600">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" /> <T>{ch}</T>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2"><T>Part 2</T></p>
                    <ul className="space-y-1">
                      {sub.partTwo.map((ch) => (
                        <li key={ch} className="flex items-center gap-2 text-xs text-gray-600">
                          <span className="w-1.5 h-1.5 rounded-full bg-violet-400 shrink-0" /> <T>{ch}</T>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* GMA Batches */}
        <section className="section-padding bg-white">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Our JEE Batches</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>Choose the batch that fits your goals. All batches run from our Perumbakkam centre.</T>
            </p>
            <div className="grid md:grid-cols-2 gap-6">
              {batches.map((batch) => (
                <div key={batch.name} className={`rounded-2xl border-2 p-6 ${batch.color}`}>
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${batch.badge}`}><T>{batch.name}</T></span>
                  <dl className="mt-4 space-y-2 text-sm">
                    {[
                      { label: 'Eligibility', value: batch.eligibility },
                      { label: 'Duration', value: batch.duration },
                      { label: 'Format', value: batch.format },
                      { label: 'Frequency', value: batch.frequency },
                      { label: 'Fee', value: batch.fee },
                    ].map((item) => (
                      <div key={item.label} className="flex gap-2">
                        <dt className="text-gray-500 w-24 shrink-0"><T>{item.label}</T></dt>
                        <dd className="font-semibold text-gray-900"><T>{item.value}</T></dd>
                      </div>
                    ))}
                  </dl>
                  <Link href="/contact" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700">
                    <T>Enquire about this batch</T>{' '}<ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Methodology */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Our 5-Step Preparation Approach</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>Every GMA JEE student follows this structured cycle — repeated for each chapter throughout the year.</T>
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {methodology.map((m) => (
                <div key={m.step} className="card p-5 text-center">
                  <div className={`w-10 h-10 rounded-full ${m.color} text-white font-black text-lg flex items-center justify-center mx-auto mb-3`}>
                    <T>{m.step}</T>
                  </div>
                  <h3 className="font-display font-bold text-gray-900 text-sm mb-2"><T>{m.title}</T></h3>
                  <p className="text-xs text-gray-500 leading-relaxed"><T>{m.desc}</T></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* What We Offer */}
        <section className="section-padding bg-white">
          <div className="container-wide">
            <h2 className="section-title text-2xl mb-8 text-center"><T>What GMA Offers for JEE</T></h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
              {[
                { icon: BookOpen, title: 'Complete Courses', desc: 'Physics, Chemistry & Mathematics aligned to the JEE syllabus.' },
                { icon: ClipboardCheck, title: 'Mock Tests', desc: 'Full-length & sectional JEE-pattern tests with detailed solutions.' },
                { icon: FileText, title: 'Study Material', desc: 'Formula sheets, chapter notes, and worked examples for every topic.' },
                { icon: BarChart3, title: 'Analytics', desc: 'Score trends, accuracy by subject, and weak chapter identification.' },
                { icon: Users, title: 'Doubt Sessions', desc: 'Dedicated 1:1 doubt-clearing slots, 6 days a week.' },
                { icon: Zap, title: 'Chapter Tests', desc: 'Weekly chapter tests to reinforce concepts and build speed.' },
                { icon: Clock, title: 'Flexible Timing', desc: 'Morning, afternoon, and evening batches to fit your schedule.' },
                { icon: GraduationCap, title: 'Exam Strategy', desc: 'Structured guidance for each stage of the JEE admission process.' },
              ].map((f, i) => (
                <div key={i} className="card-hover p-6 text-center">
                  <div className="w-12 h-12 rounded-xl bg-brand-100 flex items-center justify-center mx-auto mb-4">
                    <f.icon className="w-6 h-6 text-brand-600" />
                  </div>
                  <h3 className="font-semibold text-gray-900 mb-1"><T>{f.title}</T></h3>
                  <p className="text-sm text-gray-500"><T>{f.desc}</T></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="section-padding bg-brand-600">
          <div className="container-wide text-center">
            <h2 className="text-3xl font-display font-bold text-white mb-3"><T>Start Your IIT / NIT Journey</T></h2>
            <p className="text-blue-100/80 mb-6 max-w-lg mx-auto">
              <T>Call us at</T>{' '}<PhoneLink className="text-white font-bold hover:underline"><PhoneText /></PhoneLink>{' '}<T>to book a free demo class or fill the enquiry form.</T>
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
          <div className="container-wide">
            <p className="text-xs text-gray-600 text-center max-w-3xl mx-auto">
              <T>Examination dates, patterns, and eligibility criteria change annually. Always verify the latest information from the official JEE Main (</T><a href="https://jeemain.nta.nic.in/" target="_blank" rel="noopener noreferrer" className="underline"><T>jeemain.nta.nic.in</T></a><T>) and JEE Advanced (</T><a href="https://jeeadv.ac.in/" target="_blank" rel="noopener noreferrer" className="underline"><T>jeeadv.ac.in</T></a><T>) websites.
              Global Minds Academy is an independent preparation platform and is not affiliated with NTA, any IIT, or JoSAA.</T>
            </p>
          </div>
        </section>
        <FaqSection
          title="JEE Preparation FAQs"
          items={[{"q":"How are JEE Main and JEE Advanced different?","a":"JEE Main is associated with NIT, IIIT and participating institution pathways. JEE Advanced is a separate examination for candidates who meet the current JEE Main shortlisting rules."},{"q":"Which subjects are required?","a":"Core preparation subjects are Physics, Chemistry and Mathematics for the standard B.E./B.Tech pathway."},{"q":"Does the pattern remain fixed?","a":"No. Dates, question types, duration and marking rules can change. Use the latest NTA and JEE Advanced notices."},{"q":"Can the academy confirm available JEE coaching?","a":"Yes. Current availability, format and schedule must be confirmed directly with the academy."}]}
        />
      </main>
      <FaqBlock faqs={PAGE_FAQS["jee"]} />
      <Footer />
    </>
  );
}
