import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

// Private areas are never meant to appear in search or be used for AI training/answers.
const PRIVATE = ['/api/', '/admin', '/super-admin', '/student/', '/student$', '/teacher/', '/teacher$', '/parent/', '/parent$', '/login', '/register'];

// AI search and answer crawlers are explicitly allowed to read public pages so the academy can be cited.
// Blocking is a business decision for the owner; remove an entry here to opt out of that crawler.
const AI_CRAWLERS = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User',
  'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'CCBot',
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: PRIVATE },
      { userAgent: AI_CRAWLERS, allow: '/', disallow: PRIVATE },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
