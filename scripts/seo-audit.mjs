// Crawls a site and writes SEO_URL_INVENTORY.csv and SEO_AUDIT_REPORT.md.
// Usage: node scripts/seo-audit.mjs [baseUrl] [outDir]
import { writeFileSync, mkdirSync } from 'node:fs';

const BASE = (process.argv[2] || 'https://globalmindsacademy.space').replace(/\/$/, '');
const OUT = process.argv[3] || 'docs/seo';
const CANON = 'https://globalmindsacademy.space';

const get = (p) => fetch(BASE + p, { redirect: 'manual' });
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const pick = (h, re) => decode((h.match(re) || [])[1] || '');

const sitemapXml = await (await get('/sitemap.xml')).text();
const sitemap = new Set([...sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => new URL(m[1]).pathname));
const foreignSitemap = [...sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g)].filter((m) => !m[1].startsWith(CANON)).length;

const queue = ['/', ...sitemap];
const seen = new Set();
const pages = [];
const linkedFrom = new Map();
while (queue.length && seen.size < 400) {
  const path = queue.shift();
  if (seen.has(path)) continue;
  seen.add(path);
  const res = await get(path);
  const html = res.status === 200 ? await res.text() : '';
  const robots = pick(html, /<meta name="robots" content="([^"]*)"/);
  const ld = [];
  let badLd = 0;
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try { for (const d of [JSON.parse(m[1])].flat()) ld.push([d['@type']].flat().join('+')); } catch { badLd++; }
  }
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ');
  pages.push({
    path, status: res.status, redirect: res.headers.get('location') || '',
    title: pick(html, /<title>([^<]*)<\/title>/),
    description: pick(html, /<meta name="description" content="([^"]*)"/),
    canonical: pick(html, /<link rel="canonical" href="([^"]*)"/),
    robots, noindex: /noindex/.test(robots),
    h1: (html.match(/<h1[\s>]/g) || []).length,
    h2: (html.match(/<h2[\s>]/g) || []).length,
    words: text.split(/\s+/).filter(Boolean).length,
    missingAlt: (html.match(/<img(?![^>]*\balt=)[^>]*>/g) || []).length,
    schema: ld.join(' '), badLd, inSitemap: sitemap.has(path),
  });
  for (const m of html.matchAll(/<a[^>]+href="(\/[^"#?]*)/g)) {
    if (/^\/(api|_next)/.test(m[1])) continue;
    if (!linkedFrom.has(m[1])) linkedFrom.set(m[1], path);
    if (!seen.has(m[1])) queue.push(m[1]);
  }
}

const indexable = pages.filter((p) => p.status === 200 && !p.noindex);
const duplicates = (key) => {
  const by = new Map();
  for (const p of indexable.filter((x) => x.canonical === CANON + (x.path === '/' ? '' : x.path))) by.set(p[key], [...(by.get(p[key]) || []), p.path]);
  return [...by.values()].filter((v) => v.length > 1).map((v) => v.join(', '));
};
const list = (f) => indexable.filter(f).map((p) => p.path);
const checks = {
  'Broken links (4xx/5xx)': pages.filter((p) => p.status >= 400).map((p) => `${p.path} (${p.status}, linked from ${linkedFrom.get(p.path) || 'sitemap'})`),
  'Sitemap URLs on another domain': foreignSitemap ? [`${foreignSitemap} URLs`] : [],
  'Sitemap URLs that redirect or are noindex': pages.filter((p) => p.inSitemap && (p.status !== 200 || p.noindex)).map((p) => p.path),
  'Indexable canonical pages missing from sitemap': list((p) => !p.inSitemap && p.canonical === CANON + (p.path === '/' ? '' : p.path)),
  'Missing title': list((p) => !p.title),
  'Brand repeated in title': list((p) => p.title.split('Global Minds Academy').length > 2),
  'Duplicate titles': duplicates('title'),
  'Missing description': list((p) => !p.description),
  'Duplicate descriptions': duplicates('description'),
  'H1 count is not 1': list((p) => p.h1 !== 1),
  'Missing canonical': list((p) => !p.canonical),
  'Canonical on another domain': list((p) => p.canonical && !p.canonical.startsWith(CANON)),
  'Images without alt': list((p) => p.missingAlt > 0),
  'No structured data': list((p) => !p.schema),
  'Invalid JSON-LD': list((p) => p.badLd > 0),
  'Thin pages (under 250 words)': list((p) => p.words < 250),
};

mkdirSync(OUT, { recursive: true });
const cols = ['path', 'status', 'redirect', 'title', 'description', 'canonical', 'robots', 'h1', 'h2', 'words', 'missingAlt', 'schema', 'inSitemap'];
const csv = (v) => `"${String(v).replace(/"/g, '""')}"`;
writeFileSync(`${OUT}/SEO_URL_INVENTORY.csv`, [cols.join(','), ...pages.map((p) => cols.map((c) => csv(p[c])).join(','))].join('\n') + '\n');
const md = [`# SEO audit`, '', `Target: ${BASE}`, `Run: ${new Date().toISOString().slice(0, 10)}`, '', `URLs discovered: ${pages.length} · 200 OK: ${pages.filter((p) => p.status === 200).length} · indexable: ${indexable.length} · in sitemap: ${sitemap.size}`, ''];
for (const [name, items] of Object.entries(checks)) md.push(`## ${name}: ${items.length}`, ...items.map((i) => `- ${i}`), '');
writeFileSync(`${OUT}/SEO_AUDIT_REPORT.md`, md.join('\n'));
console.log(md[5]);
for (const [name, items] of Object.entries(checks)) console.log(`${items.length}\t${name}\t${items.slice(0, 8).join(' | ')}`);
