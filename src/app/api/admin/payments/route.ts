import { NextRequest, NextResponse } from 'next/server';
import { check, checkAction, dataError, invoiceCreate, paymentActions } from '@/lib/adminSchemas';
import { readBody } from '@/lib/apiAuth';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requirePermission('payments:read');

    const [orders, invoices, refunds, users] = await Promise.all([
      prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          user: { select: { firstName: true, lastName: true, email: true } },
          enrolment: { include: { course: { select: { title: true } } } },
        },
      }),
      prisma.feeInvoice.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      }),
      prisma.refundRequest.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          user: { select: { firstName: true, lastName: true, email: true } },
          invoice: { select: { invoiceNo: true, description: true } },
        },
      }),
      prisma.user.findMany({
        where: { role: 'STUDENT', status: 'ACTIVE' },
        select: { id: true, firstName: true, lastName: true, email: true },
        orderBy: { firstName: 'asc' },
        take: 100,
      }),
    ]);

    return NextResponse.json({ orders, invoices, refunds, students: users });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load financial records' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requirePermission('payments:write');
    const body = await readBody(request);
    const invalid = check(invoiceCreate, body).error;
    if (invalid) return invalid;

    const amountPaise = Math.max(0, Math.round(Number(body.amountInr || 0) * 100));
    const discountPaise = Math.max(0, Math.round(Number(body.discountInr || 0) * 100));
    const paidPaise = Math.max(0, Math.round(Number(body.paidInr || 0) * 100));
    const netAmount = Math.max(0, amountPaise - discountPaise);

    const status =
      paidPaise >= netAmount && netAmount > 0
        ? 'PAID'
        : paidPaise > 0
        ? 'PARTIAL'
        : 'PENDING';

    const studentProfile = await prisma.studentProfile.findUnique({
      where: { userId: body.userId },
      select: { id: true },
    });

    const payer = await prisma.user.findUnique({ where: { id: body.userId }, select: { role: true } });
    if (payer?.role !== 'STUDENT') return NextResponse.json({ error: 'Choose a student account.' }, { status: 400 });

    const invoice = await prisma.feeInvoice.create({
      data: {
        userId: body.userId,
        studentId: studentProfile?.id ?? null,
        description: body.description || 'Tuition / Course Fee',
        amountPaise,
        discountPaise,
        scholarshipName: body.scholarshipName || null,
        paidPaise,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
        status,
        paidAt: status === 'PAID' ? new Date() : null,
        receiptNo: status === 'PAID' ? `RCPT-${Date.now().toString().slice(-6)}` : null,
      },
    });

    await prisma.auditLog
      .create({
        data: {
          userId: admin.id,
          action: 'CREATE_FEE_INVOICE',
          entity: 'FeeInvoice',
          entityId: invoice.id,
          metadata: { amountPaise, discountPaise, paidPaise, status },
        },
      })
      .catch(() => {});

    await createNotification({
      userId: body.userId,
      title: status === 'PAID' ? 'Fee Receipt Issued' : 'Fee Invoice Created',
      message: `${invoice.description} — ₹${(netAmount / 100).toLocaleString('en-IN')} (${status}).`,
      type: 'PAYMENT',
      category: 'PAYMENT',
      link: '/student/fees',
    });

    return NextResponse.json({ invoice }, { status: 201 });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to create fee invoice' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requirePermission('payments:write');
    const body = await readBody(request);
    const invalid = checkAction(paymentActions, body).error;
    if (invalid) return invalid;

    if (body?.action === 'MARK_INVOICE_PAID') {
      const existing = await prisma.feeInvoice.findUnique({ where: { id: body.invoiceId } });
      if (!existing) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

      const net = Math.max(0, existing.amountPaise - existing.discountPaise);
      const updated = await prisma.feeInvoice.update({
        where: { id: existing.id },
        data: {
          paidPaise: net,
          status: 'PAID',
          paidAt: new Date(),
          receiptNo: existing.receiptNo || `RCPT-${existing.invoiceNo.slice(-6).toUpperCase()}`,
        },
      });

      await prisma.auditLog
        .create({
          data: { userId: admin.id, action: 'MARK_INVOICE_PAID', entity: 'FeeInvoice', entityId: updated.id },
        })
        .catch(() => {});

      return NextResponse.json({ invoice: updated });
    }

    if (body?.action === 'REVIEW_REFUND') {
      await requirePermission('refunds:approve');
      const refund = await prisma.refundRequest.update({
        where: { id: body.refundId },
        data: {
          status: body.status,
          reviewedById: admin.id,
          adminNotes: body.adminNotes || null,
        },
      });

      if (body.status === 'PROCESSED' && refund.invoiceId) {
        await prisma.feeInvoice.update({
          where: { id: refund.invoiceId },
          data: { status: 'REFUNDED' },
        });
      }

      await prisma.auditLog
        .create({
          data: {
            userId: admin.id,
            action: 'REVIEW_REFUND',
            entity: 'RefundRequest',
            entityId: refund.id,
            metadata: { status: body.status },
          },
        })
        .catch(() => {});

      await createNotification({
        userId: refund.userId,
        title: `Refund Request ${body.status}`,
        message: body.adminNotes || `Your refund request status is now ${body.status}.`,
        type: 'PAYMENT',
        category: 'PAYMENT',
        link: '/student/fees',
      });

      return NextResponse.json({ refund });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch (err) {
    const known = dataError(err);
    if (known) return known;
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to update financial record' }, { status: 500 });
  }
}
