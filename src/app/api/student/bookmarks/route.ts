import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { readBody, queryParam } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const bookmarkSchema = z.object({
  entityType: z.enum(['LESSON', 'RESOURCE', 'QUESTION', 'COURSE']),
  entityId: z.string().min(1),
  note: z.string().max(1000).optional(),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const [bookmarks, errorEntries] = await Promise.all([
      prisma.bookmark.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.errorNotebookEntry.findMany({
        where: { userId: user.id },
        include: {
          question: {
            select: {
              id: true,
              text: true,
              difficulty: true,
              explanation: true,
              subject: { select: { name: true } },
              chapter: { select: { name: true } },
              options: { select: { id: true, text: true, isCorrect: true }, orderBy: { sortOrder: 'asc' } },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    return NextResponse.json({ bookmarks, errorEntries });
  } catch {
    return NextResponse.json({ error: 'Failed to load bookmarks' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await readBody(request);
    if (body?.action === 'RESOLVE_ERROR' && typeof body.errorId === 'string') {
      const entry = await prisma.errorNotebookEntry.findUnique({ where: { id: body.errorId } });
      if (!entry || entry.userId !== user.id) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
      }
      const updated = await prisma.errorNotebookEntry.update({
        where: { id: entry.id },
        data: { resolved: Boolean(body.resolved), note: typeof body.note === 'string' ? body.note.slice(0, 1000) : entry.note },
      });
      return NextResponse.json({ errorEntry: updated });
    }

    const parsed = bookmarkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid bookmark payload' }, { status: 400 });
    }

    const bookmark = await prisma.bookmark.upsert({
      where: {
        userId_entityType_entityId: {
          userId: user.id,
          entityType: parsed.data.entityType,
          entityId: parsed.data.entityId,
        },
      },
      create: {
        userId: user.id,
        entityType: parsed.data.entityType,
        entityId: parsed.data.entityId,
        note: parsed.data.note ?? null,
      },
      update: { note: parsed.data.note ?? null },
    });

    return NextResponse.json({ bookmark }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Failed to save bookmark' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id = queryParam(searchParams, 'id');
    if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

    const existing = await prisma.bookmark.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: 'Bookmark not found' }, { status: 404 });
    }

    await prisma.bookmark.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json({ error: 'Failed to remove bookmark' }, { status: 500 });
  }
}
