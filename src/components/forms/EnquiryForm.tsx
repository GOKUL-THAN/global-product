'use client';

import { useInterests } from '@/components/site/SiteContact';
import { T } from '@/components/site/SiteText';
import { useState } from 'react';
import { Send, Loader2, CheckCircle2 } from 'lucide-react';

interface EnquiryFormProps {
  onSuccess?: (referenceNo: string) => void;
}

interface FormState {
  name: string;
  email: string;
  phone: string;
  interest: string;
  message: string;
  consentGiven: boolean;
}

const initialForm: FormState = {
  name: '',
  email: '',
  phone: '',
  interest: '',
  message: '',
  consentGiven: false,
};

import { enquirySource, trackEvent } from '@/lib/attribution';

export default function EnquiryForm({ onSuccess }: EnquiryFormProps) {
  const interests = useInterests();
  const [form, setForm] = useState<FormState>(initialForm);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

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

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Failed to submit. Please try again.');
        return;
      }

      const successMsg = `Thank you! Your enquiry has been submitted. Reference: ${data.referenceNo}`;
      setSuccess(successMsg);
      trackEvent('generate_lead', { interest: form.interest });
      setForm(initialForm);
      onSuccess?.(data.referenceNo as string);
    } catch {
      setError('Network error. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {success && (
        <div className="bg-success-50 text-success-600 px-4 py-3 rounded-xl text-sm mb-6 flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <T>{success}</T>
        </div>
      )}

      {error && (
        <div role="alert" className="bg-danger-50 text-danger-600 px-4 py-3 rounded-xl text-sm mb-6">
          <T>{error}</T>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="enq-name" className="block text-sm font-medium text-gray-700 mb-1">
              <T>Full Name</T>{' '}<span aria-hidden="true">*</span>
            </label>
            <input
              id="enq-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input-field"
              required
              autoComplete="name"
            />
          </div>
          <div>
            <label htmlFor="enq-phone" className="block text-sm font-medium text-gray-700 mb-1">
              <T>Phone Number</T>{' '}<span aria-hidden="true">*</span>
            </label>
            <input
              id="enq-phone"
              type="tel" pattern="\+?[0-9 \(\)\.\-]{10,20}" title="10 to 15 digits; spaces, + - ( ) are allowed" maxLength={20}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="input-field"
              required
              minLength={10}
              autoComplete="tel"
            />
          </div>
        </div>

        <div>
          <label htmlFor="enq-email" className="block text-sm font-medium text-gray-700 mb-1">
            <T>Email (optional)</T>
          </label>
          <input
            id="enq-email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="input-field"
            autoComplete="email"
          />
        </div>

        <div>
          <label htmlFor="enq-interest" className="block text-sm font-medium text-gray-700 mb-1">
            <T>Area of Interest</T>
          </label>
          <select
            id="enq-interest"
            value={form.interest}
            onChange={(e) => setForm({ ...form, interest: e.target.value })}
            className="input-field"
          >
            <option value="">Select interest</option>
            {interests.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>

        <div>
          <label htmlFor="enq-message" className="block text-sm font-medium text-gray-700 mb-1">
            <T>Message</T>
          </label>
          <textarea
            id="enq-message"
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            className="input-field min-h-[100px]"
            rows={4}
          />
        </div>

        <div className="flex items-start gap-3">
          <input
            id="enq-consent"
            type="checkbox"
            checked={form.consentGiven}
            onChange={(e) => setForm({ ...form, consentGiven: e.target.checked })}
            className="mt-1 rounded border-gray-300"
            required
          />
          <label htmlFor="enq-consent" className="text-sm text-gray-600">
            <T>I consent to Global Minds Academy collecting this information to respond to my enquiry.
            I have read the</T>{' '}
            <a href="/privacy" className="text-brand-600 underline">
              <T>Privacy Policy</T>
            </a>
            .
          </label>
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full">
          {loading ? (
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
          ) : (
            <>
              <Send className="w-4 h-4" aria-hidden="true" />
              <T>Submit Enquiry</T>
            </>
          )}
        </button>
      </form>
    </div>
  );
}
