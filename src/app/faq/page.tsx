import type { Metadata } from 'next';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import PageHero from '@/components/layout/PageHero';
import EnquiryCta from '@/components/seo/EnquiryCta';
import RelatedLinks from '@/components/seo/RelatedLinks';
import JsonLdScript from '@/components/seo/JsonLd';
import { faqJsonLd, pageMetadata } from '@/lib/seo';
import { FAQ_GROUPS } from '@/data/seo/faqs';

export const metadata: Metadata = pageMetadata({
  title: 'FAQ — Tuition, JEE, NEET & Language Classes in Perumbakkam',
  description: 'Answers for parents and students: CBSE, IB and IGCSE tuition, JEE and NEET coaching, language and online classes, timings, demo class and admission.',
  path: '/faq',
});

export default function FaqPage() {
  return (
    <>
      <JsonLdScript data={faqJsonLd(FAQ_GROUPS.flatMap((g) => g.faqs))} />
      <Navbar />
      <main>
        <PageHero crumbs={[{ label: 'Home', href: '/' }, { label: 'FAQ' }]} badge="Parents and students" title="Frequently asked questions" text="Straight answers about courses, classes and admission at Global Minds Academy, Perumbakkam, Chennai." />
        <section className="section-padding">
          <div className="container-wide max-w-3xl space-y-10">
            {FAQ_GROUPS.map((g) => (
              <div key={g.title}>
                <h2 className="section-title mb-4">{g.title}</h2>
                <div className="space-y-4">
                  {g.faqs.map((f) => (
                    <div key={f.q} className="rounded-2xl border border-slate-200 bg-white p-5">
                      <h3 className="font-semibold text-slate-900">{f.q}</h3>
                      <p className="mt-2 leading-relaxed text-slate-600">{f.a}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
        <RelatedLinks links={[{ label: 'School tuition', href: '/school-tuition' }, { label: 'JEE coaching', href: '/jee' }, { label: 'NEET coaching', href: '/neet' }, { label: 'Language classes', href: '/languages' }, { label: 'Admissions', href: '/admissions' }, { label: 'தமிழில் தகவல்', href: '/ta' }]} />
        <EnquiryCta />
      </main>
      <Footer />
    </>
  );
}
