import { T } from '@/components/site/SiteText';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Phone, Mail, GraduationCap, ClipboardList, Users } from 'lucide-react';
import { PhoneLink, EmailLink, PhoneText, EmailText, HoursText } from '@/components/site/SiteContact';
import PageHero from '@/components/layout/PageHero';

export const metadata: Metadata = pageMetadata({
  title: 'Admissions — Tuition & JEE/NEET Coaching, Perumbakkam',
  description: 'How to join Global Minds Academy in Perumbakkam, Chennai: enquiry, free demo class and enrolment for school tuition, JEE and NEET batches.',
  path: '/admissions',
});

const steps = [
  {
    icon: ClipboardList,
    title: 'Submit an Enquiry',
    desc: <><T>Fill the contact form or call</T>{' '}<PhoneText /><T>. We respond within 2 hours on working days.</T></>,
  },
  {
    icon: Users,
    title: 'Free Counselling Session',
    desc: 'Discuss your target exam, goals, and the right preparation programme. No obligation.',
  },
  {
    icon: GraduationCap,
    title: 'Choose Your Programme',
    desc: 'Choose a preparation programme and learning format (online / offline / hybrid).',
  },
  {
    icon: CheckCircle2,
    title: 'Complete Enrolment',
    desc: 'Pay fees, get your login credentials, and access learning materials immediately.',
  },
];

const programmes = [
  { name: 'JEE Main & Advanced', format: 'Online & Offline', fees: 'From ₹5,000/month' },
  { name: 'NEET UG Preparation', format: 'Online & Offline', fees: 'From ₹5,000/month' },
];

export default function AdmissionsPage() {
  return (
    <>
      <Navbar />
      <main>
        {/* Hero */}
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Admissions"}]}
          badge="Admissions & Enrolment"
          icon="graduation-cap"
          title="Admissions & enrolment"
          text="Begin with a programme enquiry, speak with the academic team and confirm availability, fees and next steps before enrolment."
          actions={[{"label":"Send an enquiry","href":"/contact","accent":true},{"label":"Explore programmes","href":"/school-tuition"}]}
        />

        {/* Enrolment Steps */}
        <section className="section-padding">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>How to Enrol</T></h2>
            <p className="section-subtitle text-center mb-6"><T>Our admission process is quick and straightforward.</T></p>

            {/* Intake dates notice */}
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-10 text-center max-w-2xl mx-auto">
              <p className="text-sm text-amber-900">
                <T>📅 New batches start every</T>{' '}<strong><T>July (Academic Year)</T></strong>{' '}<T>and</T>{' '}<strong><T>January (Mid-Year)</T></strong><T>.
                Contact us in</T>{' '}<strong><T>May–June</T></strong>{' '}<T>or</T>{' '}<strong><T>November–December</T></strong>{' '}<T>to secure your seat early.</T>
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
              {steps.map((step, i) => (
                <div key={i} className="card p-6 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-brand-100 flex items-center justify-center mx-auto mb-4">
                    <step.icon className="w-7 h-7 text-brand-600" />
                  </div>
                  <div className="text-xs font-bold text-brand-500 uppercase tracking-wider mb-2"><T>Step</T>{' '}{i + 1}</div>
                  <h3 className="font-display font-bold text-gray-900 mb-2"><T>{step.title}</T></h3>
                  <p className="text-sm text-gray-500">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Programmes with fees */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Programmes &amp; Fees</T></h2>
            <p className="section-subtitle text-center mb-12">
              <T>Indicative fees — contact us for exact pricing based on your programme and batch type.</T>
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {programmes.map((prog, i) => (
                <div key={i} className="card p-5 hover:border-brand-200 transition-colors">
                  <h3 className="font-semibold text-gray-900 text-sm mb-2"><T>{prog.name}</T></h3>
                  <div className="flex flex-col gap-1">
                    <span className="badge bg-gray-100 text-gray-600 text-xs w-fit"><T>{prog.format}</T></span>
                    <span className="text-xs font-bold text-emerald-600 mt-1"><T>{prog.fees}</T></span>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-600 text-center mt-5">
              <T>* Fees are per student per month and vary by batch size and format. All prices include study material.</T>
            </p>
          </div>
        </section>

        {/* Contact */}
        <section className="section-padding">
          <div className="container-wide">
            <div className="max-w-2xl mx-auto text-center">
              <h2 className="section-title mb-3"><T>Have Questions?</T></h2>
              <p className="section-subtitle mb-8">
                <T>Our admissions team responds within 2 hours on working days.</T>
              </p>
              <div className="grid sm:grid-cols-2 gap-4 mb-8">
                <PhoneLink className="card p-5 flex items-center gap-3 hover:shadow-md transition-shadow">
                  <div className="w-10 h-10 rounded-xl bg-brand-100 flex items-center justify-center shrink-0">
                    <Phone className="w-5 h-5 text-brand-600" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs text-gray-500 mb-0.5"><T>Phone / WhatsApp</T></div>
                    <div className="font-semibold text-gray-900 text-sm"><PhoneText /></div>
                    <div className="text-xs text-gray-600"><HoursText /></div>
                  </div>
                </PhoneLink>
                <EmailLink className="card p-5 flex items-center gap-3 hover:shadow-md transition-shadow">
                  <div className="w-10 h-10 rounded-xl bg-brand-100 flex items-center justify-center shrink-0">
                    <Mail className="w-5 h-5 text-brand-600" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs text-gray-500 mb-0.5"><T>Email</T></div>
                    <div className="font-semibold text-gray-900 text-sm"><EmailText /></div>
                  </div>
                </EmailLink>
              </div>
              <div className="flex flex-wrap justify-center gap-4">
                <Link href="/contact" className="btn-primary inline-flex items-center gap-2">
                  <T>Send an Enquiry</T>{' '}<ArrowRight className="w-4 h-4" />
                </Link>
                <Link href="/login" className="btn-secondary inline-flex">
                  <T>Portal Sign In</T>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Documents Required */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide max-w-2xl mx-auto">
            <h2 className="section-title text-center mb-3"><T>Documents Required at Enrolment</T></h2>
            <p className="section-subtitle text-center mb-8"><T>Please bring originals and one photocopy of each when visiting the centre.</T></p>
            <div className="card p-6">
              <ul className="space-y-3">
                {[
                  { doc: 'Government-issued identity document', note: 'Any valid identity document is acceptable' },
                  { doc: '2 passport-size photographs', note: 'Recent, white background preferred' },
                  { doc: 'Parent / Guardian contact details', note: 'Mobile number and WhatsApp number for progress reports' },
                ].map((item, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-gray-900 text-sm"><T>{item.doc}</T></p>
                      <p className="text-xs text-gray-500"><T>{item.note}</T></p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-gray-600 mt-5 border-t pt-4">
                <T>All documents are used for verification only and are stored securely. We do not share student data with third parties.</T>
              </p>
            </div>
          </div>
        </section>

        {/* Batch Start Dates */}
        <section className="section-padding bg-white">
          <div className="container-wide max-w-3xl mx-auto">
            <h2 className="section-title text-center mb-3"><T>Upcoming Batch Start Dates</T></h2>
            <p className="section-subtitle text-center mb-8">
              <T>Contact us to confirm current batch availability and seat status before enquiring.</T>
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100">
                <thead>
                  <tr className="bg-brand-600 text-white">
                    <th className="text-left px-5 py-3.5 font-semibold"><T>Batch Type</T></th>
                    <th className="text-left px-5 py-3.5 font-semibold"><T>Start Period</T></th>
                    <th className="text-left px-5 py-3.5 font-semibold"><T>Who Should Enrol</T></th>
                    <th className="text-left px-5 py-3.5 font-semibold"><T>Enquiry Window</T></th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    { batch: 'JEE Preparation', start: 'June / July', who: 'JEE Main and Advanced aspirants', enquiry: 'May – June' },
                    { batch: 'NEET UG Preparation', start: 'June / July', who: 'NEET UG aspirants', enquiry: 'May – June' },
                    { batch: 'Focused Revision Batch', start: 'January / February', who: 'Candidates preparing for an upcoming attempt', enquiry: 'November – December' },
                    { batch: 'Repeat Candidate Batch', start: 'August', who: 'Candidates preparing for another attempt', enquiry: 'June – July' },
                  ].map((row, i) => (
                    <tr key={row.batch} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-5 py-3 font-semibold text-gray-900 text-sm"><T>{row.batch}</T></td>
                      <td className="px-5 py-3 text-gray-700 text-sm"><T>{row.start}</T></td>
                      <td className="px-5 py-3 text-gray-600 text-xs"><T>{row.who}</T></td>
                      <td className="px-5 py-3 text-brand-600 font-semibold text-xs"><T>{row.enquiry}</T></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-gray-600 text-center mt-3">
              <T>* Dates are approximate and subject to change. Contact</T>{' '}<PhoneText />{' '}<T>to confirm current availability and register your interest early — batches fill quickly.</T>
            </p>
          </div>
        </section>

      </main>
      <Footer />
    </>
  );
}