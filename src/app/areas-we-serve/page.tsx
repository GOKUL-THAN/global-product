import type { Metadata } from 'next';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import PageHero from '@/components/layout/PageHero';
import FaqBlock from '@/components/seo/FaqBlock';
import EnquiryCta from '@/components/seo/EnquiryCta';
import { pageMetadata } from '@/lib/seo';
import { AREA_PAGES, OTHER_AREAS } from '@/data/seo/areas';
import { getContact } from '@/lib/content/server';

export const metadata: Metadata = pageMetadata({
  title: 'Tuition Near Perumbakkam, Sholinganallur, Medavakkam & OMR — Areas We Serve',
  description: 'Global Minds Academy in Perumbakkam, Chennai serves students from Sholinganallur, Medavakkam, Semmenchery, Navalur, OMR, Thoraipakkam, Pallikaranai, Sithalapakkam and Karapakkam, offline and online.',
  path: '/areas-we-serve',
});

const FAQS = [
  { q: 'Which areas do students come from?', a: 'Our centre is in Perumbakkam. Students join from nearby localities including Sholinganallur, Medavakkam, Semmenchery, Navalur, Thoraipakkam, Pallikaranai, Sithalapakkam and Karapakkam along the OMR corridor, and many choose live online classes.' },
  { q: 'I live far from Perumbakkam. Can my child still join?', a: 'Yes. Live online classes run alongside the offline batches, so students can attend from home and visit the centre when convenient.' },
  { q: 'How do I get directions?', a: 'Use the map link on the contact page or call the centre. Traffic varies by time of day, so ask for the best route for your batch time.' },
];

export default async function AreasPage() {
  const contact = await getContact();
  return (
    <>
      <Navbar />
      <main>
        <PageHero
          crumbs={[{ label: 'Home', href: '/' }, { label: 'Areas we serve' }]}
          badge="Perumbakkam, Chennai"
          title="Tuition and coaching near Perumbakkam, Sholinganallur and Medavakkam"
          text="One centre on Perumbakkam Main Road, and live online classes for students across the OMR corridor."
          actions={[{ label: 'Get directions', href: contact.mapUrl, accent: true, external: true }, { label: 'Book a demo class', href: '/contact' }]}
        />
        <section className="section-padding">
          <div className="container-wide max-w-5xl space-y-10">
            <p className="text-lg text-slate-700">Our address is <strong>{contact.address}</strong>. We are open {contact.hours}. Students from the neighbourhoods below attend in person or online.</p>
            <div className="grid gap-5 md:grid-cols-3">
              {AREA_PAGES.map((a) => (
                <Link key={a.slug} href={`/tuition-centre/${a.slug}`} className="rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-brand-400 hover:shadow-sm">
                  <h2 className="font-display text-xl font-bold text-slate-900">{a.name}</h2>
                  <p className="mt-2 text-sm text-slate-600">{a.lead}</p>
                  <span className="mt-3 inline-block text-sm font-semibold text-brand-700">Read more</span>
                </Link>
              ))}
            </div>
            <div>
              <h2 className="section-title mb-4">Other neighbourhoods we serve</h2>
              <dl className="grid gap-4 sm:grid-cols-2">
                {OTHER_AREAS.map((a) => (
                  <div key={a.name} className="rounded-xl border border-slate-200 bg-white p-4">
                    <dt className="font-semibold text-slate-900">{a.name}</dt>
                    <dd className="mt-1 text-sm text-slate-600">{a.note}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div>
              <h2 className="section-title mb-3">Online tuition across Tamil Nadu</h2>
              <p className="text-slate-700">Students in Coimbatore, Madurai, Tiruchirappalli, Salem, Vellore, Kanchipuram and elsewhere in Tamil Nadu can join our live online classes for school subjects, JEE and NEET. These are online classes: our only classroom centre is in Perumbakkam, Chennai.</p>
            </div>
            <p className="text-slate-600">We list only areas we genuinely serve. Please call the centre to confirm the best route and batch timings for your address.</p>
          </div>
        </section>
        <FaqBlock faqs={FAQS} />
        <EnquiryCta topic="tuition near my area" />
      </main>
      <Footer />
    </>
  );
}
