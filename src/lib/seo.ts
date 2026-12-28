import type { Metadata } from 'next';
import type { ContactDetails } from './content/schema';

const PRODUCTION_URL = 'https://globalmindsacademy.space';
const configuredUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');

/**
 * Canonical site origin. A production build never advertises a localhost or *.vercel.app address to
 * search engines, even if NEXT_PUBLIC_APP_URL is still set to one in the hosting dashboard.
 */
export const SITE_URL =
  configuredUrl && !/localhost|\.vercel\.app/.test(configuredUrl)
    ? configuredUrl
    : process.env.NODE_ENV === 'production' ? PRODUCTION_URL : configuredUrl || 'http://localhost:3000';
export const SITE_NAME = 'Global Minds Academy';
export const DEFAULT_OG_IMAGE = '/og-image.jpg';
export const LOGO_IMAGE = '/logo-512.png';

/** Facts published by the academy itself (admin → Chat assistant facts). Nothing here is invented. */
export const BUSINESS = {
  name: SITE_NAME,
  legalDescription:
    'Global Minds Academy is a tuition and entrance-exam coaching centre in Perumbakkam, Chennai, offering CBSE, ICSE, Tamil Nadu State Board, IB and Cambridge IGCSE tuition for Classes 6–12, JEE and NEET coaching, and language classes, in small batches taught in English and Tamil.',
  foundingYear: 2020,
  maxBatchSize: 15,
  languages: ['English', 'Tamil'],
  // Neighbourhoods around the Perumbakkam centre that the academy has chosen to target.
  areasServed: ['Perumbakkam', 'Sholinganallur', 'Medavakkam', 'Semmenchery', 'Navalur', 'OMR', 'Thoraipakkam', 'Pallikaranai', 'Sithalapakkam', 'Karapakkam'],
} as const;

export const absoluteUrl = (path = '/') => `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;

interface PageMetaInput {
  title: string;
  description: string;
  /** Path beginning with "/", used for the canonical URL and social URL. */
  path: string;
  image?: string;
  noindex?: boolean;
  type?: 'website' | 'article';
  publishedTime?: string;
  modifiedTime?: string;
  keywords?: string[];
}

/** One place that produces complete, consistent metadata for a page. */
export function pageMetadata(input: PageMetaInput): Metadata {
  const url = absoluteUrl(input.path);
  const image = input.image ?? DEFAULT_OG_IMAGE;
  // The brand appears exactly once, however the page wrote its title.
  const bare = input.title.replace(/\s*[|—-]\s*Global Minds Academy\s*$/, '');
  const title = bare.includes(SITE_NAME) ? bare : `${bare} | ${SITE_NAME}`;
  return {
    title: { absolute: title },
    description: input.description,
    keywords: input.keywords,
    alternates: { canonical: url },
    robots: input.noindex ? { index: false, follow: false } : { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
    openGraph: {
      type: input.type ?? 'website',
      url,
      siteName: SITE_NAME,
      locale: 'en_IN',
      title,
      description: input.description,
      images: [{ url: image, alt: `${SITE_NAME}, Perumbakkam, Chennai` }],
      ...(input.type === 'article' ? { publishedTime: input.publishedTime, modifiedTime: input.modifiedTime ?? input.publishedTime } : {}),
    },
    twitter: { card: 'summary_large_image', title, description: input.description, images: [image] },
  };
}

// ------------------------------------------------------------------ JSON-LD

export type JsonLd = Record<string, unknown>;

/** Serialise safely for an inline script tag. */
export const jsonLdString = (data: JsonLd | JsonLd[]) => JSON.stringify(data).replace(/</g, '\\u003c');

const compact = <T extends JsonLd>(obj: T): T =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== '')) as T;

/** Parse "Mon–Sat · 8 AM – 8 PM" style text only when it is clearly that pattern. */
function openingHours(contact: ContactDetails) {
  const text = contact.hours.replace(/\s/g, ' ');
  if (/Mon.*Sat.*8\s*AM.*8\s*PM/i.test(text)) {
    return [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '08:00', closes: '20:00' }];
  }
  return undefined;
}

/** The pin code and locality are read from the address the academy publishes, never guessed. */
function postalAddress(contact: ContactDetails) {
  const pin = /\b(\d{3}\s?\d{3})\b/.exec(contact.address)?.[1]?.replace(/\s/g, '');
  return compact({
    '@type': 'PostalAddress',
    streetAddress: contact.address.replace(/[–-]?\s*Chennai\s*[–-]?\s*\d{3}\s?\d{3}\s*$/i, '').trim(),
    addressLocality: 'Chennai',
    addressRegion: 'Tamil Nadu',
    postalCode: pin,
    addressCountry: 'IN',
  });
}

/**
 * EducationalOrganization + LocalBusiness. Deliberately has no rating or review markup:
 * add it only once real, verifiable reviews can be linked to a source.
 */
export function organizationJsonLd(contact: ContactDetails): JsonLd {
  return compact({
    '@context': 'https://schema.org',
    '@type': ['EducationalOrganization', 'LocalBusiness'],
    '@id': `${SITE_URL}/#organization`,
    name: BUSINESS.name,
    url: SITE_URL,
    logo: absoluteUrl(LOGO_IMAGE),
    image: absoluteUrl(DEFAULT_OG_IMAGE),
    description: BUSINESS.legalDescription,
    foundingDate: String(BUSINESS.foundingYear),
    telephone: contact.phone,
    email: contact.email,
    address: postalAddress(contact),
    openingHoursSpecification: openingHours(contact),
    hasMap: contact.mapUrl,
    areaServed: BUSINESS.areasServed.map((name) => ({ '@type': 'Place', name: `${name}, Chennai, Tamil Nadu` })),
    knowsLanguage: [...BUSINESS.languages],
    knowsAbout: ['CBSE tuition', 'IB tuition', 'Cambridge IGCSE tuition', 'JEE Main and JEE Advanced coaching', 'NEET UG coaching', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'Computer Science'],
    contactPoint: [{ '@type': 'ContactPoint', contactType: 'admissions', telephone: contact.phone, email: contact.email, areaServed: 'IN', availableLanguage: [...BUSINESS.languages] }],
  });
}

export function websiteJsonLd(): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    url: SITE_URL,
    name: SITE_NAME,
    inLanguage: 'en-IN',
    publisher: { '@id': `${SITE_URL}/#organization` },
    potentialAction: { '@type': 'SearchAction', target: `${SITE_URL}/search?q={search_term_string}`, 'query-input': 'required name=search_term_string' },
  };
}

export function breadcrumbJsonLd(crumbs: { label: string; href?: string }[], currentPath?: string): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => compact({
      '@type': 'ListItem',
      position: i + 1,
      name: c.label,
      item: c.href ? absoluteUrl(c.href) : currentPath ? absoluteUrl(currentPath) : undefined,
    })),
  };
}

export interface Faq { q: string; a: string }

export function faqJsonLd(faqs: Faq[]): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  };
}

export function courseJsonLd(input: { name: string; description: string; path: string; audience?: string; mode?: string[]; teaches?: string[] }): JsonLd {
  return compact({
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: input.name,
    description: input.description,
    url: absoluteUrl(input.path),
    provider: { '@type': 'EducationalOrganization', '@id': `${SITE_URL}/#organization`, name: SITE_NAME, url: SITE_URL },
    educationalLevel: input.audience,
    teaches: input.teaches?.join(', '),
    inLanguage: ['en', 'ta'],
    hasCourseInstance: (input.mode ?? ['Onsite', 'Online']).map((m) => ({
      '@type': 'CourseInstance',
      courseMode: m === 'Online' ? 'Online' : 'Onsite',
      location: m === 'Online' ? undefined : { '@type': 'Place', name: `${SITE_NAME}, Perumbakkam, Chennai` },
    })),
  });
}

export function articleJsonLd(input: { title: string; description: string; path: string; published: string; modified?: string; author: string; section: string }): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: input.title,
    description: input.description,
    mainEntityOfPage: absoluteUrl(input.path),
    url: absoluteUrl(input.path),
    datePublished: input.published,
    dateModified: input.modified ?? input.published,
    articleSection: input.section,
    inLanguage: 'en-IN',
    image: absoluteUrl(DEFAULT_OG_IMAGE),
    author: { '@type': 'Organization', name: input.author, url: SITE_URL },
    publisher: { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: SITE_NAME, logo: { '@type': 'ImageObject', url: absoluteUrl(LOGO_IMAGE) } },
  };
}
