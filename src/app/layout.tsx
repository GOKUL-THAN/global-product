import type { Metadata } from 'next';
import Script from 'next/script';
import { Inter, Outfit } from 'next/font/google';
import Providers from '@/components/providers/Providers';
import SiteVisualTheme from '@/components/layout/SiteVisualTheme';
import { ContactProvider } from '@/components/site/SiteContact';
import { TextProvider } from '@/components/site/SiteText';
import { getContact, getContent, getTextOverrides } from '@/lib/content/server';
import AttributionCapture from '@/components/seo/AttributionCapture';
import JsonLdScript from '@/components/seo/JsonLd';
import { organizationJsonLd, websiteJsonLd, SITE_URL, DEFAULT_OG_IMAGE } from '@/lib/seo';
import './globals.css';

const GA_ID = process.env.NEXT_PUBLIC_GA_ID;
const GSC_VERIFICATION = process.env.NEXT_PUBLIC_GSC_VERIFICATION;

const body = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const heading = Outfit({ subsets: ['latin'], variable: '--font-outfit', display: 'swap' });

// Admin saves refresh pages at once; this is the fallback refresh interval.
export const revalidate = 300;

export const metadata: Metadata = {
  title: {
    default: 'Global Minds Academy — Tuition & JEE/NEET Coaching in Perumbakkam, Chennai',
    template: '%s | Global Minds Academy',
  },
  description:
    'Tuition for Classes 6–12 (CBSE, ICSE, Tamil Nadu Board, IB, IGCSE) plus JEE, NEET and entrance-exam coaching in Perumbakkam, Chennai. Small batches of up to 15, English and Tamil.',
  keywords: [
    'education', 'coaching', 'JEE preparation', 'NEET preparation',
    'CBSE tuition', 'IB tuition', 'IGCSE tuition', 'language learning',
    'online learning', 'mock tests', 'entrance exam',
  ],
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    siteName: 'Global Minds Academy',
    title: 'Global Minds Academy — Tuition & JEE/NEET Coaching in Perumbakkam, Chennai',
    description:
      'School tuition, JEE and NEET coaching in Perumbakkam, Chennai. Small batches, English and Tamil.',
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: 'Global Minds Academy, Perumbakkam, Chennai' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Global Minds Academy — Tuition & JEE/NEET Coaching in Perumbakkam, Chennai',
    description: 'School tuition, JEE and NEET coaching in Perumbakkam, Chennai.',
    images: [DEFAULT_OG_IMAGE],
  },
  verification: GSC_VERIFICATION ? { google: GSC_VERIFICATION } : undefined,
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: '/logo-192.png',
    shortcut: '/logo-192.png',
    apple: '/logo-192.png',
  },
  metadataBase: new URL(SITE_URL),
  alternates: {
    canonical: './',
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [contact, overrides, interests] = await Promise.all([getContact(), getTextOverrides(), getContent('forms.interests')]);

  return (
    <html lang="en" className={`scroll-smooth ${body.variable} ${heading.variable}`}>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#102A43" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="GMA" />
        <JsonLdScript data={[organizationJsonLd(contact), websiteJsonLd()]} />
      </head>
      <body className="min-h-screen flex flex-col font-sans">
        <ContactProvider contact={contact} interests={interests.map((item) => item.name)}>
          <TextProvider overrides={overrides}>
            <Providers>
              <SiteVisualTheme>{children}</SiteVisualTheme>
            </Providers>
          </TextProvider>
        </ContactProvider>
        <AttributionCapture />
        {GA_ID && /^[A-Za-z0-9-]+$/.test(GA_ID) && (
          <>
            <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
            <Script id="ga4-init" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}',{anonymize_ip:true});`}</Script>
          </>
        )}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if (typeof window !== 'undefined' && 'serviceWorker' in navigator && !window.location.hostname.startsWith('admin.') && '${process.env.NODE_ENV}' === 'production') {
                window.addEventListener('load', function() {
                  navigator.serviceWorker.register('/sw.js').catch(function() {});
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
