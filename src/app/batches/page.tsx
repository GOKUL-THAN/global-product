import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { ArrowRight, BookOpen, FlaskConical, GraduationCap, Stethoscope, Clock, Users, Phone, Calendar, CheckCircle2 } from 'lucide-react';

export const metadata: Metadata = pageMetadata({
  title: 'Batch Timings & Fees — Perumbakkam, Chennai',
  description: 'Batch schedules, timings and fees at Global Minds Academy, Perumbakkam, Chennai for school tuition (CBSE, ICSE, TN Board), JEE and NEET.',
  path: '/batches',
});

const batchSchedule = [
  {
    programme: 'School Tuition — Classes 6–10 (All Boards)',
    icon: BookOpen,
    color: 'from-blue-600 to-indigo-600',
    batches: [
      { name: 'Morning Batch', timing: '7:00 AM – 9:00 AM', days: 'Mon–Sat', format: 'Offline', fee: 'From Rs 2,000–Rs 2,800/month', seats: '15 max' },
      { name: 'Evening Batch', timing: '4:30 PM – 7:00 PM', days: 'Mon–Sat', format: 'Offline', fee: 'From Rs 2,000–Rs 2,800/month', seats: '15 max' },
      { name: 'Weekend Batch', timing: 'Sat & Sun (3 hrs/day)', days: 'Sat–Sun', format: 'Offline', fee: 'From Rs 1,800/month', seats: '20 max' },
      { name: 'Online Live Batch', timing: 'Flexible slots', days: 'Mon–Sat', format: 'Online', fee: 'From Rs 1,500/month', seats: 'Open' },
    ],
    link: '/school-tuition',
  },
  {
    programme: 'Senior School — Classes 11–12 (All Boards)',
    icon: GraduationCap,
    color: 'from-violet-600 to-purple-700',
    batches: [
      { name: 'Regular Batch (Class 11)', timing: '4:30 PM – 7:30 PM', days: 'Mon–Sat', format: 'Offline', fee: 'From Rs 2,500–Rs 3,000/month', seats: '15 max' },
      { name: 'Regular Batch (Class 12)', timing: '4:30 PM – 7:30 PM', days: 'Mon–Sat', format: 'Offline', fee: 'From Rs 2,500–Rs 3,000/month', seats: '15 max' },
      { name: 'Crash Course (Pre-Board)', timing: '8:00 AM – 12:00 PM', days: 'Mon–Sat', format: 'Offline', fee: 'Rs 5,000 one-time', seats: '20 max' },
    ],
    link: '/school-tuition',
  },
  {
    programme: 'JEE Main & Advanced',
    icon: FlaskConical,
    color: 'from-blue-600 to-sky-600',
    batches: [
      { name: 'Foundation Year 1 (Class 11)', timing: '5 days/week · 2 hrs/day', days: 'Mon–Fri', format: 'Offline + Online', fee: 'Rs 5,000/month', seats: '15 max' },
      { name: 'Foundation Year 2 (Class 12)', timing: '5 days/week · 2.5 hrs/day', days: 'Mon–Fri', format: 'Offline + Online', fee: 'Rs 5,500/month', seats: '15 max' },
      { name: '2-Year Integrated', timing: '5 days/week', days: 'Mon–Fri', format: 'Offline + Online', fee: 'Rs 4,800/month', seats: '12 max' },
      { name: 'Dropper Batch', timing: '6 days/week · 3 hrs/day', days: 'Mon–Sat', format: 'Offline · Intensive', fee: 'Rs 6,000/month', seats: '10 max' },
    ],
    link: '/jee',
  },
  {
    programme: 'NEET UG',
    icon: Stethoscope,
    color: 'from-emerald-600 to-cyan-600',
    batches: [
      { name: 'Foundation Year 1 (Class 11)', timing: '5 days/week · 2 hrs/day', days: 'Mon–Fri', format: 'Offline + Online', fee: 'Rs 5,000/month', seats: '15 max' },
      { name: 'Foundation Year 2 (Class 12)', timing: '5 days/week · 2.5 hrs/day', days: 'Mon–Fri', format: 'Offline + Online', fee: 'Rs 5,500/month', seats: '15 max' },
      { name: '2-Year Integrated', timing: '5 days/week', days: 'Mon–Fri', format: 'Offline + Online', fee: 'Rs 4,800/month', seats: '12 max' },
      { name: 'Dropper Batch', timing: '6 days/week · 3 hrs/day', days: 'Mon–Sat', format: 'Offline · Intensive', fee: 'Rs 6,000/month', seats: '10 max' },
    ],
    link: '/neet',
  },
];

const intakeDates = [
  { batch: 'Academic Year Regular Batch', start: 'June / July', enquiry: 'May – June', who: 'All new students for the academic year' },
  { batch: 'January Mid-Year Batch', start: 'January / February', enquiry: 'Nov – Dec', who: 'Students joining mid-year or after transfer' },
  { batch: 'Summer Intensive', start: 'April / May', enquiry: 'March – April', who: 'All classes — advance preparation' },
  { batch: 'Crash Course (Board Exam)', start: 'March (pre-exam)', enquiry: 'Jan – Feb', who: 'Class 10 & 12 — final revision' },
  { batch: 'Dropper Batch (JEE / NEET)', start: 'August', enquiry: 'June – July', who: 'Class 12 passouts re-appearing' },
];

const inclusions = [
  'Concept classes by subject-specialist teachers',
  'Daily Practice Problems (DPPs) after every class',
  'Weekly chapter tests (timed, GMA format)',
  'Error analysis sessions after every test',
  'Monthly progress report shared with parents',
  'Recorded class access (online batches)',
  '1:1 doubt sessions (6 days/week)',
  'Chapter notes and formula sheets',
  'Mock tests (full-length, board/exam pattern)',
  'Scholarships and sibling concessions available',
];

export default function BatchesPage() {
  return (
    <>
      <Navbar />
      <main>
        <section className="bg-gradient-to-b from-slate-50 via-blue-50/25 to-white pt-32 pb-20 border-b border-slate-200/80">
          <div className="container-wide">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200/80 text-blue-900 text-xs font-semibold mb-5">
                <Calendar className="w-4 h-4 text-blue-600" />{' '}<T>Batch Schedules · Timings · Fees</T>
              </div>
              <h1 className="text-4xl sm:text-5xl font-display font-black text-slate-900 mb-5 tracking-tight">
                <T>Programmes &amp;</T>{' '}<span className="text-blue-600"><T>Batch Schedule</T></span>
              </h1>
              <p className="text-lg text-slate-600 max-w-2xl leading-relaxed mb-6">
                <T>All batch timings, formats, seat limits, and indicative fees for every programme at Global Minds Academy, Perumbakkam Chennai. Contact us to confirm current availability.</T>
              </p>
              <div className="grid sm:grid-cols-3 gap-4 mb-6 text-sm">
                {[
                  { icon: Users, label: 'Max Batch Size', value: '15 students' },
                  { icon: Clock, label: 'Centre Hours', value: 'Mon–Sat, 7 AM–8 PM' },
                  { icon: Phone, label: 'Enquiries', value: '+91 91500 01234' },
                ].map((item, i) => (
                  <div key={i} className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-xs flex items-center gap-3">
                    <item.icon className="w-5 h-5 text-brand-600 shrink-0" />
                    <div><p className="text-xs text-gray-500"><T>{item.label}</T></p><p className="font-bold text-gray-900 text-sm"><T>{item.value}</T></p></div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-4">
                <Link href="/contact" className="inline-flex items-center gap-2 bg-blue-600 text-white px-7 py-3.5 rounded-xl font-bold text-sm hover:bg-blue-700 shadow-md shadow-blue-500/25">
                  <T>Enquire Now</T>{' '}<ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/admissions" className="inline-flex items-center gap-2 border border-slate-300 bg-white text-slate-700 px-7 py-3.5 rounded-xl font-semibold text-sm hover:bg-slate-50">
                  <T>Admissions Info</T>
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Batch Schedule &amp; Fees</T></h2>
            <p className="section-subtitle text-center mb-10"><T>Indicative fees — exact pricing confirmed at counselling. All fees are per student per month unless noted.</T></p>
            <div className="space-y-10">
              {batchSchedule.map((prog) => (
                <div key={prog.programme} className="bg-white rounded-3xl border border-gray-100 overflow-hidden shadow-sm">
                  <div className={`bg-gradient-to-r ${prog.color} px-6 py-5 flex items-center gap-4`}>
                    <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center"><prog.icon className="w-5 h-5 text-white" /></div>
                    <div>
                      <h3 className="font-display font-bold text-white text-lg"><T>{prog.programme}</T></h3>
                      <Link href={prog.link} className="text-white/70 text-xs hover:text-white hover:underline"><T>View full programme details</T></Link>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-50 border-b border-gray-100">
                          {['Batch', 'Timing', 'Days', 'Format', 'Fee', 'Seats'].map((h) => (
                            <th key={h} className="text-left px-5 py-3 font-semibold text-gray-600 text-xs"><T>{h}</T></th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {prog.batches.map((batch, i) => (
                          <tr key={batch.name} className={`border-b border-gray-50 ${i % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}`}>
                            <td className="px-5 py-3 font-semibold text-gray-900 text-sm"><T>{batch.name}</T></td>
                            <td className="px-5 py-3 text-gray-700 text-sm"><T>{batch.timing}</T></td>
                            <td className="px-5 py-3 text-gray-600 text-sm"><T>{batch.days}</T></td>
                            <td className="px-5 py-3">
                              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${batch.format.includes('Online') ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'}`}><T>{batch.format}</T></span>
                            </td>
                            <td className="px-5 py-3 font-bold text-brand-600 text-sm"><T>{batch.fee}</T></td>
                            <td className="px-5 py-3 text-gray-600 text-sm"><T>{batch.seats}</T></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-400 text-center mt-6">
              <T>* All fees are indicative. Final fees confirmed at the counselling session.</T>{' '}
              <Link href="/contact" className="text-brand-600 hover:underline"><T>Merit scholarships and sibling concessions available.</T></Link>
            </p>
          </div>
        </section>

        <section className="section-padding bg-white">
          <div className="container-wide max-w-4xl">
            <h2 className="section-title text-center mb-3"><T>Upcoming Intake Dates</T></h2>
            <p className="section-subtitle text-center mb-10"><T>Enquire early — batches fill quickly once applications open.</T></p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100">
                <thead>
                  <tr className="bg-brand-600 text-white">
                    {['Batch Type', 'Start Period', 'Enquiry Window', 'Who Should Enrol'].map((h) => (
                      <th key={h} className="text-left px-5 py-3.5 font-semibold"><T>{h}</T></th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {intakeDates.map((row, i) => (
                    <tr key={row.batch} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-5 py-3 font-semibold text-gray-900"><T>{row.batch}</T></td>
                      <td className="px-5 py-3 text-brand-600 font-semibold"><T>{row.start}</T></td>
                      <td className="px-5 py-3 text-gray-600"><T>{row.enquiry}</T></td>
                      <td className="px-5 py-3 text-gray-600 text-xs"><T>{row.who}</T></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-gray-400 text-center mt-3"><T>* Dates are approximate. Call +91 91500 01234 to confirm current batch status.</T></p>
          </div>
        </section>

        <section className="section-padding bg-gray-50">
          <div className="container-wide max-w-3xl mx-auto">
            <h2 className="section-title text-center mb-3"><T>What Every Batch Includes</T></h2>
            <p className="section-subtitle text-center mb-10"><T>Regardless of programme or batch type, every GMA student gets these.</T></p>
            <div className="grid sm:grid-cols-2 gap-4">
              {inclusions.map((item, i) => (
                <div key={i} className="flex items-center gap-3 text-gray-700">
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                  <span className="text-sm"><T>{item}</T></span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="section-padding bg-brand-600">
          <div className="container-wide text-center">
            <h2 className="text-3xl font-display font-bold text-white mb-3"><T>Book a Free Demo Class</T></h2>
            <p className="text-blue-100/80 mb-6 max-w-lg mx-auto">
              <T>Call</T>{' '}<a href="tel:+919150001234" className="text-white font-bold hover:underline"><T>+91 91500 01234</T></a>{' '}<T>or fill the enquiry form to book a free trial class before you decide.</T>
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              <Link href="/contact" className="inline-flex items-center gap-2 bg-white text-brand-700 px-8 py-3 rounded-xl font-semibold hover:bg-gray-50 shadow-xl">
                <T>Send Enquiry</T>{' '}<ArrowRight className="w-4 h-4" />
              </Link>
              <a href="tel:+919150001234" className="inline-flex items-center gap-2 border-2 border-white/30 text-white px-8 py-3 rounded-xl font-semibold hover:bg-white/10">
                <Phone className="w-4 h-4" />{' '}<T>Call Now</T>
              </a>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
