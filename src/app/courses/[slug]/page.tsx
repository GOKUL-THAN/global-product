import { Metadata } from 'next';
import { T } from '@/components/site/SiteText';
import { SITE_URL } from '@/lib/seo';
import { notFound } from 'next/navigation';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import Link from 'next/link';
import { BookOpen, Clock, Users, ChevronRight, Lock, CheckCircle2 } from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';
import EnrolButton from '@/components/courses/EnrolButton';
import { getCurrentUser } from '@/lib/auth';
import { Prisma } from '@prisma/client';
import prisma from '@/lib/db';

export const dynamic = 'force-dynamic';

const courseDetailSelect = Prisma.validator<Prisma.CourseSelect>()({
  id: true,
  title: true,
  slug: true,
  description: true,
  shortDescription: true,
  level: true,
  language: true,
  thumbnailUrl: true,
  price: true,
  discountPrice: true,
  duration: true,
  prerequisites: true,
  eligibility: true,
  status: true,
  isFeatured: true,
  isFree: true,
  publishedAt: true,
  subjectId: true,
  subject: { select: { name: true, slug: true } },
  instructor: {
    select: {
      id: true,
      qualification: true,
      specializations: true,
      experience: true,
      user: { select: { firstName: true, lastName: true, avatarUrl: true, bio: true } },
    },
  },
  modules: {
    select: {
      id: true,
      title: true,
      number: true,
      lessons: {
        select: {
          id: true,
          title: true,
          number: true,
          duration: true,
          isFree: true,
          isPublished: true,
        },
        orderBy: { number: 'asc' },
      },
    },
    orderBy: { number: 'asc' },
  },
  _count: { select: { enrolments: true, reviews: true } },
});

interface PageProps {
  params: Promise<{ slug: string }>;
}

async function getCourse(slug: string) {
  try {
    const course = await prisma.course.findFirst({
      where: { slug, status: 'PUBLISHED' },
      select: courseDetailSelect,
    });
    return { course, unavailable: false };
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientInitializationError)) throw error;
    return { course: null, unavailable: true };
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await getCourse(slug);
  if (!result.course) {
    return { title: result.unavailable ? 'Course Temporarily Unavailable' : 'Course Not Found' };
  }
  const description = result.course.shortDescription || result.course.description.slice(0, 155);
  return {
    title: result.course.title,
    description,
    alternates: { canonical: `/courses/${result.course.slug}` },
    openGraph: { title: result.course.title, description, type: 'website' },
  };
}

const LEVEL_LABEL: Record<string, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
  ALL_LEVELS: 'All Levels',
};

export default async function CourseDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const [result, currentUser] = await Promise.all([getCourse(slug), getCurrentUser()]);

  if (!result.course) {
    if (!result.unavailable) {
      notFound();
    }
    return (
      <>
        <Navbar />
        <main className="pt-32 min-h-screen">
          <div className="container-wide">
            <EmptyState
              icon={BookOpen}
              title="Course Temporarily Unavailable"
              description="Course details are temporarily unavailable. Please try again later."
              actionLabel="Explore Admissions"
              actionHref="/admissions"
            />
          </div>
        </main>
        <Footer />
      </>
    );
  }

  const course = result.course;
  const alreadyEnrolled = currentUser
    ? Boolean(
        await prisma.enrolment.findUnique({
          where: { userId_courseId: { userId: currentUser.id, courseId: course.id } },
          select: { id: true },
        })
      )
    : false;

  const relatedCourses = await prisma.course.findMany({
    where: {
      status: 'PUBLISHED',
      id: { not: course.id },
      ...(course.subjectId ? { subjectId: course.subjectId } : {}),
    },
    select: { title: true, slug: true, shortDescription: true, price: true, isFree: true },
    take: 3,
  });

  const totalLessons = course.modules.reduce((sum, m) => sum + m.lessons.length, 0);
  const instructorName = course.instructor
    ? `${course.instructor.user.firstName} ${course.instructor.user.lastName}`
    : null;

  const isFree = course.isFree || course.price === 0;
  const priceDisplay = isFree ? 'Free' : `₹${(course.price / 100).toLocaleString('en-IN')}`;
  const courseJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.title,
    description: course.shortDescription || course.description.slice(0, 240),
    provider: {
      '@type': 'EducationalOrganization',
      name: 'Global Minds Academy',
      sameAs: SITE_URL,
    },
  };
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Admissions', item: `${SITE_URL}/admissions` },
      { '@type': 'ListItem', position: 3, name: course.title, item: `${SITE_URL}/courses/${course.slug}` },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify([courseJsonLd, breadcrumbJsonLd]) }}
      />
      <Navbar />
      <main>
        <section className="bg-gradient-to-b from-slate-50 via-blue-50/25 to-white pt-32 pb-20 relative overflow-hidden border-b border-slate-200/80">
          <div className="container-wide relative z-10">
            <div className="max-w-3xl">
              <Link href="/admissions" className="inline-flex items-center gap-1 text-slate-500 text-sm mb-6 hover:text-slate-900 font-medium transition-colors">
                <T>← Admissions</T>
              </Link>
              <div className="flex flex-wrap gap-2 mb-4">
                {course.subject && (
                  <span className="badge bg-white text-slate-700 border border-slate-200 text-xs px-3 py-1 rounded-full font-semibold shadow-xs">
                    <T>{course.subject.name}</T>
                  </span>
                )}
                <span className="badge bg-blue-50 text-blue-900 border border-blue-200/80 text-xs px-3 py-1 rounded-full font-semibold shadow-xs">
                  <T>{LEVEL_LABEL[course.level] ?? course.level}</T>
                </span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-display font-black text-slate-900 mb-4 tracking-tight">
                <T>{course.title}</T>
              </h1>
              <p className="text-slate-600 text-base mb-6 max-w-2xl leading-relaxed">
                <T>{course.shortDescription || course.description.slice(0, 200)}</T>
              </p>
              <div className="flex flex-wrap gap-4 text-sm text-slate-600 font-medium mb-8">
                <span className="flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-blue-600" />
                  <T>{totalLessons > 0 ? `${totalLessons} lessons` : 'Curriculum lessons upcoming'}</T>
                </span>
                {course.duration && (
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-blue-600" /> <T>{course.duration}</T>
                  </span>
                )}
                {course._count.enrolments > 0 && (
                  <span className="flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-blue-600" /> <T>{course._count.enrolments.toLocaleString()}</T>{' '}<T>enrolled</T>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-start gap-4">
                <EnrolButton
                  courseId={course.id}
                  courseSlug={course.slug}
                  priceDisplay={priceDisplay}
                  isFree={isFree}
                  alreadyEnrolled={alreadyEnrolled}
                  isLoggedIn={Boolean(currentUser)}
                />
                {!currentUser && (
                  <Link href="/login" className="inline-flex items-center gap-2 border border-slate-300 bg-white text-slate-700 px-7 py-3.5 rounded-xl font-semibold text-sm hover:bg-slate-50 shadow-xs transition-colors">
                    <T>Already enrolled? Login</T>
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="section-padding">
          <div className="container-wide">
            <div className="grid lg:grid-cols-3 gap-12">
              <div className="lg:col-span-2 space-y-10">
                <div>
                  <h2 className="text-xl font-display font-bold text-gray-900 mb-4"><T>About This Course</T></h2>
                  <p className="text-gray-600 leading-relaxed whitespace-pre-line"><T>{course.description}</T></p>
                </div>

                {(course.eligibility || course.prerequisites) && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {course.eligibility && (
                      <div className="card p-5">
                        <h3 className="font-semibold text-gray-900 text-sm mb-2"><T>Eligibility</T></h3>
                        <p className="text-sm text-gray-600"><T>{course.eligibility}</T></p>
                      </div>
                    )}
                    {course.prerequisites && (
                      <div className="card p-5">
                        <h3 className="font-semibold text-gray-900 text-sm mb-2"><T>Prerequisites</T></h3>
                        <p className="text-sm text-gray-600"><T>{course.prerequisites}</T></p>
                      </div>
                    )}
                  </div>
                )}

                {course.instructor && (
                  <div>
                    <h2 className="text-xl font-display font-bold text-gray-900 mb-4"><T>Instructor</T></h2>
                    <div className="card p-5 flex items-start gap-4">
                      <div className="w-14 h-14 rounded-2xl bg-brand-100 flex items-center justify-center shrink-0 font-bold text-brand-600 text-lg">
                        <T>{course.instructor.user.firstName[0]}</T>
                        <T>{course.instructor.user.lastName[0]}</T>
                      </div>
                      <div>
                        <div className="font-semibold text-gray-900"><T>{instructorName}</T></div>
                        {course.instructor.qualification && (
                          <div className="text-sm text-gray-500 mb-2"><T>{course.instructor.qualification}</T></div>
                        )}
                        {course.instructor.user.bio && (
                          <p className="text-sm text-gray-600"><T>{course.instructor.user.bio}</T></p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <h2 className="text-xl font-display font-bold text-gray-900 mb-4"><T>Course Content</T></h2>
                  {course.modules.length === 0 ? (
                    <div className="card p-6 text-sm text-gray-600">
                      <T>Modules for this batch are currently being finalised by faculty. Enquire with admissions for the weekly timetable.</T>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {course.modules.map((mod) => (
                        <div key={mod.id} className="card overflow-hidden">
                          <div className="px-5 py-4 bg-gray-50 border-b border-gray-100">
                            <h3 className="font-semibold text-gray-900 text-sm">
                              <T>Module</T>{' '}{mod.number}: <T>{mod.title}</T>
                            </h3>
                            <p className="text-xs text-gray-500 mt-0.5">{mod.lessons.length}{' '}<T>lessons</T></p>
                          </div>
                          <div className="divide-y divide-gray-50">
                            {mod.lessons.map((lesson) => (
                              <div key={lesson.id} className="px-5 py-3 flex items-center gap-3 text-sm">
                                {lesson.isFree || alreadyEnrolled ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                ) : (
                                  <Lock className="w-4 h-4 text-gray-300 shrink-0" />
                                )}
                                <span className="flex-1 text-gray-700"><T>{lesson.title}</T></span>
                                {lesson.duration && (
                                  <span className="text-gray-600 text-xs">{lesson.duration}{' '}<T>min</T></span>
                                )}
                                {lesson.isFree && (
                                  <span className="text-xs text-emerald-600 font-medium"><T>Preview</T></span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {relatedCourses.length > 0 && (
                  <div>
                    <h2 className="text-xl font-display font-bold text-gray-900 mb-4"><T>Related Courses</T></h2>
                    <div className="grid sm:grid-cols-3 gap-4">
                      {relatedCourses.map((rc) => (
                        <Link key={rc.slug} href={`/courses/${rc.slug}`} className="card-hover p-4 block">
                          <p className="font-semibold text-gray-900 text-sm mb-1"><T>{rc.title}</T></p>
                          <p className="text-xs text-gray-500 line-clamp-2 mb-2"><T>{rc.shortDescription}</T></p>
                          <p className="text-xs font-bold text-brand-700">
                            <T>{rc.isFree || rc.price === 0 ? 'Free' : `₹${(rc.price / 100).toLocaleString('en-IN')}`}</T>
                          </p>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="lg:col-span-1">
                <div className="card p-6 sticky top-24">
                  <div className="text-3xl font-display font-bold text-gray-900 mb-1"><T>{priceDisplay}</T></div>
                  {course.discountPrice && course.discountPrice < course.price && (
                    <div className="text-sm text-gray-600 line-through mb-4">
                      ₹<T>{(course.price / 100).toLocaleString('en-IN')}</T>
                    </div>
                  )}
                  <div className="mb-4">
                    <EnrolButton
                      courseId={course.id}
                      courseSlug={course.slug}
                      priceDisplay={priceDisplay}
                      isFree={isFree}
                      alreadyEnrolled={alreadyEnrolled}
                      isLoggedIn={Boolean(currentUser)}
                    />
                  </div>
                  <Link href="/contact" className="btn-secondary w-full text-center mb-6">
                    <T>Request Demo / Counselling</T>
                  </Link>

                  <ul className="space-y-2 text-sm text-gray-600">
                    {course.subject && (
                      <li className="flex items-center gap-2">
                        <ChevronRight className="w-4 h-4 text-brand-400 shrink-0" />
                        <span><T>{course.subject.name}</T></span>
                      </li>
                    )}
                    <li className="flex items-center gap-2">
                      <ChevronRight className="w-4 h-4 text-brand-400 shrink-0" />
                      <span><T>{LEVEL_LABEL[course.level] ?? course.level}</T></span>
                    </li>
                    <li className="flex items-center gap-2">
                      <ChevronRight className="w-4 h-4 text-brand-400 shrink-0" />
                      <span><T>{course.language}</T></span>
                    </li>
                    <li className="flex items-center gap-2">
                      <ChevronRight className="w-4 h-4 text-brand-400 shrink-0" />
                      <span>{totalLessons}{' '}<T>lessons ·</T>{' '}{course.modules.length}{' '}<T>modules</T></span>
                    </li>
                    <li className="flex items-center gap-2">
                      <ChevronRight className="w-4 h-4 text-brand-400 shrink-0" />
                      <span><T>Certificate upon completion</T></span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
