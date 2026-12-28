import { NextRequest, NextResponse } from 'next/server';
import { check, dataError, questionUpdate } from '@/lib/adminSchemas';
import { readBody } from '@/lib/apiAuth';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requirePermission('questions:write');
    const { id } = await params;
    const body = await readBody(request);
    const invalid = check(questionUpdate, body).error;
    if (invalid) return invalid;

    const updated = await prisma.question.update({
      where: { id },
      data: {
        ...(body.isPublished !== undefined ? { isPublished: Boolean(body.isPublished) } : {}),
        ...(body.isReviewed !== undefined ? { isReviewed: Boolean(body.isReviewed) } : {}),
        ...(body.difficulty ? { difficulty: body.difficulty } : {}),
        ...(body.explanation !== undefined ? { explanation: body.explanation } : {}),
      },
    });

    await prisma.auditLog
      .create({
        data: {
          userId: admin.id,
          action: 'UPDATE_QUESTION',
          entity: 'Question',
          entityId: id,
          metadata: { isPublished: updated.isPublished, isReviewed: updated.isReviewed },
        },
      })
      .catch(() => {});

    return NextResponse.json({ question: updated });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to update question' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission('questions:publish');
    const { id } = await params;
    await prisma.question.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to delete question' }, { status: 500 });
  }
}
