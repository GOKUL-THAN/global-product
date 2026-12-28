import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const refundSchema = z.object({
  invoiceId: z.string().min(1),
  reason: z.string().trim().min(5).max(2000),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const [invoices, refunds] = await Promise.all([
      prisma.feeInvoice.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.refundRequest.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return NextResponse.json({ invoices, refunds });
  } catch {
    return NextResponse.json({ error: 'Failed to load fee records' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await readBody(request);
    const parsed = refundSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Please give a reason of at least 5 characters' }, { status: 400 });
    }

    const invoice = await prisma.feeInvoice.findUnique({ where: { id: parsed.data.invoiceId } });
    if (!invoice || invoice.userId !== user.id) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    if (invoice.status !== 'PAID' || invoice.paidPaise <= 0) {
      return NextResponse.json({ error: 'Only paid invoices can be refunded' }, { status: 400 });
    }
    const open = await prisma.refundRequest.findFirst({
      where: { invoiceId: invoice.id, status: { in: ['REQUESTED', 'APPROVED', 'PROCESSED'] } },
      select: { id: true },
    });
    if (open) {
      return NextResponse.json({ error: 'A refund has already been requested for this invoice' }, { status: 409 });
    }

    const refund = await prisma.refundRequest.create({
      data: {
        userId: user.id,
        invoiceId: invoice.id,
        orderId: invoice.orderId,
        amountPaise: invoice.paidPaise,
        reason: parsed.data.reason,
        status: 'REQUESTED',
      },
    });

    return NextResponse.json({ refund }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Failed to submit refund request' }, { status: 500 });
  }
}
