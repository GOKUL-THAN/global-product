import { T } from '@/components/site/SiteText';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import GlobalSearchClient from '@/components/search/GlobalSearchClient';
import { Search } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

export const metadata: Metadata = pageMetadata({
  title: 'Search Courses, Boards, Languages & Exams',
  description: 'Search Global Minds Academy boards, classes, languages, entrance exams and colleges.',
  path: '/search',
  noindex: true,
});

export default function SearchPage() {
  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-slate-50">
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Search"}]}
          badge="Website-Wide Discovery"
          icon="search"
          title="Search Global Minds Academy"
          text="Find school boards, classes, subjects, languages, entrance exams, college guides and academic resources."
          actions={[{"label":"Explore school tuition","href":"/school-tuition","accent":true},{"label":"Explore entrance exams","href":"/entrance-exams"}]}
        />

        <Suspense fallback={<div className="container-wide py-12 text-sm text-slate-500"><T>Loading search...</T></div>}>
          <GlobalSearchClient />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
