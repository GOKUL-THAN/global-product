import { MetadataRoute } from 'next';
import prisma from '@/lib/db';
import { EDUCATION_BOARDS } from '@/data/education';
import { LANGUAGE_PROFILES } from '@/data/languages';
import { SITE_URL } from '@/lib/seo';
import { SUBJECT_PAGES } from '@/data/seo/subjects';
import { AREA_PAGES } from '@/data/seo/areas';
import { BLOG_POSTS } from '@/data/blog/posts';
import { EXAM_LANDING_PAGES } from '@/data/seo/canonicals';

const BASE_URL = SITE_URL;
export const revalidate = 3600;

const staticRoutes: MetadataRoute.Sitemap = [
  { url: `${BASE_URL}/`, changeFrequency: 'weekly', priority: 1.0 },
  { url: `${BASE_URL}/about`, changeFrequency: 'monthly', priority: 0.8 },
  { url: `${BASE_URL}/results`, changeFrequency: 'monthly', priority: 0.5 },
  { url: `${BASE_URL}/contact`, changeFrequency: 'monthly', priority: 0.7 },
  { url: `${BASE_URL}/school-tuition`, changeFrequency: 'monthly', priority: 0.8 },
  { url: `${BASE_URL}/boards`, changeFrequency: 'monthly', priority: 0.7 },
  { url: `${BASE_URL}/classes`, changeFrequency: 'monthly', priority: 0.7 },
  ...EDUCATION_BOARDS.map((board) => ({
    url: `${BASE_URL}/boards/${board.slug}`,
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  })),
  { url: `${BASE_URL}/subjects`, changeFrequency: 'monthly', priority: 0.8 },
  ...['tamil', 'english'].map((subjectSlug) => ({
    url: `${BASE_URL}/subjects/${subjectSlug}`,
    changeFrequency: 'monthly' as const,
    priority: 0.6,
  })),
  { url: `${BASE_URL}/entrance-exams`, changeFrequency: 'monthly', priority: 0.8 },
  { url: `${BASE_URL}/jee`, changeFrequency: 'monthly', priority: 0.9 },
  { url: `${BASE_URL}/jee-main`, changeFrequency: 'monthly', priority: 0.9 },
  { url: `${BASE_URL}/jee-advanced`, changeFrequency: 'monthly', priority: 0.9 },
  { url: `${BASE_URL}/neet`, changeFrequency: 'monthly', priority: 0.9 },
  { url: `${BASE_URL}/olympiads`, changeFrequency: 'monthly', priority: 0.7 },
  { url: `${BASE_URL}/languages`, changeFrequency: 'monthly', priority: 0.8 },
  ...LANGUAGE_PROFILES.map((language) => ({
    url: `${BASE_URL}/languages/${language.slug}`,
    changeFrequency: 'monthly' as const,
    priority: 0.7,
  })),
  { url: `${BASE_URL}/faq`, changeFrequency: 'monthly', priority: 0.8 },
  { url: `${BASE_URL}/ta`, changeFrequency: 'monthly', priority: 0.8 },
  { url: `${BASE_URL}/neet-pg`, changeFrequency: 'yearly', priority: 0.3 },
  { url: `${BASE_URL}/study-planner`, changeFrequency: 'monthly', priority: 0.6 },
  { url: `${BASE_URL}/admissions`, changeFrequency: 'monthly', priority: 0.7 },
  { url: `${BASE_URL}/college-guide`, changeFrequency: 'monthly', priority: 0.8 },
  { url: `${BASE_URL}/career-paths`, changeFrequency: 'monthly', priority: 0.7 },
  { url: `${BASE_URL}/areas-we-serve`, changeFrequency: 'monthly', priority: 0.8 },
  ...AREA_PAGES.map((a) => ({ url: `${BASE_URL}/tuition-centre/${a.slug}`, changeFrequency: 'monthly' as const, priority: 0.8 })),
  ...SUBJECT_PAGES.map((s) => ({ url: `${BASE_URL}/tuition/${s.slug}`, changeFrequency: 'monthly' as const, priority: 0.8 })),
  { url: `${BASE_URL}/blog`, changeFrequency: 'weekly', priority: 0.7 },
  ...BLOG_POSTS.map((p) => ({ url: `${BASE_URL}/blog/${p.slug}`, changeFrequency: 'monthly' as const, priority: 0.6, lastModified: new Date(p.published) })),
  { url: `${BASE_URL}/batches`, changeFrequency: 'monthly', priority: 0.7 },
  { url: `${BASE_URL}/teachers`, changeFrequency: 'monthly', priority: 0.6 },
  { url: `${BASE_URL}/privacy`, changeFrequency: 'yearly', priority: 0.3 },
  { url: `${BASE_URL}/terms`, changeFrequency: 'yearly', priority: 0.3 },
  { url: `${BASE_URL}/refund-policy`, changeFrequency: 'yearly', priority: 0.3 },
  { url: `${BASE_URL}/cookie-policy`, changeFrequency: 'yearly', priority: 0.3 },
  { url: `${BASE_URL}/accessibility`, changeFrequency: 'yearly', priority: 0.3 },
  { url: `${BASE_URL}/content-licensing`, changeFrequency: 'yearly', priority: 0.3 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const routes: MetadataRoute.Sitemap = [...staticRoutes];

  try {
    // Dynamic exam routes
    const exams = await prisma.examCatalogue.findMany({
      where: {
        isActive: true,
        category: { not: 'SCHOLARSHIP', mode: 'insensitive' },
      },
      select: { slug: true, updatedAt: true },
    });

    for (const exam of exams) {
      if (EXAM_LANDING_PAGES[exam.slug]) continue;
      routes.push({
        url: `${BASE_URL}/entrance-exams/${exam.slug}`,
        changeFrequency: 'monthly',
        priority: 0.7,
        lastModified: exam.updatedAt,
      });
    }
  } catch (error) {
    console.error('Unable to add dynamic course and exam routes to sitemap:', error);
  }

  return routes;
}
