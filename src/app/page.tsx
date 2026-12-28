import { T } from '@/components/site/SiteText';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import PremiumHomePage from '@/components/home/PremiumHomePage';
import TestimonialsSection from '@/components/home/TestimonialsSection';
import ConnectSection from '@/components/home/ConnectSection';
import CTASection from '@/components/home/CTASection';
import prisma from '@/lib/db';
import { getContent } from '@/lib/content/server';
import { Megaphone } from 'lucide-react';

export const revalidate = 300;

export const metadata: Metadata = pageMetadata({
  title: 'Tuition Centre in Perumbakkam, Chennai — JEE, NEET, CBSE, IB | Global Minds Academy',
  description: 'Global Minds Academy, Perumbakkam, Chennai: CBSE, ICSE, TN Board, IB and IGCSE tuition for Classes 6–12, JEE and NEET coaching. Small batches. Free demo class.',
  path: '/',
});

export default async function HomePage() {
  let announcement: { title: string; body?: string; ctaHref?: string; ctaLabel?: string } | null = null;
  try {
    const cms = await prisma.cmsContent.findFirst({
      where: { sectionKey: 'HOME_ANNOUNCEMENT', status: 'PUBLISHED' },
      orderBy: { updatedAt: 'desc' },
    });
    if (cms) {
      const val = cms.content as { body?: string; ctaHref?: string; ctaLabel?: string };
      announcement = { title: cms.title, body: val?.body, ctaHref: val?.ctaHref, ctaLabel: val?.ctaLabel };
    }
  } catch { /* non-fatal */ }

  return (
    <>
      <Navbar />
      <main>
        {announcement && (
          <div className="bg-brand-700 text-white pt-20 pb-2.5 px-4 text-center text-xs sm:text-sm">
            <div className="container-wide flex flex-wrap items-center justify-center gap-2">
              <Megaphone className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="font-semibold"><T>{announcement.title}</T></span>
              {announcement.body && <span className="text-white/85"><T>{announcement.body}</T></span>}
              {announcement.ctaHref && (
                <Link href={announcement.ctaHref} className="underline font-bold text-amber-200 hover:text-white ml-1">
                  <T>{announcement.ctaLabel || 'Learn more'}</T> &rarr;
                </Link>
              )}
            </div>
          </div>
        )}
        <PremiumHomePage />
        <TestimonialsSection ratings={await getContent('home.ratings')} />
        <ConnectSection />
        <CTASection />
      </main>
      <Footer />
    </>
  );
}