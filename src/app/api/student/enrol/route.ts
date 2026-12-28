import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { createRazorpayOrder, isRazorpayConfigured } from '@/lib/payments';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const enrolSchema = z.object({
  courseId: z.string().min(1),
});

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });

    if (user.role !== 'STUDENT') {
      return NextResponse.json({ error: 'Only student accounts can enrol in courses.' }, { status: 403 });
    }

    const body = await readBody(request);
    const parsed = enrolSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Course ID is required' }, { status: 400 });
    }

    const course = await prisma.course.findFirst({
      where: { id: parsed.data.courseId, status: 'PUBLISHED' },
    });
    if (!course) {
      return NextResponse.json({ error: 'Published course not found' }, { status: 404 });
    }

    const existing = await prisma.enrolment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId: course.id } },
    });
    if (existing) {
      return NextResponse.json({
        enrolment: existing,
        alreadyEnrolled: true,
        redirectTo: `/student/courses/${course.slug}`,
      });
    }

    const effectivePrice =
      course.isFree || course.price === 0
        ? 0
        : course.discountPrice && course.discountPrice < course.price
        ? course.discountPrice
        : course.price;

    if (effectivePrice === 0) {
      const enrolment = await prisma.enrolment.create({
        data: {
          userId: user.id,
          courseId: course.id,
          status: 'ACTIVE',
          progress: 0,
        },
      });

      await createNotification({
        userId: user.id,
        title: `Enrolled: ${course.title}`,
        message: 'You are now enrolled. Open your course lessons to start learning.',
        type: 'SUCCESS',
        category: 'ACADEMIC',
        link: `/student/courses/${course.slug}`,
      });

      return NextResponse.json(
        {
          enrolment,
          redirectTo: `/student/courses/${course.slug}`,
        },
        { status: 201 }
      );
    }

    // Reuse an unpaid order, so clicking "Enrol" again does not stack up duplicate invoices.
    const pending = await prisma.order.findFirst({
      where: { userId: user.id, courseId: course.id, status: 'PENDING', amount: effectivePrice },
      orderBy: { createdAt: 'desc' },
    });
    if (pending) {
      const pendingInvoice = await prisma.feeInvoice.findFirst({ where: { orderId: pending.id } });
      return NextResponse.json({
        paymentRequired: true,
        razorpayConfigured: isRazorpayConfigured(),
        razorpayKeyId: isRazorpayConfigured() ? process.env.RAZORPAY_KEY_ID : null,
        order: pending,
        invoice: pendingInvoice,
      });
    }

    // Paid course: create Order & FeeInvoice on server, never auto-activate without payment verification
    const order = await prisma.order.create({
      data: {
        userId: user.id,
        courseId: course.id,
        amount: effectivePrice,
        currency: 'INR',
        status: 'CREATED',
      },
    });

    const rpOrder = await createRazorpayOrder({
      amountPaise: effectivePrice,
      receipt: order.orderNo,
      notes: { courseId: course.id, userId: user.id },
    });

    await prisma.order.update({
      where: { id: order.id },
      data: {
        providerId: rpOrder.provider,
        providerRef: rpOrder.id,
        status: 'PENDING',
      },
    });

    const studentProfile = await prisma.studentProfile.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });

    const invoice = await prisma.feeInvoice.create({
      data: {
        userId: user.id,
        studentId: studentProfile?.id ?? null,
        orderId: order.id,
        description: `Course Fee — ${course.title}`,
        amountPaise: effectivePrice,
        status: 'PENDING',
      },
    });

    return NextResponse.json(
      {
        paymentRequired: true,
        razorpayConfigured: isRazorpayConfigured(),
        razorpayKeyId: isRazorpayConfigured() ? process.env.RAZORPAY_KEY_ID : null,
        order: { ...order, providerRef: rpOrder.id, providerId: rpOrder.provider },
        invoice,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Enrol error:', error);
    return NextResponse.json({ error: 'Failed to process enrolment' }, { status: 500 });
  }
}
