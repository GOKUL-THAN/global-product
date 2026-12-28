import { NextRequest, NextResponse } from 'next/server';
import { admissionActions, checkAction, dataError } from '@/lib/adminSchemas';
import { readBody } from '@/lib/apiAuth';
import { requirePermission, hashPassword } from '@/lib/auth';
import crypto from 'crypto';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

export async function GET(request: NextRequest) {
  try {
    const admin = await requirePermission('enquiries:read');

    // Every enquiry is reachable: the list is paged, and search covers all of them.
    const params = request.nextUrl.searchParams;
    const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
    const status = params.get('status');
    const search = params.get('q')?.trim().slice(0, 100);
    const where = {
      ...(status ? { status } : {}),
      ...(search
        ? { OR: ['name', 'phone', 'email', 'interest', 'referenceNo', 'message'].map((field) => ({ [field]: { contains: search, mode: 'insensitive' as const } })) }
        : {}),
    };

    const [enquiries, total, statusCounts, applications, counsellors, courses, batches] = await Promise.all([
      prisma.enquiry.findMany({
        where,
        // The id breaks ties so paging never skips or repeats an enquiry.
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          handler: { select: { id: true, firstName: true, lastName: true } },
          followUps: {
            orderBy: { createdAt: 'desc' },
            include: { author: { select: { firstName: true, lastName: true } } },
          },
        },
      }),
      prisma.enquiry.count({ where }),
      prisma.enquiry.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.admissionApplication.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          role: { in: ['SUPER_ADMIN', 'ACADEMIC_ADMIN', 'ADMISSION_COUNSELLOR', 'MENTOR'] },
        },
        select: { id: true, firstName: true, lastName: true, role: true },
      }),
      prisma.course.findMany({
        where: { status: 'PUBLISHED' },
        select: { id: true, title: true },
        orderBy: { title: 'asc' },
      }),
      prisma.batch.findMany({
        where: { status: { in: ['ACTIVE', 'UPCOMING'] } },
        select: { id: true, name: true, code: true, mode: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const counts = Object.fromEntries(statusCounts.map((row) => [row.status, row._count._all]));

    return NextResponse.json({ enquiries, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), counts, applications, counsellors, courses, batches, userRole: admin.role });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load admissions data' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requirePermission('admissions:manage');
    const body = await readBody(request);
    const invalid = checkAction(admissionActions, body).error;
    if (invalid) return invalid;
    const action = body?.action as string;

    if (action === 'ADD_FOLLOWUP') {
      const followUp = await prisma.enquiryFollowUp.create({
        data: {
          enquiryId: body.enquiryId,
          authorId: admin.id,
          stage: body.stage || 'FOLLOW_UP',
          note: body.note,
          nextFollowUpDate: body.nextFollowUpDate ? new Date(body.nextFollowUpDate) : null,
        },
      });

      await prisma.enquiry.update({
        where: { id: body.enquiryId },
        data: {
          status: body.stage || 'FOLLOW_UP',
          handlerId: admin.id,
        },
      });

      return NextResponse.json({ followUp }, { status: 201 });
    }

    if (action === 'CREATE_APPLICATION') {
      const app = await prisma.admissionApplication.create({
        data: {
          enquiryId: body.enquiryId || null,
          studentName: body.studentName,
          email: String(body.email).toLowerCase().trim(),
          phone: body.phone,
          guardianName: body.guardianName || null,
          guardianPhone: body.guardianPhone || null,
          board: body.board || null,
          classGrade: body.classGrade || null,
          programme: body.programme || 'JEE / NEET / School Tuition',
          learningMode: body.learningMode || 'HYBRID',
          documentsVerified: Boolean(body.documentsVerified),
          status: body.status || 'APPLIED',
          notes: body.notes || null,
        },
      });

      if (body.enquiryId) {
        await prisma.enquiry.update({
          where: { id: body.enquiryId },
          data: { status: 'COUNSELLING', handlerId: admin.id },
        });
      }

      return NextResponse.json({ application: app }, { status: 201 });
    }

    if (action === 'UPDATE_APPLICATION') {
      const app = await prisma.admissionApplication.update({
        where: { id: body.applicationId },
        data: {
          ...(body.status ? { status: body.status } : {}),
          ...(body.documentsVerified !== undefined ? { documentsVerified: Boolean(body.documentsVerified) } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
        },
      });

      if (app.userId) {
        await createNotification({
          userId: app.userId,
          title: `Admission Update: ${app.applicationNo}`,
          message: `Your admission application status is now ${app.status.replace(/_/g, ' ')}.`,
          type: 'INFO',
          category: 'ACADEMIC',
          link: '/student/dashboard',
        });
      }

      await prisma.auditLog
        .create({
          data: {
            userId: admin.id,
            action: 'UPDATE_ADMISSION_APPLICATION',
            entity: 'AdmissionApplication',
            entityId: app.id,
            metadata: { status: app.status },
          },
        })
        .catch(() => {});

      return NextResponse.json({ application: app });
    }

    if (action === 'APPROVE_AND_ENROL') {
      const result = await prisma.$transaction(async (tx) => {
        const app = await tx.admissionApplication.findUnique({ where: { id: body.applicationId } });
        if (!app) throw new Error('NOT_FOUND');

        let user = await tx.user.findUnique({ where: { email: app.email } });
        if (!user) {
          const tempHash = await hashPassword(crypto.randomBytes(16).toString('hex'));
          const parts = app.studentName.trim().split(/\s+/);
          user = await tx.user.create({
            data: {
              email: app.email,
              passwordHash: tempHash,
              firstName: parts[0] || app.studentName,
              lastName: parts.slice(1).join(' ') || 'Student',
              phone: app.phone,
              role: 'STUDENT',
              status: 'ACTIVE',
              emailVerified: true,
            },
          });
          // Marks the account as created by an administrator, which sign-in requires.
          await tx.auditLog.create({
            data: { userId: admin.id, action: 'CREATE_STUDENT_ACCOUNT', entity: 'User', entityId: user.id },
          });
        }

        const sp = await tx.studentProfile.upsert({
          where: { userId: user.id },
          create: {
            userId: user.id,
            stream: app.programme,
            academicYear: '2026-27',
            guardianName: app.guardianName,
            guardianPhone: app.guardianPhone,
          },
          update: {
            stream: app.programme,
          },
        });

        if (body.batchId) {
          const batch = await tx.batch.findUnique({
            where: { id: body.batchId },
            include: { _count: { select: { students: true } } },
          });
          if (!batch) throw new Error('BATCH_NOT_FOUND');
          if (batch._count.students >= batch.capacity) throw new Error('BATCH_FULL');

          await tx.batchStudent.upsert({
            where: { batchId_studentId: { batchId: body.batchId, studentId: sp.id } },
            create: { batchId: body.batchId, studentId: sp.id, status: 'ACTIVE' },
            update: { status: 'ACTIVE' },
          });
        }

        if (body.feeInr && Number(body.feeInr) > 0) {
          await tx.feeInvoice.create({
            data: {
              userId: user.id,
              studentId: sp.id,
              description: `Admission Fee — ${app.programme}`,
              amountPaise: Math.round(Number(body.feeInr) * 100),
              status: 'PENDING',
            },
          });
        }

        const updatedApp = await tx.admissionApplication.update({
          where: { id: app.id },
          data: {
            userId: user.id,
            status: 'ENROLLED',
            documentsVerified: true,
          },
        });

        await tx.auditLog.create({
          data: {
            userId: admin.id,
            action: 'APPROVE_AND_ENROL_ADMISSION',
            entity: 'AdmissionApplication',
            entityId: app.id,
            metadata: { userId: user.id, batchId: body.batchId || null },
          },
        });

        return { application: updatedApp, userId: user.id };
      }, { maxWait: 10000, timeout: 20000 });

      await createNotification({
        userId: result.userId,
        title: `Admission Confirmed: ${result.application.applicationNo}`,
        message: `Your admission for ${result.application.programme} has been approved and enrolled.`,
        type: 'SUCCESS',
        category: 'ACADEMIC',
        link: '/student/dashboard',
      });

      return NextResponse.json(result);
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Application not found' }, { status: 404 });
    }
    if (err instanceof Error && err.message === 'BATCH_NOT_FOUND') {
      return NextResponse.json({ error: 'Selected batch not found' }, { status: 404 });
    }
    if (err instanceof Error && err.message === 'BATCH_FULL') {
      return NextResponse.json({ error: 'Selected batch is at full capacity' }, { status: 409 });
    }
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    console.error('Admin admissions POST error:', err);
    return NextResponse.json({ error: 'Admission action failed' }, { status: 500 });
  }
}
