# Technical SEO report — 2026-12-23

Status: **implemented in code and verified on a local production build. Not yet deployed.**

## Problems found on the live site and fixed
| Problem | Effect | Fix |
|---|---|---|
| Canonicals, sitemap (59 URLs) and structured data used `gmt-academy-ten.vercel.app` | Google is told the real pages live on another address | `src/lib/seo.ts`: production never uses a vercel.app or localhost origin; public pages on the vercel.app host 308-redirect to the domain |
| 10 titles repeated "Global Minds Academy" | Truncated titles | One shared metadata helper |
| About 25 pages inherited the home page's social title and URL | Wrong previews | Each now has its own canonical, Open Graph and Twitter data |
| `Disallow: /teacher` also blocked `/teachers` | Faculty page hidden from crawlers | Rule narrowed |
| `/entrance-exams/olympiads` and `/scholarships` returned 404 | Broken links | Links now go to `/olympiads` and `/contact` |
| Subject and exam pages duplicated fuller landing pages | Pages compete with each other | Canonical to the fuller page; curriculum-less subject pages and `/search` are `noindex` |
| 726 KB logo used for icons and sharing | Slow previews | 192 px, 512 px logos and a 1200×630 share image |
| Home page rendered on every request (live TTFB 1.1–3.8 s) | Slow first byte | Cached, refreshed every 5 minutes and on admin CMS save |

## Audit results (see SEO_AUDIT_REPORT.md; baseline in before-live/)
Local build: 112 URLs discovered, 0 broken links, 0 duplicate titles or descriptions, 0 missing canonicals, 0 images without alt, 0 invalid JSON-LD. Five short `/subjects/*` pages remain; each canonicalises to its tuition page.

## Sitemap and robots.txt
Sitemap: 85 URLs on the local build, canonical and indexable only. Robots: private areas blocked, search and AI crawlers allowed.

## PageSpeed (live site before this change, mobile, 2026-12-23, lab data)
Performance 99 · Accessibility 100 · Best Practices 96 · SEO 100 · FCP 1.2 s · LCP 1.2 s · TBT 0 ms · CLS 0 · Speed Index 2.9 s.
INP and real-user (field) data were not available. Re-run after deploying.

## Not done
- Rich Results Test and Schema.org Validator (run them on the deployed URLs).
- The enquiry form was not submitted, to avoid writing to your database.
- `lastmod` is set only where a real date exists (blog, exam pages).
- No URL was renamed, so no URL migration is needed.
