'use client';

import { useEffect } from 'react';
import { captureAttribution, trackEvent } from '@/lib/attribution';

/** Records the first-touch channel of a visit (once per browser session) for enquiry attribution. */
export default function AttributionCapture() {
  useEffect(() => {
    captureAttribution();
    // Phone, WhatsApp and email taps are reported to Google Analytics when it is configured.
    const onClick = (e: MouseEvent) => {
      const href = (e.target as Element | null)?.closest?.('a')?.getAttribute('href') ?? '';
      const event = href.startsWith('tel:') ? 'phone_click'
        : /wa\.me|api\.whatsapp\.com/.test(href) ? 'whatsapp_click'
        : href.startsWith('mailto:') ? 'email_click' : '';
      if (event) trackEvent(event, { page_path: window.location.pathname });
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  return null;
}
