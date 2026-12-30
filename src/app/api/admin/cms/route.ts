import { NextRequest, NextResponse } from 'next/server';
import { cmsActions, checkAction, dataError } from '@/lib/adminSchemas';
import { readBody } from '@/lib/apiAuth';
import { revalidatePath } from 'next/cache';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { broadcastNotification } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('admin:dashboard');

    const [cmsItems, siteConfigs, activities, institutions] = await Promise.all([
      prisma.cmsContent.findMany({
        include: {
          revisions: { orderBy: { version: 'desc' }, take: 5 },
          author: { select: { firstName: true, lastName: true } },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.siteConfig.findMany({ where: { NOT: [{ key: { startsWith: 'leave.' } }, { key: { startsWith: 'rec.' } }] }, orderBy: { key: 'asc' } }),
      prisma.activity.findMany({
        include: { _count: { select: { registrations: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.institution.findMany({ orderBy: { name: 'asc' } }),
    ]);

    return NextResponse.json({ cmsItems, siteConfigs, activities, institutions });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load CMS data' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await readBody(request);
    const invalid = checkAction(cmsActions, body).error;
    if (invalid) return invalid;
    const action = body?.action as string;

    if (action === 'SAVE_SITE_CONFIG') {
      const admin = await requirePermission('settings:manage');
      const items = Array.isArray(body.configs) ? body.configs : [{ key: body.key, value: body.value }];
      for (const item of items) {
        if (!item?.key) continue;
        await prisma.siteConfig.upsert({
          where: { key: item.key },
          create: { key: item.key, value: item.value },
          update: { value: item.value },
        });
      }
      await prisma.auditLog
        .create({
          data: { userId: admin.id, action: 'UPDATE_SITE_CONFIG', entity: 'SiteConfig' },
        })
        .catch(() => {});
      return NextResponse.json({ saved: true });
    }

    if (action === 'UPSERT_CMS') {
      const admin = await requirePermission('cms:manage');
      const existing = await prisma.cmsContent.findUnique({ where: { slug: body.slug } });
      if (existing) {
        const revCount = await prisma.contentRevision.count({ where: { cmsContentId: existing.id } });
        await prisma.contentRevision.create({
          data: {
            cmsContentId: existing.id,
            version: revCount + 1,
            content: existing.content as never,
            editedById: admin.id,
            summary: body.summary || 'Updated via Admin CMS',
          },
        });
        const updated = await prisma.cmsContent.update({
          where: { id: existing.id },
          data: {
            title: body.title,
            sectionKey: body.sectionKey,
            content: body.content,
            status: body.status || 'PUBLISHED',
            publishedAt: body.status === 'DRAFT' ? null : new Date(),
            authorId: admin.id,
          },
        });
        revalidatePath('/'); // home page shows the announcement
        return NextResponse.json({ cms: updated });
      }
      const created = await prisma.cmsContent.create({
        data: {
          slug: body.slug,
          sectionKey: body.sectionKey,
          title: body.title,
          content: body.content,
          status: body.status || 'PUBLISHED',
          publishedAt: body.status === 'DRAFT' ? null : new Date(),
          authorId: admin.id,
        },
      });
      revalidatePath('/'); // home page shows the announcement
      return NextResponse.json({ cms: created }, { status: 201 });
    }

    if (action === 'CREATE_ACTIVITY') {
      await requirePermission('activities:manage');
      const slug = (body.slug || body.title || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const activity = await prisma.activity.create({
        data: {
          slug: `${slug}-${Date.now().toString().slice(-4)}`,
          title: body.title,
          category: body.category || 'WORKSHOP',
          description: body.description,
          eligibility: body.eligibility || null,
          scheduleText: body.scheduleText || null,
          location: body.location || 'Perumbakkam Centre / Online',
          coordinator: body.coordinator || null,
          capacity: body.capacity ? Number(body.capacity) : null,
          registrationOpen: body.registrationOpen ?? true,
          isPublished: body.isPublished ?? true,
        },
      });
      return NextResponse.json({ activity }, { status: 201 });
    }

    if (action === 'CREATE_INSTITUTION') {
      await requirePermission('colleges:manage');
      const slug = (body.slug || body.name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const institution = await prisma.institution.create({
        data: {
          name: body.name,
          slug: `${slug}-${Date.now().toString().slice(-4)}`,
          type: body.type || 'ENGINEERING',
          location: body.location || null,
          state: body.state || null,
          officialWebsite: body.officialWebsite || null,
          prospectusLink: body.prospectusLink || null,
          description: body.description || null,
          entranceExams: Array.isArray(body.entranceExams) ? body.entranceExams : [],
          coursesOffered: Array.isArray(body.coursesOffered) ? body.coursesOffered : [],
          academicYear: body.academicYear || '2026-27',
          lastVerified: new Date(),
        },
      });
      return NextResponse.json({ institution }, { status: 201 });
    }

    if (action === 'BROADCAST_NOTIFICATION') {
      const admin = await requirePermission('notifications:send');
      const result = await broadcastNotification({
        role: body.role || 'ALL',
        title: body.title,
        message: body.message,
        type: body.type || 'INFO',
        link: body.link || undefined,
      });
      await prisma.auditLog
        .create({
          data: {
            userId: admin.id,
            action: 'BROADCAST_NOTIFICATION',
            entity: 'Notification',
            metadata: { role: body.role || 'ALL', count: result.count },
          },
        })
        .catch(() => {});
      return NextResponse.json(result, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    console.error('Admin CMS POST error:', err);
    return NextResponse.json({ error: 'Operation failed' }, { status: 500 });
  }
}
