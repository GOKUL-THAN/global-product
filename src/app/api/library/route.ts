import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { Prisma, User } from '@prisma/client';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { saveUpload } from '@/lib/files';
import { MAX_UPLOAD } from '@/lib/fileTypes';
import { httpUrl } from '@/lib/fields';
import { isTeachingAdmin } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

const TYPES = ['NOTES', 'WORKSHEET', 'FORMULA_SHEET', 'VIDEO', 'LINK', 'DOCUMENT'] as const;
const createSchema = z.object({
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().max(500),
  type: z.enum(TYPES),
  classId: z.string(),
  subjectId: z.string(),
  externalUrl: httpUrl.or(z.literal('')),
});

const isStaff = (user: User) => isTeachingAdmin(user.role) || user.role === 'TEACHER' || user.role === 'MENTOR';
// A teacher's own uploads are marked in the slug, as resources carry no author.
const ownedBy = (userId: string) => `t-${userId}-`;
const mayChange = (user: User, slug: string) => isTeachingAdmin(user.role) || slug.startsWith(ownedBy(user.id));

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user || (user.role !== 'STUDENT' && !isStaff(user))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    let where: Prisma.ResourceWhereInput = {};
    let liveWhere: Prisma.LiveSessionWhereInput = isTeachingAdmin(user.role) ? {} : { instructor: { userId: user.id } };
    if (user.role === 'STUDENT') {
      const [profile, enrolled] = await Promise.all([
        prisma.studentProfile.findUnique({ where: { userId: user.id }, select: { classId: true } }),
        prisma.enrolment.findMany({ where: { userId: user.id }, select: { courseId: true } }),
      ]);
      where = { isPublished: true, OR: [{ classId: null }, ...(profile?.classId ? [{ classId: profile.classId }] : [])] };
      liveWhere = { OR: [{ courseId: null }, { courseId: { in: enrolled.map((e) => e.courseId) } }] };
    }

    const [resources, recordings, classes, subjects] = await Promise.all([
      prisma.resource.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300, include: { class: { select: { name: true } }, subject: { select: { name: true } } } }),
      prisma.liveSession.findMany({ where: { AND: [liveWhere], recordingUrl: { not: null } }, orderBy: { startTime: 'desc' }, take: 50, select: { id: true, title: true, startTime: true, recordingUrl: true } }),
      isStaff(user) ? prisma.class.findMany({ select: { id: true, name: true }, orderBy: { number: 'asc' } }) : [],
      isStaff(user) ? prisma.subject.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }) : [],
    ]);
    return NextResponse.json({
      resources: resources.map((r) => ({
        id: r.id, title: r.title, description: r.description, type: r.type, url: r.fileUrl ?? r.externalUrl, isPublished: r.isPublished,
        className: r.class?.name ?? null, subject: r.subject?.name ?? null, canChange: isStaff(user) && mayChange(user, r.slug),
      })),
      recordings, classes, subjects, canAdd: isStaff(user),
    });
  } catch (error) {
    return apiError(error, 'Failed to load the library');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || !isStaff(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    if (Number(request.headers.get('content-length')) > MAX_UPLOAD + 100_000) return NextResponse.json({ error: 'The file must be 3 MB or smaller.' }, { status: 413 });
    const form = await request.formData().catch(() => null);
    if (!form) return NextResponse.json({ error: 'Invalid form' }, { status: 400 });
    const text = (name: string) => String(form.get(name) ?? '');
    const parsed = createSchema.safeParse({ title: text('title'), description: text('description'), type: text('type'), classId: text('classId'), subjectId: text('subjectId'), externalUrl: text('externalUrl') });
    if (!parsed.success) return NextResponse.json({ error: 'Enter a title, and a valid link if you give one' }, { status: 400 });

    const file = form.get('file');
    const upload = file instanceof File && file.size > 0 ? await saveUpload(file, `resource-${user.id}`) : null;
    const { title, description, type, classId, subjectId, externalUrl } = parsed.data;
    if (!upload && !externalUrl) return NextResponse.json({ error: 'Attach a file or give a link' }, { status: 400 });

    const resource = await prisma.resource.create({
      data: {
        title, type, slug: ownedBy(user.id) + randomUUID(), description: description || null,
        classId: classId || null, subjectId: subjectId || null,
        fileUrl: upload ? `/api/files/${upload.id}` : null, externalUrl: externalUrl || null,
        // Not free: the public resources list must not show class material.
        isPublished: true, isFree: false,
      },
      select: { id: true },
    });
    await recordAudit({ request, userId: user.id, userRole: user.role, action: 'ADD_RESOURCE', entity: 'Resource', entityId: resource.id, next: { title } });
    return NextResponse.json({ resource }, { status: 201 });
  } catch (error) {
    if (error instanceof TypeError) return NextResponse.json({ error: error.message }, { status: 400 });
    return apiError(error, 'Failed to add the material');
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || !isStaff(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const body = await readBody(request);
    const resource = await prisma.resource.findUnique({ where: { id: String(body.id ?? '') } });
    if (!resource || !mayChange(user, resource.slug)) return NextResponse.json({ error: 'Material not found' }, { status: 404 });

    if (body.remove === true) {
      await prisma.resource.delete({ where: { id: resource.id } });
      if (resource.fileUrl?.startsWith('/api/files/')) await prisma.uploadedAsset.deleteMany({ where: { id: resource.fileUrl.slice('/api/files/'.length), filename: { startsWith: 'resource-' } } });
    } else {
      await prisma.resource.update({ where: { id: resource.id }, data: { isPublished: Boolean(body.isPublished) } });
    }
    await recordAudit({ request, userId: user.id, userRole: user.role, action: body.remove === true ? 'DELETE_RESOURCE' : 'UPDATE_RESOURCE', entity: 'Resource', entityId: resource.id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to update the material');
  }
}
