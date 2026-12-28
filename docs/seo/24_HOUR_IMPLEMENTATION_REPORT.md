# Implementation report — 2026-12-23

## Status by stage
| Stage | Status |
|---|---|
| Code implementation | Done for the items in TECHNICAL, CONTENT and AI reports; gaps listed there |
| Deployed | **No** |
| External accounts (Search Console, Bing, GA4, Business Profile) | **Not configured — owner sign-in needed** |
| Search engine submission | **Not done** |
| Indexing confirmed | **Not checked** |
| Keyword rankings confirmed | **Not checked** |

## Numbers
- Live baseline: 109 URLs crawled, 100 indexable, all 100 with the wrong canonical domain.
- New build: 112 URLs crawled (107 return 200, 96 indexable), 85 in sitemap.
- Checks: production build passed, lint clean, 8/8 TypeScript tests passed, mobile layout checked on /ta and a language page.
- Keywords: 62 mapped to pages (KEYWORD_RESEARCH.csv). Search volume and difficulty were not measured.

## Deploy
1. The live domain appears to be built from `globalminds-technology/GMT-Academy` (confirm in Vercel). That repository's main differs from this one by one commit on each side, so merge rather than overwrite.
2. In that Vercel project set `NEXT_PUBLIC_APP_URL=https://globalmindsacademy.space`.
3. Deploy, then run `node scripts/seo-audit.mjs` (report goes to docs/seo).

## After deploying
1. Google Search Console: add `globalmindsacademy.space` as a Domain property (DNS TXT record at your domain provider, covers www and non-www). Submit `sitemap.xml`. Use URL Inspection for /, /jee, /neet, /boards/cbse, /faq, /ta. Check Manual actions and Security issues.
2. Bing Webmaster Tools: "Import from Google Search Console", then submit the sitemap. Bing's index also feeds some other engines, but inclusion is not guaranteed.
3. Run `node scripts/indexnow.mjs`.
4. GA4: create a property, set `NEXT_PUBLIC_GA_ID`, redeploy, mark `generate_lead`, `phone_click` and `whatsapp_click` as key events. Test in Realtime. Google Tag Manager is not installed; GA4 loads directly.
5. Complete the Google Business Profile (see content report).
