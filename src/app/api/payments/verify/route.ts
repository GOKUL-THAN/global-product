import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { verifyRazorpaySignature } from '@/lib/payments';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const verifySchema = z.object({
  orderId: z.string().min(1),
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await readBody(request);
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payment verification payload' }, { status: 400 });
    }

    const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;

    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order || order.userId !== user.id) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    if (order.providerRef !== razorpay_order_id) {
      return NextResponse.json({ error: 'Order reference mismatch' }, { status: 400 });
    }

    // A settled order is final: replaying the request must not fail, re-open or re-announce it.
    if (order.status === 'PAID') return NextResponse.json({ verified: true, orderId: order.id });
    if (order.status === 'REFUNDED') {
      return NextResponse.json({ error: 'This order has been refunded' }, { status: 409 });
    }

    const valid = verifyRazorpaySignature({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (!valid) {
      await prisma.order.update({
        where: { id: order.id },
        data: { status: 'FAILED' },
      });
      return NextResponse.json({ error: 'Payment signature verification failed' }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      let enrolmentId = order.enrolmentId;
      if (order.courseId && !enrolmentId) {
        const enrolment = await tx.enrolment.upsert({
          where: { userId_courseId: { userId: order.userId, courseId: order.courseId } },
          create: { userId: order.userId, courseId: order.courseId, status: 'ACTIVE', progress: 0 },
          update: { status: 'ACTIVE' },
        });
        enrolmentId = enrolment.id;
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'PAID',
          paymentId: razorpay_payment_id,
          paidAt: new Date(),
          enrolmentId,
        },
      });

      await tx.feeInvoice.updateMany({
        where: { orderId: order.id },
        data: {
          status: 'PAID',
          paidPaise: order.amount,
          paidAt: new Date(),
          receiptNo: `RCPT-${order.orderNo.slice(-8).toUpperCase()}`,
        },
      });
    });

    await createNotification({
      userId: user.id,
      title: 'Payment Confirmed',
      message: `Payment received for order ${order.orderNo}. Your course access is now active.`,
      type: 'PAYMENT',
      category: 'PAYMENT',
      link: '/student/courses',
    });

    return NextResponse.json({ verified: true, orderId: order.id });
  } catch (error) {
    console.error('Payment verify error:', error);
    return NextResponse.json({ error: 'Payment verification failed' }, { status: 500 });
  }
}
