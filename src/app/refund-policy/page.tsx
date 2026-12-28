import { T } from '@/components/site/SiteText';
import { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import { EmailText } from '@/components/site/SiteContact';
import PageHero from '@/components/layout/PageHero';

export const metadata: Metadata = pageMetadata({
  title: 'Cancellation & Refund Policy',
  description: 'Cancellation and refund terms for Global Minds Academy programmes.',
  path: '/refund-policy',
});

export default function RefundPolicyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1">
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Refund Policy"}]}
          badge="Legal"
          title="Cancellation & Refund Policy"
          text="Information about course, batch and payment cancellation terms."
        />

        <section className="bg-[#f3f4f6] px-4 py-14 sm:py-20">
          <article className="container-wide relative max-w-4xl rounded border border-slate-200 bg-white px-6 pb-8 pt-10 shadow-sm sm:px-10 sm:pb-10">
            <div className="absolute -top-5 left-5 inline-flex items-center gap-2 border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-orange-600 sm:left-8">
              <span aria-hidden="true" className="text-lg leading-none">−</span>
              <T>Cancellation / Refund Policy</T>
            </div>
            <p className="mb-8 text-sm text-slate-500"><T>Last updated: October 2026</T></p>

            <div className="prose prose-gray max-w-none space-y-6 text-sm leading-relaxed text-gray-600">
            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>1. Overview</T></h2>
              <p>
                <T>At Global Minds Academy, we want every student to have a positive learning experience. This Refund
                Policy describes the conditions under which refunds may be requested and processed for course
                enrolments and fee payments made on our platform.</T>
              </p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>2. Free Courses</T></h2>
              <p>
                <T>No payment is required for free courses. No refund is applicable.</T>
              </p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>3. Paid Course Enrolments</T></h2>
              <p>
                <T>Refund eligibility for paid course enrolments is as follows:</T>
              </p>
              <ul className="list-disc ml-5 mt-3 space-y-2">
                <li>
                  <strong><T>Within 7 days of enrolment, with no more than 2 lessons accessed:</T></strong>{' '}<T>Full refund,
                  less any payment gateway charges.</T>
                </li>
                <li>
                  <strong><T>Within 14 days of enrolment:</T></strong>{' '}<T>50% refund, provided the student has accessed fewer
                  than 25% of the course content.</T>
                </li>
                <li>
                  <strong><T>After 14 days or more than 25% content accessed:</T></strong>{' '}<T>No refund is provided.</T>
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>4. Offline Classes and Batches</T></h2>
              <p>
                <T>For offline batch programmes, the following applies:</T>
              </p>
              <ul className="list-disc ml-5 mt-3 space-y-2">
                <li><T>Cancellation before the batch start date: Full refund of fees paid, less a ₹500 administrative charge.</T></li>
                <li><T>Cancellation within the first week of the batch: 75% refund.</T></li>
                <li><T>Cancellation after the first week: No refund. The student may request a transfer to a future batch,
                  subject to availability.</T></li>
              </ul>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>5. How to Request a Refund</T></h2>
              <p>
                <T>To request a refund, contact us via the enquiry form on our Contact page or email us at</T>
                <EmailText />{' '}<T>with the following information:</T>
              </p>
              <ul className="list-disc ml-5 mt-3 space-y-1">
                <li><T>Your registered email address</T></li>
                <li><T>Order or enrolment reference number</T></li>
                <li><T>Reason for refund</T></li>
              </ul>
              <p className="mt-3">
                <T>We aim to process valid refund requests within 7–10 business days. Approved refunds will be
                credited to the original payment method.</T>
              </p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>6. Discounts</T></h2>
              <p>
                <T>Refunds for discounted enrolments are calculated on the actual amount paid, not the original
                course price.</T>
              </p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>7. Technical Issues</T></h2>
              <p>
                <T>If you experience a technical issue that prevents you from accessing paid content, contact our
                support team immediately. We will investigate and, if the issue is on our end, either resolve it or
                process a full refund.</T>
              </p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>8. Changes to This Policy</T></h2>
              <p>
                <T>Global Minds Academy reserves the right to modify this Refund Policy at any time. Changes will be
                communicated via the platform and take effect from the date of publication.</T>
              </p>
            </section>

            <section>
              <h2 className="text-lg font-display font-bold text-gray-900 mt-8 mb-3"><T>9. Contact</T></h2>
              <p>
                <T>For refund-related questions, contact us at</T>{' '}<EmailText />{' '}<T>or through the Contact
                page on our website.</T>
              </p>
            </section>


          </div>
        </article>
        </section>
      </main>
      <Footer />
    </div>
  );
}
