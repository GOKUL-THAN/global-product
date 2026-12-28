import { T } from '@/components/site/SiteText';
import { Metadata } from 'next';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import FaqBlock from '@/components/seo/FaqBlock';
import { pageMetadata } from '@/lib/seo';
import { PAGE_FAQS } from '@/data/seo/pageFaqs';
import Link from 'next/link';
import prisma from '@/lib/db';
import {
  ArrowRight, Stethoscope, BookOpen, CheckCircle2, BarChart3,
  FileText, ClipboardCheck, Users, Zap, Phone, AlertCircle,
} from 'lucide-react';
import { PhoneLink, PhoneText } from '@/components/site/SiteContact';
import PageHero from '@/components/layout/PageHero';
import FaqSection from '@/components/layout/FaqSection';
import BenefitCards from '@/components/layout/BenefitCards';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = pageMetadata({
  title: "NEET UG Coaching in Chennai (Perumbakkam, OMR) — Biology, Physics, Chemistry",
  description: "NEET UG coaching in Perumbakkam, Chennai: NCERT-first Biology, Physics and Chemistry, mock tests and dropper batches. Batches of up to 15 students. Free demo class.",
  path: '/neet',
});

const questionPattern = [
  {
    subject: 'Biology',
    color: 'bg-emerald-600',
    light: 'bg-emerald-50 border-emerald-200',
    sections: [
      { section: 'Botany (Compulsory)', total: '45 Q', attempt: '45 Q', marks: '45 × 4 = 180' },
      { section: 'Zoology (Compulsory)', total: '45 Q', attempt: '45 Q', marks: '45 × 4 = 180' },
    ],
    totalQ: '90 (All compulsory)',
    totalMarks: '360',
    note: 'Biology carries 50% of total marks — purely NCERT-aligned across Botany & Zoology.',
  },
  {
    subject: 'Physics',
    color: 'bg-blue-600',
    light: 'bg-blue-50 border-blue-200',
    sections: [
      { section: 'All Questions Compulsory', total: '45 Q', attempt: '45 Q', marks: '45 × 4 = 180' },
    ],
    totalQ: '45 (All compulsory)',
    totalMarks: '180',
    note: 'Physics often differentiates high scorers — Mechanics, Electrostatics, and Optics are key.',
  },
  {
    subject: 'Chemistry',
    color: 'bg-violet-600',
    light: 'bg-violet-50 border-violet-200',
    sections: [
      { section: 'Physical, Organic & Inorganic', total: '45 Q', attempt: '45 Q', marks: '45 × 4 = 180' },
    ],
    totalQ: '45 (All compulsory)',
    totalMarks: '180',
    note: 'Organic mechanisms, NCERT Inorganic tables, and Physical Chemistry numericals drive top ranks.',
  },
];

const importantChapters = [
  {
    subject: 'Biology (Botany + Zoology)',
    color: 'text-emerald-700',
    chapters: [
      'Human Physiology (Digestion, Respiration, Circulation, Excretion)',
      'Genetics & Evolution (Mendelian Genetics, DNA Structure, Gene Expression)',
      'Plant Physiology (Photosynthesis, Respiration, Growth)',
      'Reproduction in Organisms & Sexual Reproduction in Plants',
      'Human Reproduction & Reproductive Health',
      'Ecology (Ecosystems, Biodiversity, Environmental Issues)',
      'Cell Biology (Cell Division, Biomolecules)',
      'Structural Organisation in Plants & Animals',
    ],
  },
  {
    subject: 'Physics',
    color: 'text-blue-700',
    chapters: [
      'Laws of Motion & Friction',
      'Work, Energy & Power',
      'Electrostatics (Electric Field, Potential, Capacitance)',
      'Current Electricity',
      'Ray Optics & Optical Instruments',
      'Modern Physics (Dual Nature, Atomic Models, Nuclear Physics)',
      'Magnetic Effects of Current',
      'Waves & Sound',
    ],
  },
  {
    subject: 'Chemistry',
    color: 'text-violet-700',
    chapters: [
      'Some Basic Concepts — Mole Concept & Stoichiometry',
      'Organic Chemistry — General Organic Chemistry (GOC)',
      'Aldehydes, Ketones & Carboxylic Acids',
      'Biomolecules (Carbohydrates, Proteins, Nucleic Acids)',
      'Chemical Bonding & Molecular Structure',
      'Coordination Compounds',
      'Equilibrium (Chemical & Ionic)',
      'Electrochemistry',
    ],
  },
];

const batches = [
  {
    name: 'Foundation I',
    eligibility: 'Aspirants beginning NEET preparation',
    duration: '12 months (June – May)',
    format: 'Offline (Perumbakkam) + Online recordings',
    frequency: '5 days/week · 2 hrs/day',
    fee: '₹5,000/month',
    color: 'bg-emerald-50 border-emerald-300',
    badge: 'bg-emerald-100 text-emerald-800',
  },
  {
    name: 'Foundation II',
    eligibility: 'Aspirants continuing NEET preparation',
    duration: '12 months (June – May)',
    format: 'Offline (Perumbakkam) + Online recordings',
    frequency: '5 days/week · 2.5 hrs/day',
    fee: '₹5,500/month',
    color: 'bg-blue-50 border-blue-300',
    badge: 'bg-blue-100 text-blue-800',
  },
  {
    name: 'Two-Year Integrated',
    eligibility: 'Aspirants seeking a structured two-year programme',
    duration: '24 months',
    format: 'Offline + Online',
    frequency: '5 days/week',
    fee: '₹4,800/month (bundled)',
    color: 'bg-cyan-50 border-cyan-300',
    badge: 'bg-cyan-100 text-cyan-800',
  },
  {
    name: 'Dropper Batch',
    eligibility: 'Repeat NEET aspirants',
    duration: '10 months (Aug – May)',
    format: 'Offline (Perumbakkam) · Intensive',
    frequency: '6 days/week · 3 hrs/day',
    fee: '₹6,000/month',
    color: 'bg-rose-50 border-rose-300',
    badge: 'bg-rose-100 text-rose-800',
  },
];

const ncertStrategy = [
  {
    point: 'Read NCERT from Line 1',
    detail: 'Every word in NCERT Biology matters for NEET. We read and annotate the full NCERT text — no chapter is skipped.',
  },
  {
    point: 'Bold & Italicised Terms',
    detail: 'All bold/italicised terms are potential MCQ options. Our notes flag every one of them with examples.',
  },
  {
    point: 'Diagrams Are Marks',
    detail: 'NEET frequently tests diagram-based questions. We drill all NCERT Biology diagrams until students can reproduce them from memory.',
  },
  {
    point: 'Beyond NCERT (Physics & Chemistry)',
    detail: 'Physics and Chemistry require numerical practice beyond NCERT. Our DPPs cover H.C. Verma level for Physics and JD Lee level for Inorganic Chemistry.',
  },
];

export default async function NEETPage() {
  let dbExam: { academicYear: string | null; examPattern: string | null; lastVerified: Date | null } | null = null;
  try {
    dbExam = await prisma.examCatalogue.findUnique({
      where: { slug: 'neet-ug' },
      select: { academicYear: true, examPattern: true, lastVerified: true },
    });
  } catch {
    // Non-fatal fallback
  }

  return (
    <>
      <Navbar />
      <main>
        {/* Hero */}
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Entrance Exams","href":"/entrance-exams"},{"label":"NEET UG"}]}
          badge="Medical Entrance · NEET UG"
          icon="stethoscope"
          title="NEET UG Preparation"
          text="Explore Biology, Physics and Chemistry study guidance, syllabus planning, revision methods and official NEET counselling information."
          actions={[{"label":"Apply for admission","href":"/admissions","accent":true},{"label":"Ask about preparation","href":"/contact"}]}
        />

        <BenefitCards
          items={[{"icon":"stethoscope","title":"Biology focus","text":"Organise NCERT-led Botany and Zoology revision with clear diagrams and terminology."},{"icon":"zap","title":"Physics practice","text":"Build numerical confidence through concepts, units and stepwise problem solving."},{"icon":"book-open","title":"Chemistry revision","text":"Connect physical, organic and inorganic concepts with regular recall and practice."},{"icon":"bar-chart3","title":"Progress review","text":"Use timed practice and error review to guide each revision cycle."}]}
        />

        {/* Exam Overview */}
        <section className="section-padding bg-white">
          <div className="container-wide">
            <div className="card p-8 mb-12 max-w-3xl mx-auto">
              <div className="flex items-start gap-5">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-600 to-cyan-600 flex items-center justify-center shrink-0 shadow-lg">
                  <Stethoscope className="w-8 h-8 text-white" />
                </div>
                <div>
                  <h2 className="text-2xl font-display font-bold text-gray-900 mb-1"><T>NEET UG at a Glance</T></h2>
                  <p className="text-sm text-gray-500 mb-4"><T>Conducted by: National Testing Agency (NTA)</T></p>
                  <p className="text-gray-600 leading-relaxed mb-4 text-sm">
                    <T>NEET UG is the single national entrance examination for admission to MBBS, BDS, AYUSH, nursing,
                    and all allied health programmes across India. It tests core concepts in Biology, Physics,
                    and Chemistry. Conducted once per year, it determines your college seat via MCC (All India Quota)
                    or state-level counselling (Tamil Nadu Medical Selection for TN students).</T>
                  </p>
                  <ul className="grid sm:grid-cols-2 gap-2">
                    {[
                      'Total marks: 720 (180 compulsory questions)',
                      'Duration: 3 hours (180 minutes)',
                      'Mode: Pen-and-paper (OMR sheet)',
                      'Marking: +4 correct, −1 wrong, 0 unanswered',
                      'Biology: 90 Q compulsory (45 Botany + 45 Zoology)',
                      'Physics + Chemistry: 45 Q each compulsory',
                      'Conducted once per year (no optional Section B)',
                      'Age: 17+ years on 31 Dec of admission year',
                    ].map((f) => (
                      <li key={f} className="flex items-center gap-2 text-sm text-gray-600">
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" /> <T>{f}</T>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Question Pattern */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Detailed Question Pattern</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>720 marks total across 180 compulsory questions (no optional Section B) in 180 minutes.</T>
            </p>
            <div className="grid md:grid-cols-3 gap-6">
              {questionPattern.map((sub) => (
                <div key={sub.subject} className={`rounded-2xl border p-5 ${sub.light}`}>
                  <div className={`w-10 h-10 rounded-xl ${sub.color} text-white flex items-center justify-center mb-3`}>
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <h3 className="font-display font-bold text-gray-900 mb-3"><T>{sub.subject}</T></h3>
                  <div className="space-y-2 mb-4">
                    {sub.sections.map((s) => (
                      <div key={s.section} className="bg-white rounded-lg p-2.5 border border-white">
                        <p className="text-xs font-semibold text-gray-700"><T>{s.section}</T></p>
                        <div className="flex gap-3 mt-1 text-xs text-gray-500">
                          <span><T>Total:</T>{' '}<T>{s.total}</T></span>
                          <span><T>Attempt:</T>{' '}<T>{s.attempt}</T></span>
                        </div>
                        <p className="text-xs text-gray-500"><T>Marks:</T>{' '}<T>{s.marks}</T></p>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-gray-200 pt-3">
                    <p className="text-sm font-bold text-gray-900"><T>Total:</T>{' '}<T>{sub.totalQ}</T> · <T>{sub.totalMarks}</T>{' '}<T>marks</T></p>
                    <p className="text-xs text-gray-500 mt-1"><T>{sub.note}</T></p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 card p-4 bg-amber-50 border-amber-200 max-w-2xl mx-auto">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-800">
                    {dbExam?.examPattern && <span className="block font-semibold mb-1"><T>Latest Published Pattern (</T><T>{dbExam.academicYear || 'Current Cycle'}</T>): <T>{dbExam.examPattern}</T></span>}
                    <T>Exam pattern is subject to change. Always verify the latest pattern from the official NEET website at</T>{' '}<a href="https://neet.nta.nic.in/" target="_blank" rel="noopener noreferrer" className="underline"><T>neet.nta.nic.in</T></a>.
                  </p>
              </div>
            </div>
          </div>
        </section>

        {/* High-Weightage Chapters */}
        <section className="section-padding bg-white">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>High-Weightage Chapters</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>These chapters appear in almost every NEET paper. GMA dedicates extra time and DPPs to all of them.</T>
            </p>
            <div className="grid md:grid-cols-3 gap-6">
              {importantChapters.map((sub) => (
                <div key={sub.subject} className="card p-6">
                  <h3 className={`font-display font-bold mb-4 ${sub.color}`}><T>{sub.subject}</T></h3>
                  <ul className="space-y-2">
                    {sub.chapters.map((ch) => (
                      <li key={ch} className="flex items-start gap-2 text-sm text-gray-600">
                        <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" /> <T>{ch}</T>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* NCERT Strategy */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide max-w-3xl mx-auto">
            <h2 className="section-title text-center mb-3"><T>Our NCERT-First Strategy</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>NCERT is the backbone of NEET Biology. We use chapter-wise NCERT reading, diagrams, and
              revision checks before extending preparation into application-based practice.
              Here is how GMA teaches it.</T>
            </p>
            <div className="space-y-4">
              {ncertStrategy.map((item, i) => (
                <div key={i} className="card p-5 flex items-start gap-4">
                  <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 font-black text-sm flex items-center justify-center shrink-0">
                    {i + 1}
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900 mb-1"><T>{item.point}</T></h3>
                    <p className="text-sm text-gray-600"><T>{item.detail}</T></p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Batches */}
        <section className="section-padding bg-white">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Our NEET Batches</T></h2>
            <p className="section-subtitle text-center mb-10">
              <T>Choose the batch that fits your class and goals. All batches run from our Perumbakkam centre.</T>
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

        {/* What We Offer */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-2xl mb-8 text-center"><T>What GMA Offers for NEET</T></h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { icon: BookOpen, title: 'Complete Courses', desc: 'Biology, Physics & Chemistry — NCERT + beyond, chapter by chapter.' },
                { icon: ClipboardCheck, title: 'NEET Mock Tests', desc: '3-hour 20-min full simulations with OMR-pattern scoring.' },
                { icon: FileText, title: 'Study Material', desc: 'Chapter notes, diagrams, and NCERT summaries.' },
                { icon: BarChart3, title: 'Performance Analytics', desc: 'Track accuracy, speed, and topic mastery across all subjects.' },
                { icon: Users, title: 'Doubt Sessions', desc: 'Regular 1:1 doubt-clearing with subject experts.' },
                { icon: Stethoscope, title: 'Medical Guidance', desc: 'MBBS college counselling guidance via MCC and TN Medical Selection.' },
                { icon: BookOpen, title: 'Biology Diagram Bank', desc: '200+ NCERT Biology diagrams drilled for exam readiness.' },
              ].map((f, i) => (
                <div key={i} className="card-hover p-6 text-center">
                  <div className="w-12 h-12 rounded-xl bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                    <f.icon className="w-6 h-6 text-emerald-600" />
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
            <h2 className="text-3xl font-display font-bold text-white mb-3"><T>Start Your MBBS Journey</T></h2>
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
              <Link href="/neet-pg" className="inline-flex items-center gap-2 border-2 border-white/30 text-white px-8 py-3 rounded-xl font-semibold hover:bg-white/10">
                <T>NEET PG Info</T>
              </Link>
            </div>
          </div>
        </section>

        {/* Disclaimer */}
        <section className="bg-gray-50 py-6">
          <div className="container-wide">
            <p className="text-xs text-gray-600 text-center max-w-3xl mx-auto">
              <T>NEET examination pattern, syllabus, and eligibility are subject to change. Always verify the latest information from the official NEET website (</T><a href="https://neet.nta.nic.in/" target="_blank" rel="noopener noreferrer" className="underline"><T>neet.nta.nic.in</T></a><T>).
              Global Minds Academy is an independent preparation platform and is not affiliated with NTA or any medical council.</T>
            </p>
          </div>
        </section>
        <FaqSection
          title="NEET UG FAQs"
          items={[{"q":"Who conducts NEET UG?","a":"The National Testing Agency conducts NEET UG. Eligibility, syllabus and the current examination process should be verified on neet.nta.nic.in."},{"q":"Which subjects are tested?","a":"The core subject areas are Physics, Chemistry and Biology, with Botany and Zoology included within Biology."},{"q":"What courses can NEET UG support?","a":"NEET UG is used for pathways including MBBS and, subject to current rules, BDS, AYUSH, veterinary and allied-health programmes."},{"q":"How should I plan NCERT revision?","a":"Use the current official syllabus as a checklist, read relevant NCERT chapters carefully, make short recall notes and practise official-style questions."},{"q":"How are admissions and counselling handled?","a":"Admission and counselling procedures depend on the applicable quota and authority. Verify AIQ and state procedures with MCC or the relevant state counselling authority."},{"q":"Do counselling dates and cutoffs stay fixed?","a":"No. Dates, cutoffs, seat counts and eligibility rules vary by year and category. Use the latest official notices only."}]}
        />
      </main>
      <FaqBlock faqs={PAGE_FAQS["neet"]} />
      <Footer />
    </>
  );
}
