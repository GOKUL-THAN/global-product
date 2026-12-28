import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import LanguageHubClient from '@/components/languages/LanguageHubClient';
import { Globe } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import FaqSection from '@/components/layout/FaqSection';

export const metadata: Metadata = pageMetadata({
  title: 'Japanese, German & French Classes in Chennai',
  description: 'Japanese, German and French language classes in Perumbakkam, Chennai and live online, with JLPT, Goethe and DELF exam preparation.',
  path: '/languages',
});

export default function LanguagesPage() {
  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-slate-50">
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Languages"}]}
          badge="日本語 · Deutsch · Français"
          icon="globe"
          title="Language Learning Hub"
          text="Develop reading, writing, listening and speaking skills through structured Japanese, German and French learning. Academy coaching is distinct from official examination certification."
          actions={[{"label":"Explore Japanese","href":"/languages/japanese","accent":true},{"label":"Ask about classes","href":"/contact"}]}
        />

        <LanguageHubClient />
        <FaqSection
          title="Language Learning FAQs"
          items={[{"q":"Does the academy issue language certificates?","a":"No. The academy provides language coaching and preparation. Certificates for JLPT, Goethe, DELF or other official examinations are issued only by the relevant examination authority."},{"q":"Can beginners join?","a":"Beginner pathways are designed for learners starting from the script or pronunciation foundations. Confirm current class availability directly."},{"q":"Are online and offline classes available?","a":"The available format depends on the current programme and timetable. Ask the academy to confirm the current option."},{"q":"How should I choose between Japanese, German and French?","a":"Consider education or career goals, interest in the language, study time and future recognition requirements. An academic conversation can help compare pathways."}]}
        />
      </main>
      <Footer />
    </>
  );
}
