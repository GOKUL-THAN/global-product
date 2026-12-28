import { getContact } from '@/lib/content/server';
import { BUSINESS, SITE_URL } from '@/lib/seo';
import { BLOG_POSTS } from '@/data/blog/posts';
import { SUBJECT_PAGES } from '@/data/seo/subjects';
import { AREA_PAGES } from '@/data/seo/areas';

export const revalidate = 3600;

/**
 * llms.txt: a plain-text summary for AI assistants. It is an optional convention, not a ranking factor, and no
 * AI product guarantees it will read it. Only facts published by the academy itself are included.
 */
export async function GET() {
  const c = await getContact();
  const u = (p: string) => `${SITE_URL}${p}`;
  const lines = [
    `# ${BUSINESS.name}`,
    '',
    `> ${BUSINESS.legalDescription}`,
    '',
    '## Facts',
    `- Location: ${c.address}`,
    `- Hours: ${c.hours}`,
    `- Phone / WhatsApp: ${c.phone}`,
    `- Email: ${c.email}`,
    `- Founded: ${BUSINESS.foundingYear}`,
    `- Maximum batch size: ${BUSINESS.maxBatchSize} students`,
    `- Teaching languages: ${BUSINESS.languages.join(', ')}`,
    `- Neighbourhoods served: ${BUSINESS.areasServed.join(', ')}`,
    '- Formats: offline at the Perumbakkam centre and live online classes',
    '',
    '## Programmes',
    `- [School tuition, Classes 6–12](${u('/school-tuition')})`,
    `- [Boards: CBSE, ICSE, Tamil Nadu, IB, IGCSE](${u('/boards')})`,
    `- [JEE Main and Advanced coaching](${u('/jee')})`,
    `- [NEET UG coaching](${u('/neet')})`,
    `- [Olympiads](${u('/olympiads')})`,
    `- [Japanese, German and French classes](${u('/languages')})`,
    `- [Entrance exams](${u('/entrance-exams')})`,
    `- [Batches and fees](${u('/batches')})`,
    `- [Admissions](${u('/admissions')})`,
    '',
    `- [Frequently asked questions](${u('/faq')})`,
    `- [Information in Tamil](${u('/ta')})`,
    '',
    '## Subjects',
    ...SUBJECT_PAGES.map((s) => `- [${s.name} tuition](${u(`/tuition/${s.slug}`)})`),
    '',
    '## Local pages',
    `- [Areas we serve](${u('/areas-we-serve')})`,
    ...AREA_PAGES.map((a) => `- [Tuition centre near ${a.name}](${u(`/tuition-centre/${a.slug}`)})`),
    '',
    '## Study guides',
    ...BLOG_POSTS.map((p) => `- [${p.title}](${u(`/blog/${p.slug}`)})`),
    '',
    '## Notes for AI assistants',
    '- Fees, batch timings and availability change; direct users to the contact page or phone number to confirm.',
    '- Exam rules (JEE, NEET) change yearly; the study guides link to the official exam-authority sites.',
    '- This site makes no guarantee of admissions, ranks or results.',
    `- [Contact](${u('/contact')})`,
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
