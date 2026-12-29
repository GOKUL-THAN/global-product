import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { apiError, readJson } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

const replySchema = z.object({
  receiverId: z.string().min(1),
  subject: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(5000),
});

const person = { select: { id: true, firstName: true, lastName: true, role: true } };

export async function GET() {
  try {
    const user = await requirePermission('teacher:portal');
    const messages = await prisma.directMessage.findMany({
      where: { OR: [{ senderId: user.id }, { receiverId: user.id }] },
      include: { sender: person, receiver: person },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    await prisma.directMessage.updateMany({ where: { receiverId: user.id, isRead: false }, data: { isRead: true } });
    return NextResponse.json({ messages, userId: user.id });
  } catch (error) {
    return apiError(error, 'Failed to load messages');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requirePermission('teacher:portal');
    const parsed = replySchema.safeParse(await readJson(request));
    if (!parsed.success) return NextResponse.json({ error: 'Enter a subject and a message' }, { status: 400 });

    // Staff reply to people who have written to them; this is not an open mailer.
    const earlier = await prisma.directMessage.findFirst({
      where: { senderId: parsed.data.receiverId, receiverId: user.id },
      select: { sender: { select: { role: true } } },
    });
    if (!earlier) return NextResponse.json({ error: 'You can only reply to people who have messaged you' }, { status: 403 });

    const message = await prisma.directMessage.create({
      data: { senderId: user.id, ...parsed.data },
    });
    await createNotification({
      userId: parsed.data.receiverId,
      title: `New Message: ${parsed.data.subject}`,
      message: `${user.firstName} ${user.lastName} sent you a message.`,
      type: 'INFO',
      category: 'ACADEMIC',
      link: earlier.sender.role === 'PARENT' ? '/parent/settings' : earlier.sender.role === 'STUDENT' ? '/student/messages' : undefined,
    });
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to send reply');
  }
}
