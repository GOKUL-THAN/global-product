import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { todayIST } from '@/lib/dates';
import type { Survey, SurveyAnswer } from '@/lib/deskTypes';
import { hasPermission } from '@/lib/rbac';
import { addRecord, getRecord, listRecords, newId, putRecord, removeRecord } from '@/lib/store';
import { allow, fullName, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const createSchema = z.object({
  action: z.literal('CREATE'),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().max(2000),
  audience: z.enum(['STUDENT', 'PARENT', 'TEACHER']),
  options: z.array(z.string().trim().min(1).max(100)).min(2).max(8),
  closesOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
const schema = z.union([
  createSchema,
  z.object({ action: z.literal('ANSWER'), id: z.string().min(1), option: z.string().min(1) }),
  z.object({ action: z.literal('DELETE'), id: z.string().min(1) }),
]);

export async function GET() {
  try {
    const user = await signedIn();
    const manage = hasPermission(user.role, 'notifications:send') && hasPermission(user.role, 'monitoring:read');
    const audience = user.role === 'MENTOR' ? 'TEACHER' : user.role;
    const [surveys, answers] = await Promise.all([listRecords<Survey>('survey'), listRecords<SurveyAnswer>('answer')]);
    const today = todayIST();
    return NextResponse.json({
      canManage: manage,
      surveys: surveys.filter((s) => manage || s.audience === audience).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((s) => {
        const given = answers.filter((a) => a.surveyId === s.id);
        return {
          ...s, open: s.closesOn >= today,
          mine: given.find((a) => a.userId === user.id)?.option ?? null,
          results: manage ? s.options.map((option) => ({ option, names: given.filter((a) => a.option === option).map((a) => a.userName) })) : null,
        };
      }),
    });
  } catch (error) {
    return apiError(error, 'Failed to load surveys');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Enter a title, a closing date and at least two choices' }, { status: 400 });
    const data = parsed.data;
    const manage = hasPermission(user.role, 'notifications:send') && hasPermission(user.role, 'monitoring:read');

    if (data.action === 'ANSWER') {
      const survey = await getRecord<Survey>('survey', data.id);
      const audience = user.role === 'MENTOR' ? 'TEACHER' : user.role;
      allow(Boolean(survey) && survey!.audience === audience);
      if (survey!.closesOn < todayIST()) return NextResponse.json({ error: 'This has closed' }, { status: 409 });
      if (!survey!.options.includes(data.option)) return NextResponse.json({ error: 'Choose one of the listed answers' }, { status: 400 });
      await putRecord('answer', `${survey!.id}.${user.id}`, { surveyId: survey!.id, userId: user.id, userName: fullName(user), option: data.option, at: new Date().toISOString() });
      return NextResponse.json({ ok: true });
    }

    allow(manage);
    if (data.action === 'DELETE') {
      await removeRecord('survey', data.id);
      await prisma.siteConfig.deleteMany({ where: { key: { startsWith: `rec.answer.${data.id}.` } } });
    } else {
      const id = newId();
      const { action: _, ...survey } = data;
      await addRecord('survey', id, { id, createdAt: new Date().toISOString(), ...survey });
      const roles = survey.audience === 'TEACHER' ? (['TEACHER', 'MENTOR'] as const) : ([survey.audience] as const);
      const people = await prisma.user.findMany({ where: { status: 'ACTIVE', role: { in: [...roles] } }, select: { id: true } });
      await prisma.notification.createMany({ data: people.map((p) => ({ userId: p.id, title: 'Your answer is needed', message: survey.title, type: 'INFO', link: `/${survey.audience.toLowerCase()}/surveys` })) });
    }
    await recordAudit({ request, userId: user.id, userRole: user.role, action: `${data.action}_SURVEY`, entity: 'Survey' });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to save');
  }
}
