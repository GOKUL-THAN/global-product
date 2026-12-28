import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import DetailHero from '@/components/layout/DetailHero';
import LanguageDetailClient from '@/components/languages/LanguageDetailClient';
import { LANGUAGE_PROFILES, getLanguageProfile } from '@/data/languages';
import { getLanguageRegion } from '@/data/language-regions';
import { Globe } from 'lucide-react';
import { courseJsonLd, pageMetadata } from '@/lib/seo';
import JsonLdScript from '@/components/seo/JsonLd';
import FaqBlock from '@/components/seo/FaqBlock';
import EnquiryCta from '@/components/seo/EnquiryCta';

interface PageProps {
  params: Promise<{ langSlug: string }>;
}

export function generateStaticParams() {
  return LANGUAGE_PROFILES.map((l) => ({ langSlug: l.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { langSlug } = await params;
  const profile = getLanguageProfile(langSlug);
  if (!profile) return { title: 'Language Not Found' };
  const exam = EXAMS[profile.slug];
  return pageMetadata({
    title: `${profile.name} Classes in Chennai${exam ? ` — ${exam} Preparation` : ''}`,
    description: `${profile.name} classes in Perumbakkam, Chennai and live online: ${profile.tagline}`.slice(0, 158),
    path: `/languages/${profile.slug}`,
  });
}

const EXAMS: Record<string, string> = { japanese: 'JLPT', german: 'Goethe', french: 'DELF' };

const LANG_GRADIENTS: Record<string, string> = {
  japanese: 'from-midnight-950 via-violet-800 to-purple-500',
  german: 'from-midnight-950 via-cyan-800 to-electric-500',
  french: 'from-midnight-950 via-amber-700 to-amber-500',
};

export default async function LanguageDetailPage({ params }: PageProps) {
  const { langSlug } = await params;
  const profile = getLanguageProfile(langSlug);
  if (!profile) notFound();
  const spokenIn = getLanguageRegion(profile.slug);
  const faqs = [
    { q: `Who can join the ${profile.name} classes?`, a: profile.eligibility },
    { q: `Are the ${profile.name} classes online or offline?`, a: profile.formats },
    { q: `When are ${profile.name} classes held?`, a: `${profile.scheduleSummary}. Confirm the current timetable with the academy.` },
    { q: `What is the fee for ${profile.name} classes?`, a: profile.feeNote },
  ];

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-slate-50">
        <DetailHero
          gradient={LANG_GRADIENTS[profile.slug] ?? 'from-midnight-950 via-violet-800 to-purple-500'}
          crumbs={[{ label: 'Home', href: '/' }, { label: 'Languages', href: '/languages' }, { label: profile.name }]}
          badge={profile.nativeLabel}
          icon="globe"
          title={`${profile.name} language programme`}
          text={profile.intro}
          chips={[...(spokenIn ? [`Spoken in: ${spokenIn}`] : []), 'Reading', 'Writing', 'Listening', 'Speaking']}
          actions={[
            { label: 'Ask about classes', href: '/contact', accent: true, arrow: true },
            { label: 'View all languages', href: '/languages' },
          ]}
        />

        <LanguageDetailClient profile={profile} />
        <JsonLdScript data={courseJsonLd({ name: `${profile.name} language classes`, description: profile.intro, path: `/languages/${profile.slug}` })} />
        <FaqBlock faqs={faqs} title={`${profile.name} classes — questions answered`} />
        <EnquiryCta topic={`${profile.name} classes`} />
      </main>
      <Footer />
    </>
  );
}
