import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import ClassesExplorerClient from '@/components/boards/ClassesExplorerClient';
import { getClassInfo } from '@/data/education';

export const metadata: Metadata = pageMetadata({
  title: 'Class 6 to 12 Tuition in Perumbakkam, Chennai',
  description: 'Tuition for Classes 6 to 12 across CBSE, ICSE, Tamil Nadu Board, IB and IGCSE at Global Minds Academy, Perumbakkam, Chennai.',
  path: '/classes',
});

interface ClassesPageProps {
  searchParams?: Promise<{ class?: string | string[] }>;
}

export default async function ClassesPage({ searchParams }: ClassesPageProps) {
  const query = await searchParams;
  const classQuery = Array.isArray(query?.class) ? query.class[0] : query?.class;
  const requestedClass =
    classQuery && /^\d+$/.test(classQuery) ? Number(classQuery) : undefined;
  const initialSelectedClass =
    requestedClass && getClassInfo(requestedClass) ? requestedClass : undefined;

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-white pt-32">
        <section className="container-wide pb-12">
          <p className="mb-3 text-sm font-semibold text-brand-700"><T>School tuition · CBSE, IB, IGCSE</T></p>
          <h1 className="mb-4 text-4xl font-black text-slate-900 sm:text-5xl"><T>Classes 6-12</T></h1>
          <p className="max-w-3xl text-lg leading-relaxed text-slate-600">
            <T>Choose a class to see its learning stage, common subject areas, and the boards with
            class-level information available.</T>
          </p>
        </section>
        <ClassesExplorerClient initialSelectedClass={initialSelectedClass} />
      </main>
      <Footer />
    </>
  );
}
