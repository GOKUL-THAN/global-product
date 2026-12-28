/**
 * Client-side enquiry attribution. Records where an enquiry came from so organic-search conversions can be
 * measured in the admin SEO dashboard. Stores only a channel label and a page path: no personal data.
 * Format: WEBSITE|<channel>|<landing path>   (max 100 characters, matching the enquiry API limit)
 */
const KEY = 'gma_attribution';

const SEARCH_ENGINES: [RegExp, string][] = [
  [/(^|\.)google\./, 'organic-google'],
  [/(^|\.)bing\.com$/, 'organic-bing'],
  [/duckduckgo\.com$/, 'organic-duckduckgo'],
  [/(^|\.)yahoo\./, 'organic-yahoo'],
  [/chatgpt\.com$|chat\.openai\.com$/, 'ai-chatgpt'],
  [/perplexity\.ai$/, 'ai-perplexity'],
  [/gemini\.google\.com$/, 'ai-gemini'],
  [/claude\.ai$/, 'ai-claude'],
  [/copilot\.microsoft\.com$/, 'ai-copilot'],
];

function classify(): string {
  const params = new URLSearchParams(window.location.search);
  const utm = params.get('utm_source');
  if (utm) return `utm-${utm.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20)}`;
  if (params.get('gclid')) return 'paid-google';
  try {
    if (!document.referrer) return 'direct';
    const host = new URL(document.referrer).hostname;
    if (host === window.location.hostname) return 'direct';
    for (const [re, label] of SEARCH_ENGINES) if (re.test(host)) return label;
    return 'referral';
  } catch {
    return 'direct';
  }
}

/** Call once per page load of any page; first touch in the session wins. */
export function captureAttribution(): void {
  try {
    if (sessionStorage.getItem(KEY)) return;
    sessionStorage.setItem(KEY, `${classify()}|${window.location.pathname.slice(0, 50)}`);
  } catch { /* storage may be blocked; attribution is optional */ }
}

export function enquirySource(): string {
  try {
    const stored = sessionStorage.getItem(KEY) ?? `${classify()}|${window.location.pathname.slice(0, 50)}`;
    return `WEBSITE|${stored}`.slice(0, 100);
  } catch {
    return 'WEBSITE';
  }
}

/** Sends a Google Analytics 4 event. Does nothing until NEXT_PUBLIC_GA_ID is configured. No personal data. */
export function trackEvent(name: string, params: Record<string, string> = {}) {
  (window as unknown as { gtag?: (...args: unknown[]) => void }).gtag?.('event', name, params);
}
