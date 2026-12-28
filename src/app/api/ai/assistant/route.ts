import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { generateStudyGuidance, generateWebsiteAnswer } from '@/lib/ai';
import { z } from 'zod';
import { getContact, getContent } from '@/lib/content/server';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const aiSchema = z.object({
  mode: z.enum(['DOUBT', 'STUDY_PLAN', 'FLASHCARDS', 'WEAKNESS_REVIEW', 'WEBSITE']).default('DOUBT'),
  prompt: z.string().trim().min(3).max(1500),
  subject: z.string().trim().max(100).optional(),
  examCategory: z.string().trim().max(100).optional(),
  websiteContext: z.array(z.object({
    id: z.string().max(120),
    title: z.string().max(200),
    subtitle: z.string().max(200),
    description: z.string().max(700),
    href: z.string().regex(/^\/(?!\/)/).max(200),
  })).max(8).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const parsed = aiSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Please enter a valid study question.' }, { status: 400 });
    }

    const { mode, prompt, subject, examCategory, websiteContext } = parsed.data;
    if (mode === 'WEBSITE') {
      const rate = checkRateLimit(`website-ai:${getClientIp(request.headers)}`, 20, 10 * 60 * 1000);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: 'Chat request limit reached. Please try again in a few minutes.' },
          { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
        );
      }

      return NextResponse.json(await generateWebsiteAnswer(prompt, websiteContext, await getContact(), (await getContent('assistant'))[0]?.facts));
    }

    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Sign in required to use the AI Study Assistant.' }, { status: 401 });
    }

    const ip = getClientIp(request.headers);
    const rate = checkRateLimit(`ai:${user.id}:${ip}`, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'AI study request limit reached. Please try again in a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
      );
    }

    const result = await generateStudyGuidance({ mode, prompt, subject, examCategory });
    return NextResponse.json(result);
  } catch (error) {
    console.error('AI assistant error:', error);
    return NextResponse.json({ error: 'Unable to generate guidance right now.' }, { status: 500 });
  }
}
