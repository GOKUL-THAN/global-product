import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';
import { checkRateLimit } from '@/lib/rateLimit';
import { studentContactWhere } from '@/lib/studentContacts';

export const dynamic = 'force-dynamic';

const messageSchema = z.object({
  receiverId: z.string().min(1),
  subject: z.string().trim().min(2).max(200),
  body: z.string().trim().min(2).max(5000),
});

const person = { select: { id: true, firstName: true, lastName: true, role: true } };

export async function GET() {
  try {
    const user = await requirePermission('student:portal');
    const [messages, contacts] = await Promise.all([
      prisma.directMessage.findMany({
        where: { OR: [{ senderId: user.id }, { receiverId: user.id }] },
        include: { sender: person, receiver: person },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.user.findMany({ where: studentContactWhere(user.id), ...person, orderBy: { firstName: 'asc' } }),
    ]);
    await prisma.directMessage.updateMany({ where: { receiverId: user.id, isRead: false }, data: { isRead: true } });
    return NextResponse.json({ messages, contacts, userId: user.id });
  } catch (error) {
    return apiError(error, 'Failed to load messages');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requirePermission('student:portal');
    if (!checkRateLimit(`student-message:${user.id}`, 10, 10 * 60 * 1000).allowed) {
      return NextResponse.json({ error: 'Too many messages. Please wait a few minutes.' }, { status: 429 });
    }
    const parsed = messageSchema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Choose a recipient, then enter a subject and a message' }, { status: 400 });

    const receiver = await prisma.user.findFirst({ where: { AND: [{ id: parsed.data.receiverId }, studentContactWhere(user.id)] }, select: { id: true } });
    if (!receiver) return NextResponse.json({ error: 'Choose a recipient from the list' }, { status: 400 });

    const message = await prisma.directMessage.create({ data: { senderId: user.id, ...parsed.data } });
    await createNotification({
      userId: receiver.id,
      title: `New Message: ${parsed.data.subject}`,
      message: `${user.firstName} ${user.lastName} sent you a message.`,
      category: 'ACADEMIC',
      link: '/teacher/messages',
    });
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to send message');
  }
}
