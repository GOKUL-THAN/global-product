import { T } from '@/components/site/SiteText';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import PageHero from '@/components/layout/PageHero';

export const metadata: Metadata = pageMetadata({
  title: 'Terms of Service',
  description: 'Terms of service for the Global Minds Academy website and programmes.',
  path: '/terms',
});

export default function TermsPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1">
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Terms of Service"}]}
          badge="Legal"
          title="Terms of Service"
          text="Rules and conditions for using the Global Minds Academy website and learning platform."
        />
        <div className="container-wide max-w-3xl py-12 sm:py-16">
          <div className="card p-8 sm:p-10 border border-slate-200 shadow-sm">
            <p className="text-sm text-slate-500 mb-8"><T>Last updated: October 2026</T></p>

          <div className="prose prose-gray max-w-none space-y-6 text-sm leading-relaxed text-gray-600">
            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>1. Acceptance of Terms</T></h2>
              <p><T>By accessing or using Global Minds Academy, you agree to these Terms of Service. If you are a minor, your parent or guardian must agree on your behalf.</T></p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>2. Account Registration</T></h2>
              <p><T>You must provide accurate information during registration. You are responsible for maintaining the security of your account credentials. Do not share your login with others.</T></p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>3. Use of Platform</T></h2>
              <p><T>Our platform is for educational purposes. You may not use it for unlawful activities, attempt to gain unauthorised access, distribute copyrighted content, or misrepresent your identity.</T></p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>4. Content</T></h2>
              <p><T>Course content, study material, and questions are the intellectual property of Global Minds Academy or their respective creators. Unauthorised reproduction is prohibited.</T></p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>5. Payments and Refunds</T></h2>
              <p><T>Paid courses require payment before access. Refund policies are available on our Refund Policy page. Payment processing is handled by our verified payment provider.</T></p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>6. Disclaimer</T></h2>
              <p><T>We are not affiliated with any examination authority, government body, or educational institution. Exam dates, patterns, and eligibility information are provided for reference and must be verified from official sources. We do not guarantee admission, scores, or results.</T></p>
            </section>


          </div>
        </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
