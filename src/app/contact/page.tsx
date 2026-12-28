'use client';

import { T } from '@/components/site/SiteText';
import { useState } from 'react';
import { enquirySource } from '@/lib/attribution';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import {
  Mail, Phone, MapPin, Send, Loader2, CheckCircle2,
  Clock, MessageCircle,
} from 'lucide-react';
import { PhoneLink, EmailLink, WhatsAppLink, PhoneText, EmailText, HoursText, AddressText, CityText, MapLink, useInterests } from '@/components/site/SiteContact';
import PageHero from '@/components/layout/PageHero';


export default function ContactPage() {
  const interests = useInterests();
  const [form, setForm] = useState({
    name: '', email: '', phone: '',
    interest: '', message: '', consentGiven: false,
  });
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError]     = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, source: enquirySource() }),
      });
      const data = await res.json() as { error?: string; referenceNo?: string };
      if (!res.ok) { setError(data.error ?? 'Failed to submit. Please try again.'); return; }
      setSuccess(`Thank you! Your enquiry has been submitted. Reference: ${data.referenceNo ?? ''}`);
      setForm({ name: '', email: '', phone: '', interest: '', message: '', consentGiven: false });
    } catch {
      setError('Network error. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Navbar />
      <main>
        {/* Hero */}
        <PageHero
          crumbs={[{"label":"Home","href":"/"},{"label":"Contact"}]}
          badge="Admissions & Enquiries"
          icon="message-circle"
          title="Contact Global Minds Academy"
          text="Located in Perumbakkam, Chennai. Call, WhatsApp or use the enquiry form to ask about programmes and admissions."
          actions={[{"label":"Send an enquiry","href":"#enquiry-form","accent":true},{"label":"+91 95974 37333","href":"tel:+919597437333"}]}
        />

        {/* Quick contact bar */}
        <section className="bg-brand-600 py-4">
          <div className="container-wide flex flex-wrap items-center justify-center gap-6 text-white text-sm font-medium">
            <PhoneLink className="flex items-center gap-2 hover:text-amber-300 transition-colors">
              <Phone className="w-4 h-4" />
              <PhoneText />
            </PhoneLink>
            <WhatsAppLink target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 hover:text-amber-300 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <T>WhatsApp Us</T>
            </WhatsAppLink>
            <EmailLink className="flex items-center gap-2 hover:text-amber-300 transition-colors">
              <Mail className="w-4 h-4" />
              <EmailText />
            </EmailLink>
            <span className="flex items-center gap-2 text-white/80">
              <Clock className="w-4 h-4" />
              <HoursText />
            </span>
          </div>
        </section>

        <section className="section-padding">
          <div className="container-wide max-w-5xl">
            <div className="grid lg:grid-cols-5 gap-12">

              {/* Contact Info */}
              <div className="lg:col-span-2 space-y-8">
                <div>
                  <h2 className="text-xl font-display font-bold text-gray-900 mb-5"><T>Our Details</T></h2>
                  <div className="space-y-5">

                    <div className="flex items-start gap-4">
                      <div className="w-11 h-11 rounded-xl bg-brand-100 flex items-center justify-center shrink-0">
                        <MapPin className="w-5 h-5 text-brand-600" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-gray-900 mb-1"><T>Centre Address</T></h3>
                        <p className="text-sm text-gray-600 leading-relaxed">
                          <T>Global Minds Academy</T><br />
                          <AddressText />
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <div className="w-11 h-11 rounded-xl bg-brand-100 flex items-center justify-center shrink-0">
                        <Phone className="w-5 h-5 text-brand-600" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-gray-900 mb-1"><T>Phone / WhatsApp</T></h3>
                        <PhoneLink className="text-sm text-brand-600 font-semibold hover:underline block">
                          <PhoneText />
                        </PhoneLink>
                        <WhatsAppLink target="_blank" rel="noopener noreferrer"
                          className="text-xs text-emerald-600 font-medium hover:underline mt-0.5 block"
                        >
                          <T>Click to WhatsApp →</T>
                        </WhatsAppLink>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <div className="w-11 h-11 rounded-xl bg-brand-100 flex items-center justify-center shrink-0">
                        <Mail className="w-5 h-5 text-brand-600" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-gray-900 mb-1"><T>Email</T></h3>
                        <EmailLink className="text-sm text-brand-600 hover:underline">
                          <EmailText />
                        </EmailLink>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <div className="w-11 h-11 rounded-xl bg-brand-100 flex items-center justify-center shrink-0">
                        <Clock className="w-5 h-5 text-brand-600" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-gray-900 mb-1"><T>Working Hours</T></h3>
                        <p className="text-sm text-gray-600"><HoursText /></p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Location card */}
                <div className="rounded-2xl overflow-hidden border border-gray-200 aspect-video bg-gray-100 flex items-center justify-center">
                  <div className="text-center text-gray-600 p-4">
                    <MapPin className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="text-xs font-medium text-gray-600"><CityText /></p>
                    <MapLink
                      aria-label="Open Global Minds Academy location in Google Maps"
                      className="text-xs text-brand-600 hover:underline mt-2 inline-block font-medium"
                    >
                      <T>Open in Google Maps →</T>
                    </MapLink>
                  </div>
                </div>
              </div>

              {/* Enquiry Form */}
              <div className="lg:col-span-3">
                <div className="card p-6 sm:p-8">
                  <h2 className="text-xl font-display font-bold text-gray-900 mb-2"><T>Send an Enquiry</T></h2>
                  <p className="text-sm text-gray-500 mb-6"><T>We reply within 2 hours on working days (</T><HoursText />).</p>

                  {success && (
                    <div className="bg-success-50 text-success-600 px-4 py-3 rounded-xl text-sm mb-6 flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <T>{success}</T>
                    </div>
                  )}
                  {error && (
                    <div className="bg-danger-50 text-danger-600 px-4 py-3 rounded-xl text-sm mb-6"><T>{error}</T></div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1"><T>Full Name *</T></label>
                        <input id="name" type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="input-field" required placeholder="Parent or student name" />
                      </div>
                      <div>
                        <label htmlFor="cphone" className="block text-sm font-medium text-gray-700 mb-1"><T>Phone / WhatsApp *</T></label>
                        <input id="cphone" type="tel" pattern="\+?[0-9 \(\)\.\-]{10,20}" title="10 to 15 digits; spaces, + - ( ) are allowed" maxLength={20} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input-field" required minLength={10} placeholder="+91 9XXXXXXXXX" />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="cemail" className="block text-sm font-medium text-gray-700 mb-1"><T>Email (optional)</T></label>
                      <input id="cemail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input-field" placeholder="For appointment confirmation" />
                    </div>
                    <div>
                      <label htmlFor="interest" className="block text-sm font-medium text-gray-700 mb-1"><T>I am interested in</T></label>
                      <select id="interest" value={form.interest} onChange={(e) => setForm({ ...form, interest: e.target.value })} className="input-field">
                        <option value="">Select programme</option>
                        {interests.map((name) => <option key={name} value={name}>{name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="message" className="block text-sm font-medium text-gray-700 mb-1"><T>Message</T></label>
                      <textarea id="message" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} className="input-field min-h-[90px]" rows={3} placeholder="Tell us about your question or the programme you're interested in." />
                    </div>
                    <div className="flex items-start gap-3">
                      <input id="consent" type="checkbox" checked={form.consentGiven} onChange={(e) => setForm({ ...form, consentGiven: e.target.checked })} className="mt-1 rounded border-gray-300" required />
                      <label htmlFor="consent" className="text-sm text-gray-600">
                        <T>I consent to Global Minds Academy contacting me about this enquiry. I have read the</T>{' '}
                        <a href="/privacy" className="text-brand-600 underline"><T>Privacy Policy</T></a>.
                      </label>
                    </div>
                    <button type="submit" disabled={loading} className="btn-primary w-full">
                      {loading
                        ? <Loader2 className="w-5 h-5 animate-spin" />
                        : <><Send className="w-4 h-4" /><T>Submit Enquiry</T></>
                      }
                    </button>
                    <p className="text-xs text-gray-600 text-center">
                      <T>Or WhatsApp us directly:</T>{' '}
                      <WhatsAppLink target="_blank" rel="noopener noreferrer"
                        className="text-emerald-600 font-semibold hover:underline"
                      >
                        <PhoneText />
                      </WhatsAppLink>
                    </p>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
