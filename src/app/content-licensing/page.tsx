import { T } from '@/components/site/SiteText';
import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import PageHero from '@/components/layout/PageHero';

export const metadata: Metadata = pageMetadata({
  title: 'Content Licensing',
  description: 'How content on the Global Minds Academy website is licensed.',
  path: '/content-licensing',
});

export default function ContentLicensingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1">
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Content Licensing"}]}
          badge="Legal"
          title="Content Licensing"
          text="How original, official and third-party educational content is used and attributed."
        />
        <div className="container-wide max-w-3xl py-12 sm:py-16">

          <div className="card p-8 sm:p-10 border border-slate-200 shadow-sm">
            <p className="text-sm text-slate-500 mb-8"><T>Last updated: October 2026</T></p>

          <div className="space-y-8 text-sm text-gray-600 leading-relaxed">

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mb-3"><T>1. Original Content</T></h2>
              <p><T>Course notes, practice questions, worksheets, formula sheets, explanation texts, and other content created directly by Global Minds Academy and its authorised team are the intellectual property of Global Minds Academy. All rights reserved. This content may not be reproduced, redistributed, or used outside the platform without written permission.</T></p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mb-3"><T>2. Official Government and Educational Resources</T></h2>
              <p className="mb-3"><T>Examination information is checked against the relevant authority. We do not redistribute protected content without permission and follow the applicable terms when referring to external sources:</T></p>
              <ul className="space-y-2 ml-4">
                {[
                  { name: 'NTA Official Notifications', url: 'https://www.nta.ac.in/', note: 'Exam information is sourced from official NTA notifications and linked to official sources.' },
                ].map((r) => (
                  <li key={r.name} className="border-l-2 border-gray-200 pl-4">
                    <p className="font-medium text-gray-900"><T>{r.name}</T></p>
                    <p className="text-gray-500"><T>{r.note}</T></p>
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline text-xs"><T>{r.url}</T></a>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mb-3"><T>3. Third-Party Content</T></h2>
              <p className="mb-3"><T>Where third-party content is used, we ensure:</T></p>
              <ul className="list-disc ml-5 space-y-1">
                <li><T>Content is used only within the terms of its licence</T></li>
                <li><T>Attribution is provided as required by the licence</T></li>
                <li><T>The source URL, licence type, and access date are recorded in our content database</T></li>
                <li><T>We do not use paid or restricted content without appropriate authorisation</T></li>
                <li><T>We do not download and re-host copyrighted textbooks or commercial question banks</T></li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mb-3"><T>4. Examination Questions</T></h2>
              <p><T>Previous-year examination questions may be subject to copyright held by the conducting authorities. We include such questions only where reproduction is permitted under applicable law or with appropriate authorisation. Questions in our question bank are clearly marked with their source, licence, and review status.</T></p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mb-3"><T>5. User-Generated Content</T></h2>
              <p><T>Teachers and content editors who create content on the platform represent that they have the right to create and share that content and that it does not infringe third-party rights. Academy administrators are responsible for reviewing and approving content before publication.</T></p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mb-3"><T>6. Takedown Requests</T></h2>
              <p className="mb-3"><T>If you believe content on Global Minds Academy infringes your copyright or other intellectual property rights, please contact us with:</T></p>
              <ul className="list-disc ml-5 space-y-1">
                <li><T>A description of the copyrighted work you claim has been infringed</T></li>
                <li><T>The URL or location of the allegedly infringing content on our platform</T></li>
                <li><T>Your contact information</T></li>
                <li><T>A statement that you have a good-faith belief that the use is not authorised</T></li>
              </ul>
              <p className="mt-3"><T>We will respond promptly and remove content that is found to infringe rights.</T></p>
              <Link href="/contact" className="text-brand-600 hover:underline mt-2 inline-block"><T>Submit a content concern</T></Link>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mb-3"><T>7. Attribution</T></h2>
              <p><T>Where content licences require attribution, we display attribution alongside the content. Attribution typically includes the author name, source title, source URL, and licence name.</T></p>
            </section>

          </div>
        </div>
      </div>
      </main>
      <Footer />
    </div>
  );
}
