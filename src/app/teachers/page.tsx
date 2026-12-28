import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import TeachersList from '@/components/teachers/TeachersList';
import prisma from '@/lib/db';
import { GraduationCap, Star, BookOpen, Award } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

export const metadata: Metadata = pageMetadata({
  title: 'Our Faculty',
  description: 'The teaching team at Global Minds Academy, Perumbakkam, Chennai.',
  path: '/teachers',
});

const staticFaculty = [
  {
    id: 'static-1',
    name: 'Mr. Ramesh Kumar',
    initials: 'RK',
    qualification: 'M.Sc. Mathematics, B.Ed.',
    subjects: ['Mathematics', 'JEE Mathematics'],
    experience: '12 years — JEE Mathematics',
    bio: 'Specialises in building conceptual clarity in Algebra, Calculus, and Coordinate Geometry for JEE. Known for making abstract topics accessible through real-world examples.',
    color: 'bg-blue-700',
  },
  {
    id: 'static-2',
    name: 'Ms. Priya Menon',
    initials: 'PM',
    qualification: 'M.Sc. Physics, B.Ed.',
    subjects: ['Physics', 'JEE Physics', 'NEET Physics'],
    experience: '9 years — JEE / NEET Physics',
    bio: 'Expert in Mechanics, Electromagnetism, and Modern Physics. Her structured problem-solving approach has helped hundreds of students crack JEE and NEET.',
    color: 'bg-violet-700',
  },
  {
    id: 'static-3',
    name: 'Mr. Senthil Kumar',
    initials: 'SK',
    qualification: 'M.Sc. Chemistry, B.Ed.',
    subjects: ['Chemistry', 'JEE Chemistry', 'NEET Chemistry'],
    experience: '10 years — Organic & Physical Chemistry',
    bio: 'Deep expertise in Organic Chemistry mechanisms and Physical Chemistry numericals. Preferred by NEET students for his NCERT-focused revision methodology and systematic approach to reactions.',
    color: 'bg-orange-600',
  },
  {
    id: 'static-4',
    name: 'Ms. Kavitha Nair',
    initials: 'KN',
    qualification: 'M.Sc. Biology, B.Ed.',
    subjects: ['Biology', 'NEET Biology'],
    experience: '8 years — NEET Biology',
    bio: 'Expert in Botany and Zoology for NEET UG. Her comprehensive revision sessions and diagram-focused teaching support strong performance in Biology.',
    color: 'bg-emerald-700',
  },
];

async function getDBTeachers() {
  try {
    return await prisma.teacherProfile.findMany({
      where: { showOnWebsite: true, isVerified: true },
      include: { user: { select: { firstName: true, lastName: true, bio: true, avatarUrl: true } } },
      orderBy: { displayOrder: 'asc' },
      take: 12,
    });
  } catch { return []; }
}

const achievements = [
  { icon: Award,         value: '3',    label: 'Core programmes',     sub: 'Tuition, entrance exams, languages' },
  { icon: Star,          value: '1:1',  label: 'Doubt support',       sub: 'Subject-focused guidance' },
  { icon: GraduationCap, value: '15',   label: 'Maximum batch size', sub: 'Focused attention' },
  { icon: BookOpen,      value: '6–12', label: 'School class range', sub: 'Board-aligned learning' },
];

export default async function TeachersPage() {
  const dbTeachers = await getDBTeachers();
  const hasDBTeachers = dbTeachers.length > 0;

  return (
    <>
      <Navbar />
      <main>
        {/* Hero */}
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Faculty"}]}
          badge="Verified Faculty Profiles"
          icon="graduation-cap"
          title="Our faculty"
          text="Public profiles appear only when the academy has approved names, subject specialisations and verified qualifications."
          actions={[{"label":"Ask about teaching support","href":"/contact","accent":true},{"label":"Explore admissions","href":"/admissions"}]}
        />

        {/* Stats */}
        <section className="bg-white border-b border-gray-100 py-8">
          <div className="container-wide">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              {achievements.map((a, i) => (
                <div key={i} className="text-center">
                  <div className="w-10 h-10 rounded-xl bg-brand-100 flex items-center justify-center mx-auto mb-2">
                    <a.icon className="w-5 h-5 text-brand-600" />
                  </div>
                  <p className="text-2xl font-display font-black text-brand-600"><T>{a.value}</T></p>
                  <p className="font-semibold text-gray-900 text-sm"><T>{a.label}</T></p>
                  <p className="text-xs text-gray-500"><T>{a.sub}</T></p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Faculty grid */}
        <section className="section-padding bg-gray-50">
          <div className="container-wide">
            <h2 className="section-title text-center mb-3"><T>Meet Our Teachers</T></h2>
            <p className="text-gray-500 text-center mb-10">
              <T>Every teacher at Global Minds Academy is selected for subject expertise,
              teaching experience, and student results.</T>
            </p>

            {hasDBTeachers ? (
              <TeachersList />
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
                {staticFaculty.map((teacher) => (
                  <div key={teacher.id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden hover:shadow-md hover:border-brand-200 transition-all">
                    <div className={`${teacher.color} px-6 py-5 flex items-center gap-4`}>
                      <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center text-white font-display font-black text-xl">
                        <T>{teacher.initials}</T>
                      </div>
                      <div>
                        <h3 className="font-display font-bold text-white text-lg"><T>{teacher.name}</T></h3>
                        <p className="text-white/70 text-xs mt-0.5"><T>{teacher.qualification}</T></p>
                      </div>
                    </div>
                    <div className="p-5">
                      <div className="flex items-center gap-2 mb-3">
                        <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                        <span className="text-sm font-semibold text-gray-900"><T>{teacher.experience}</T></span>
                      </div>
                      <p className="text-sm text-gray-600 leading-relaxed mb-4"><T>{teacher.bio}</T></p>
                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {teacher.subjects.map((s) => (
                          <span key={s} className="bg-brand-50 text-brand-700 text-xs font-semibold px-2.5 py-1 rounded-full"><T>{s}</T></span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Join team CTA */}
        <section className="section-padding bg-brand-600">
          <div className="container-wide text-center">
            <h2 className="text-2xl font-display font-bold text-white mb-4"><T>Join Our Faculty</T></h2>
            <p className="text-white/80 mb-6 max-w-md mx-auto">
              <T>We are always looking for passionate teachers with proven results in JEE or NEET preparation.
              Competitive pay, flexible hours, online and offline options.</T>
            </p>
            <Link href="/contact" className="btn bg-white text-brand-700 hover:bg-gray-50 font-bold px-8 py-3 inline-flex items-center gap-2">
              <T>Apply to Teach</T>
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
