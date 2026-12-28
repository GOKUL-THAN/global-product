import { NextRequest, NextResponse } from 'next/server';
import { check, dataError, examCreate, examUpdate } from '@/lib/adminSchemas';
import { readBody } from '@/lib/apiAuth';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('exams:write');
    const exams = await prisma.examCatalogue.findMany({
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
    });
    return NextResponse.json({ exams });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to fetch exams' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requirePermission('exams:write');
    const body = await readBody(request);
    const invalid = check(examCreate, body).error;
    if (invalid) return invalid;

    const slug = (body.slug || body.shortName || body.name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    const exam = await prisma.examCatalogue.create({
      data: {
        name: body.name,
        shortName: body.shortName,
        slug,
        category: body.category || 'ENGINEERING',
        conductingAuth: body.conductingAuth || null,
        officialWebsite: body.officialWebsite || null,
        notificationLink: body.notificationLink || null,
        description: body.description || null,
        eligibility: body.eligibility || null,
        examPattern: body.examPattern || null,
        syllabus: body.syllabus || null,
        academicYear: body.academicYear || '2026-27',
        status: body.status || 'UPCOMING',
        feeInfo: body.feeInfo || null,
        prepRoadmap: body.prepRoadmap || null,
        counselingInfo: body.counselingInfo || null,
        negativeMarkingInfo: body.negativeMarkingInfo || null,
        reviewedBy: `${admin.firstName} ${admin.lastName}`,
        lastVerified: body.verifyNow ? new Date() : null,
        sourceLinks: Array.isArray(body.sourceLinks)
          ? body.sourceLinks
          : body.officialWebsite
          ? [body.officialWebsite]
          : [],
        isActive: body.isActive ?? true,
      },
    });

    await prisma.auditLog
      .create({
        data: {
          userId: admin.id,
          action: 'CREATE_EXAM_CATALOGUE',
          entity: 'ExamCatalogue',
          entityId: exam.id,
          metadata: { shortName: exam.shortName },
        },
      })
      .catch(() => {});

    return NextResponse.json({ exam }, { status: 201 });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to create exam entry' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requirePermission('exams:write');
    const body = await readBody(request);
    const invalid = check(examUpdate, body).error;
    if (invalid) return invalid;

    const exam = await prisma.examCatalogue.update({
      where: { id: body.id },
      data: {
        ...(body.name ? { name: body.name } : {}),
        ...(body.status ? { status: body.status } : {}),
        ...(body.academicYear !== undefined ? { academicYear: body.academicYear } : {}),
        ...(body.officialWebsite !== undefined ? { officialWebsite: body.officialWebsite } : {}),
        ...(body.conductingAuth !== undefined ? { conductingAuth: body.conductingAuth } : {}),
        ...(body.examDate !== undefined ? { examDate: body.examDate ? new Date(body.examDate) : null } : {}),
        ...(body.applicationClose !== undefined
          ? { applicationClose: body.applicationClose ? new Date(body.applicationClose) : null }
          : {}),
        ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
        ...(body.verifyNow
          ? {
              lastVerified: new Date(),
              reviewedBy: `${admin.firstName} ${admin.lastName}`,
            }
          : {}),
      },
    });

    await prisma.auditLog
      .create({
        data: {
          userId: admin.id,
          action: 'UPDATE_EXAM_CATALOGUE',
          entity: 'ExamCatalogue',
          entityId: exam.id,
          metadata: { status: exam.status, verifyNow: Boolean(body.verifyNow) },
        },
      })
      .catch(() => {});

    return NextResponse.json({ exam });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to update exam entry' }, { status: 500 });
  }
}
