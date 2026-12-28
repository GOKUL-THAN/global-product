import { NextRequest, NextResponse } from 'next/server';
import { check, checkAction, dataError, subjectActions, subjectUpdate } from '@/lib/adminSchemas';
import { readBody } from '@/lib/apiAuth';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('subjects:write');

    const [subjects, boards] = await Promise.all([
      prisma.subject.findMany({
        orderBy: { sortOrder: 'asc' },
        include: {
          chapters: {
            orderBy: { number: 'asc' },
            include: { topics: { orderBy: { number: 'asc' } } },
          },
          _count: { select: { courses: true, questions: true } },
        },
      }),
      prisma.board.findMany({ orderBy: { sortOrder: 'asc' } }),
    ]);

    return NextResponse.json({ subjects, boards });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load subjects' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requirePermission('subjects:write');
    const body = await readBody(request);
    const invalid = checkAction(subjectActions, body).error;
    if (invalid) return invalid;

    if (body?.action === 'CREATE_SUBJECT') {
      const slug = (body.slug || body.name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const count = await prisma.subject.count();
      const subject = await prisma.subject.create({
        data: {
          name: body.name,
          slug,
          description: body.description || null,
          color: body.color || '#2563eb',
          isActive: body.isActive ?? true,
          sortOrder: count + 1,
        },
      });
      return NextResponse.json({ subject }, { status: 201 });
    }

    if (body?.action === 'CREATE_CHAPTER') {
      const count = await prisma.chapter.count({ where: { subjectId: body.subjectId } });
      const number = Number(body.number || count + 1);
      const slug = `${number}-${(body.name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')}`;
      const chapter = await prisma.chapter.create({
        data: {
          subjectId: body.subjectId,
          name: body.name,
          slug,
          number,
          description: body.description || null,
        },
      });
      return NextResponse.json({ chapter }, { status: 201 });
    }

    if (body?.action === 'CREATE_TOPIC') {
      const count = await prisma.topic.count({ where: { chapterId: body.chapterId } });
      const number = Number(body.number || count + 1);
      const slug = `${number}-${(body.name || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')}`;
      const topic = await prisma.topic.create({
        data: {
          chapterId: body.chapterId,
          name: body.name,
          slug,
          number,
          description: body.description || null,
        },
      });
      return NextResponse.json({ topic }, { status: 201 });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to create academic item' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requirePermission('subjects:write');
    const body = await readBody(request);
    const invalid = check(subjectUpdate, body).error;
    if (invalid) return invalid;

    const updated = await prisma.subject.update({
      where: { id: body.id },
      data: {
        ...(body.name ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
      },
    });
    return NextResponse.json({ subject: updated });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to update subject' }, { status: 500 });
  }
}
