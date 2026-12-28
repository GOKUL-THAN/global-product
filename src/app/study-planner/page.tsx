import { T } from '@/components/site/SiteText';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import Link from 'next/link';
import { ArrowRight, Calendar, Target, Clock, BarChart3, CheckCircle2, Zap } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import FaqSection from '@/components/layout/FaqSection';

export const metadata: Metadata = pageMetadata({
  title: 'Free Study Planner for Board, JEE & NEET Students',
  description: 'Plan daily and weekly study goals for board exams, JEE and NEET with this free study planner.',
  path: '/study-planner',
});

const features = [
  { icon: Calendar, title: 'Daily & Weekly Schedules', desc: 'Build a personalised timetable that fits your routine and activities.' },
  { icon: Target, title: 'Goal Setting', desc: 'Set chapter completion goals and track how close you are to meeting them.' },
  { icon: Clock, title: 'Session Timers', desc: 'Stay focused with built-in session timers and regular reminder alerts.' },
  { icon: BarChart3, title: 'Progress Analytics', desc: 'Visual charts showing completed topics, time spent, and study streaks.' },
  { icon: CheckCircle2, title: 'Task Checklists', desc: 'Mark topics, chapters, and revision tasks as done to stay organised.' },
  { icon: Zap, title: 'Smart Suggestions', desc: 'Get recommended study topics based on your weak areas and exam dates.' },
];

const steps = [
  { step: '1', title: 'Get Your Account', desc: 'The academy creates your sign-in for the full Study Planner.' },
  { step: '2', title: 'Set Your Exam', desc: 'Choose your entrance exam and upcoming exam dates.' },
  { step: '3', title: 'Build Your Plan', desc: 'Choose subjects and the planner generates a suggested schedule.' },
  { step: '4', title: 'Study & Track', desc: 'Follow the plan, mark tasks done, and watch your progress grow.' },
];

export default function StudyPlannerPage() {
  return (
    <>
      <Navbar />
      <main>
        {/* Hero — Premium Light Theme */}
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Resources","href":"/search"},{"label":"Study Planner"}]}
          badge="Plan · Practise · Review"
          icon="calendar"
          title="Smart Study Planner"
          text="Build a realistic daily and weekly plan around syllabus topics, revision, timed practice, breaks and progress reviews."
          actions={[{"label":"Open student login","href":"/login","accent":true},{"label":"Ask for guidance","href":"/contact"}]}
        />

        {/* Features */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Planner Features</T></h2>
            <p className="section-subtitle text-center mb-12"><T>Everything you need for structured, consistent preparation.</T></p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {features.map((f, i) => (
                <div key={i} className="card-hover p-6">
                  <div className="w-12 h-12 rounded-xl bg-brand-100 flex items-center justify-center mb-4">
                    <f.icon className="w-6 h-6 text-brand-600" />
                  </div>
                  <h3 className="font-display font-bold text-gray-900 mb-2"><T>{f.title}</T></h3>
                  <p className="text-sm text-gray-500"><T>{f.desc}</T></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="section-padding">
          <div className="container-wide max-w-3xl">
            <h2 className="section-title text-center mb-3"><T>How It Works</T></h2>
            <p className="section-subtitle text-center mb-12"><T>Get started in four simple steps.</T></p>
            <div className="space-y-6">
              {steps.map((s, i) => (
                <div key={i} className="flex items-start gap-5">
                  <div className="w-12 h-12 rounded-2xl bg-brand-600 text-white flex items-center justify-center font-display font-bold text-lg shrink-0 shadow-lg">
                    <T>{s.step}</T>
                  </div>
                  <div className="pt-2">
                    <h3 className="font-display font-bold text-gray-900 mb-1"><T>{s.title}</T></h3>
                    <p className="text-sm text-gray-500"><T>{s.desc}</T></p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="section-padding bg-brand-600">
          <div className="container-wide text-center">
            <h2 className="text-3xl font-display font-bold text-white mb-4"><T>Ready to Plan Smarter?</T></h2>
            <p className="text-blue-100/80 mb-8 max-w-lg mx-auto">
              <T>Students who plan their study schedule perform better. Start yours today — it&apos;s free.</T>
            </p>
            <Link href="/student/planner" className="inline-flex items-center gap-2 bg-white text-brand-700 px-8 py-3 rounded-xl font-semibold hover:bg-gray-50 shadow-xl">
              <T>Open Study Planner</T>{' '}<ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>
        <FaqSection
          title="Study Planner FAQs"
          items={[{"q":"Can the planner create a JEE or NEET schedule for me?","a":"This public page explains planning principles. Automatically generated plans depend on the features available in the student portal."},{"q":"How many study hours should I plan?","a":"Use the hours you can sustain consistently. A balanced plan includes concept study, practice, revision, tests, sleep and breaks."},{"q":"How often should I take mock tests?","a":"Start with topic tests, then add timed sectional and full-length tests when the relevant syllabus is ready."},{"q":"What if I miss a planned task?","a":"Move it into the next feasible study block instead of doubling the next day. Review the plan weekly and adjust the workload."}]}
        />
      </main>
      <Footer />
    </>
  );
}
