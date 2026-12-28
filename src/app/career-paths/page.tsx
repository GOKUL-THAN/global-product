import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import CareerAssessmentClient from '@/components/career/CareerAssessmentClient';
import { ArrowRight, ExternalLink, CheckCircle2, AlertCircle } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import FaqSection from '@/components/layout/FaqSection';

export const metadata: Metadata = pageMetadata({
  title: 'Career Guidance After 10th & 12th — Career Paths',
  description: 'Explore career paths after Class 10 and 12: engineering, medicine, commerce, arts and more, with the entrance exams each one needs.',
  path: '/career-paths',
});

const streams = [
  {
    stream: 'Engineering',
    icon: '⚙️',
    color: 'from-violet-700 to-violet-500',
    bg: 'bg-violet-50 border-violet-200',
    subjects: 'Physics + Chemistry + Mathematics',
    topExam: 'JEE Main → JEE Advanced',
    paths: [
      {
        title: 'IIT Route (JEE Advanced)',
        steps: ['Build a strong PCM foundation', 'JEE Main — qualify top ~2.5L', 'JEE Advanced — appear and qualify', 'JoSAA counselling for IIT seat', 'B.Tech (4 years) at IIT'],
        outcome: 'B.Tech from IIT → Research, IIM, FAANG, startups, PSU',
        examUrl: 'https://jeeadv.ac.in/',
        counsellingUrl: 'https://josaa.admissions.nic.in/',
      },
      {
        title: 'NIT / IIIT Route (JEE Main)',
        steps: ['Build a strong PCM foundation', 'JEE Main — rank below 1L preferred', 'JoSAA counselling for NIT/IIIT seat', 'B.Tech (4 years) at NIT/IIIT'],
        outcome: 'B.Tech from NIT → Core engineering, IT, PSU, higher education',
        examUrl: 'https://jeemain.nta.nic.in/',
        counsellingUrl: 'https://josaa.admissions.nic.in/',
      },
      {
        title: 'Private Universities (VITEEE / SRMJEEE)',
        steps: ['Meet the required PCM subject prerequisites', 'VITEEE or SRMJEEE', 'Direct admission to VIT / SRM', 'B.Tech (4 years)'],
        outcome: 'B.Tech from private university → IT, Product, Core engineering',
        examUrl: 'https://viteee.vit.ac.in/',
        counsellingUrl: 'https://www.srmist.edu.in/admissions/',
      },
      {
        title: 'TN Engineering (TNEA)',
        steps: ['Meet current TNEA eligibility criteria', 'No separate entrance exam (marks-based)', 'TNEA web counselling', 'B.E./B.Tech at TN colleges'],
        outcome: 'B.E./B.Tech from TN college → Core engineering, IT, government sector',
        examUrl: 'https://www.tneaonline.org/',
        counsellingUrl: 'https://www.tneaonline.org/',
      },
    ],
  },
  {
    stream: 'Medicine & Allied Health',
    icon: '🩺',
    color: 'from-emerald-700 to-emerald-500',
    bg: 'bg-emerald-50 border-emerald-200',
    subjects: 'Physics + Chemistry + Biology',
    topExam: 'NEET UG',
    paths: [
      {
        title: 'MBBS Route (NEET UG)',
        steps: ['Build a strong PCB foundation with Biology focus', 'NEET UG — national level exam', 'MCC counselling (AIQ) or TN Medical Selection', 'MBBS (5.5 years including internship)'],
        outcome: 'MBBS → MD/MS specialisation, General Practice, Research, UPSC Medical services',
        examUrl: 'https://neet.nta.nic.in/',
        counsellingUrl: 'https://mcc.nic.in/',
      },
      {
        title: 'BDS — Dental Surgery',
        steps: ['Meet the required PCB subject prerequisites', 'NEET UG qualification', 'MCC / State counselling for BDS seats', 'BDS (5 years including internship)'],
        outcome: 'BDS → MDS specialisation, Private practice, Research',
        examUrl: 'https://neet.nta.nic.in/',
        counsellingUrl: 'https://mcc.nic.in/',
      },
      {
        title: 'Allied Health Sciences',
        steps: ['Meet the subject prerequisites for the selected programme', 'NEET UG or state-level exam, where applicable', 'B.Pharm, B.Sc Nursing, BPT, BASLP, etc.', '3–4 year undergraduate programme'],
        outcome: 'Allied health professional → Hospital, Research, Industry, Government',
        examUrl: 'https://neet.nta.nic.in/',
        counsellingUrl: 'https://mcc.nic.in/',
      },
      {
        title: 'AYUSH (Ayurveda / Homoeopathy)',
        steps: ['Meet the required PCB subject prerequisites', 'NEET UG qualification', 'AYUSH counselling', 'BAMS / BHMS / BUMS (5.5 years)'],
        outcome: 'AYUSH practitioner → Clinical practice, Wellness sector, Government service',
        examUrl: 'https://neet.nta.nic.in/',
        counsellingUrl: 'https://aaccc.gov.in/',
      },
    ],
  },
  {
    stream: 'Commerce & Management',
    icon: '💼',
    color: 'from-amber-500 to-orange-500',
    bg: 'bg-amber-50 border-amber-200',
    subjects: 'Accountancy + Business Studies + Economics + Maths',
    topExam: 'CUET UG / CA Foundation',
    paths: [
      {
        title: 'Chartered Accountancy (CA)',
        steps: ['Complete the entry qualification for CA Foundation', 'CA Foundation exam (ICAI)', 'CA Intermediate → CA Final', '3-year articleship (practical training)', 'CA Qualified'],
        outcome: 'CA → Big 4 firms, CFO roles, Entrepreneurship, Tax, Audit',
        examUrl: 'https://www.icai.org/',
        counsellingUrl: 'https://www.icai.org/',
      },
      {
        title: 'B.Com / BBA → MBA',
        steps: ['Meet the selected institution’s entry requirements', 'CUET UG for central universities', 'B.Com or BBA (3 years)', 'MBA entrance — CAT/XAT/SNAP', 'MBA from IIM or top B-school'],
        outcome: 'MBA → Management, Consulting, Finance, Marketing, Entrepreneurship',
        examUrl: 'https://cuet.samarth.ac.in/',
        counsellingUrl: 'https://cuet.samarth.ac.in/',
      },
    ],
  },
  {
    stream: 'Science (Non-Engineering)',
    icon: '🔬',
    color: 'from-blue-700 to-blue-500',
    bg: 'bg-blue-50 border-blue-200',
    subjects: 'Physics + Chemistry + Mathematics / Biology',
    topExam: 'CUET UG / IISER IAT / NEST',
    paths: [
      {
        title: 'IISER Route (Pure Science Research)',
        steps: ['Meet current IISER admission eligibility criteria', 'IISER Aptitude Test (IAT) or JEE Main merit', 'BS-MS Dual Degree at IISER (5 years)', 'Research internships throughout'],
        outcome: 'BS-MS from IISER → PhD abroad/India, Research scientist, Academics',
        examUrl: 'https://iiseradmission.in/',
        counsellingUrl: 'https://iiseradmission.in/',
      },
      {
        title: 'B.Sc → M.Sc Route',
        steps: ['Meet the selected programme’s subject prerequisites', 'CUET UG for central universities', 'B.Sc (3 years)', 'IIT JAM / CUET PG for M.Sc', 'M.Sc at IIT or central university'],
        outcome: 'M.Sc → PhD, Research, Data Science, Government research labs (ISRO, DRDO, BARC)',
        examUrl: 'https://cuet.samarth.ac.in/',
        counsellingUrl: 'https://cuet.samarth.ac.in/',
      },
    ],
  },
  {
    stream: 'Law',
    icon: '⚖️',
    color: 'from-slate-700 to-slate-500',
    bg: 'bg-slate-50 border-slate-200',
    subjects: 'Any stream — English proficiency important',
    topExam: 'CLAT',
    paths: [
      {
        title: '5-Year Integrated Law (BA LLB / BBA LLB)',
        steps: ['Meet current CLAT eligibility criteria', 'CLAT — Common Law Admission Test', 'National Law University (NLU) admission', 'BA LLB or BBA LLB (5 years)'],
        outcome: 'LLB → Litigation, Corporate Law, Government Legal Services, Judiciary',
        examUrl: 'https://consortiumofnlus.ac.in/',
        counsellingUrl: 'https://consortiumofnlus.ac.in/',
      },
    ],
  },
  {
    stream: 'Defence',
    icon: '🎖️',
    color: 'from-green-800 to-green-600',
    bg: 'bg-green-50 border-green-200',
    subjects: 'Mathematics + Physics (for NDA)',
    topExam: 'NDA / CDS',
    paths: [
      {
        title: 'NDA Route',
        steps: ['Meet current NDA eligibility criteria', 'NDA written exam — UPSC', 'SSB Interview', 'NDA training (3 years at Pune)', 'Commissioned as Officer in Indian Armed Forces'],
        outcome: 'Army / Navy / Air Force Officer → Full career, PG options, Admin services',
        examUrl: 'https://www.upsc.gov.in/',
        counsellingUrl: 'https://www.upsc.gov.in/',
      },
    ],
  },
];

export default function CareerPathsPage() {
  return (
    <>
      <Navbar />
      <main>
        {/* Hero — Premium Light Theme */}
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Career Paths"}]}
          badge="Plan Your Next Step"
          icon="compass"
          title="Career pathways & guidance"
          text="Explore engineering, medicine, commerce, science, law and defence pathways, including subject requirements and official examination routes."
          actions={[{"label":"Ask academic guidance","href":"/contact","accent":true},{"label":"Explore colleges","href":"/college-guide"}]}
        />

        {/* Disclaimer */}
        <section className="bg-amber-50 border-b border-amber-200">
          <div className="container-wide py-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-800">
                <T>Career pathway information is for guidance only. Eligibility criteria, seat availability,
                and exam patterns change annually. Always verify from official institutional sources.
                Global Minds Academy does not guarantee admission or specific career outcomes.</T>
              </p>
            </div>
          </div>
        </section>

        {/* Interactive Career Assessment & Counselling */}
        <CareerAssessmentClient />

        {/* Stream cards */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-center mb-12"><T>Choose Your Stream</T></h2>

            <div className="space-y-10">
              {streams.map((stream) => (
                <div key={stream.stream} className={`rounded-3xl border p-6 sm:p-8 ${stream.bg}`}>
                  {/* Stream header */}
                  <div className="flex items-start gap-4 mb-6">
                    <span className="text-4xl"><T>{stream.icon}</T></span>
                    <div>
                      <h3 className="font-display font-bold text-gray-900 text-2xl"><T>{stream.stream}</T></h3>
                      <p className="text-sm text-gray-600 mt-1">
                        <strong><T>Core subjects:</T></strong> <T>{stream.subjects}</T>
                      </p>
                      <p className="text-sm text-blue-600 font-semibold mt-0.5">
                        <T>Main entrance:</T>{' '}<T>{stream.topExam}</T>
                      </p>
                    </div>
                  </div>

                  {/* Paths grid */}
                  <div className="grid md:grid-cols-2 gap-5">
                    {stream.paths.map((path) => (
                      <div key={path.title} className="bg-white rounded-2xl p-5 border border-white hover:shadow-sm transition-shadow">
                        <div className={`bg-gradient-to-r ${stream.color} text-white text-xs font-bold px-3 py-1 rounded-full w-fit mb-3`}>
                          <T>{path.title}</T>
                        </div>

                        <ol className="space-y-2 mb-4">
                          {path.steps.map((step, i) => (
                            <li key={i} className="flex items-start gap-2.5 text-xs text-gray-700">
                              <span className={`w-5 h-5 rounded-full bg-gradient-to-r ${stream.color} text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5`}>
                                {i + 1}
                              </span>
                              <T>{step}</T>
                            </li>
                          ))}
                        </ol>

                        <div className="bg-gray-50 rounded-xl p-3 mb-4 border border-gray-100">
                          <div className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                            <p className="text-xs text-gray-700"><strong><T>Outcome:</T></strong> <T>{path.outcome}</T></p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <a href={path.examUrl} target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-blue-600 font-semibold hover:underline">
                            <T>Exam Portal</T>{' '}<ExternalLink className="w-3 h-3" />
                          </a>
                          {path.counsellingUrl !== path.examUrl && (
                            <a href={path.counsellingUrl} target="_blank" rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-blue-600 hover:underline">
                              <T>Counselling</T>{' '}<ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Preparation CTA */}
        <section className="section-padding bg-gradient-to-b from-blue-50/50 via-slate-50 to-white border-t border-blue-100">
          <div className="container-wide text-center">
            <h2 className="text-2xl sm:text-3xl font-display font-black text-slate-900 mb-4">
              <T>Start Your Preparation Today</T>
            </h2>
            <p className="text-slate-600 mb-8 max-w-lg mx-auto font-medium">
              <T>Now that you know your path — speak with our admissions team to choose the right programme
              and create a personalised study plan.</T>
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link href="/admissions" className="btn bg-blue-600 text-white hover:bg-blue-700 font-bold px-8 py-3 shadow-md shadow-blue-500/25">
                <T>Explore Admissions</T>
              </Link>
              <Link href="/college-guide" className="btn bg-white border-2 border-slate-300 text-slate-800 hover:border-blue-600 hover:text-blue-600 hover:bg-blue-50/50 shadow-sm px-8 py-3">
                <T>College Guide</T>{' '}<ArrowRight className="w-4 h-4 ml-1" />
              </Link>
              <Link href="/contact" className="btn bg-white border-2 border-slate-300 text-slate-800 hover:border-blue-600 hover:text-blue-600 hover:bg-blue-50/50 shadow-sm px-8 py-3">
                <T>Talk to Admissions</T>
              </Link>
            </div>
          </div>
        </section>
        <FaqSection
          title="Career Pathway FAQs"
          items={[{"q":"Which subjects should I choose in school?","a":"Subject selection depends on the intended career and the school’s subject options. Engineering commonly requires Mathematics and Science, while medical pathways commonly require Biology and related science subjects."},{"q":"Do all careers require an entrance examination?","a":"No. Some careers use entrance examinations, while others depend on direct degree admission, portfolio requirements or later professional selection."},{"q":"Can I change my career direction later?","a":"Many routes offer subject or degree overlap, but requirements differ by institution. Review prerequisites and official eligibility before changing a pathway."},{"q":"Does Global Minds Academy guarantee admission or employment?","a":"No. Academic guidance does not guarantee admission, ranking, employment or a specific outcome. Use official authorities and institutions for decisions."}]}
        />
      </main>
      <Footer />
    </>
  );
}
