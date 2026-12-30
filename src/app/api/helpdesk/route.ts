import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import { TICKET_CATEGORIES, type Ticket } from '@/lib/deskTypes';
import { createNotification } from '@/lib/notifications';
import { hasPermission } from '@/lib/rbac';
import { checkRateLimit } from '@/lib/rateLimit';
import { addRecord, getRecord, listRecords, newId, putRecord } from '@/lib/store';
import { allow, fullName, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const schema = z.union([
  z.object({ action: z.literal('CREATE'), category: z.enum(TICKET_CATEGORIES as [string, ...string[]]), subject: z.string().trim().min(3).max(150), body: z.string().trim().min(3).max(3000) }),
  z.object({ action: z.literal('REPLY'), id: z.string().min(1), body: z.string().trim().min(2).max(3000) }),
  z.object({ action: z.literal('CLOSE'), id: z.string().min(1) }),
]);

export async function GET() {
  try {
    const user = await signedIn();
    const staff = hasPermission(user.role, 'monitoring:read');
    const tickets = (await listRecords<Ticket>('ticket')).filter((t) => staff || t.userId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return NextResponse.json({ tickets, staff });
  } catch (error) {
    return apiError(error, 'Failed to load the help desk');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    if (!checkRateLimit(`ticket:${user.id}`, 15, 10 * 60 * 1000).allowed) return NextResponse.json({ error: 'Too many messages. Please wait a few minutes.' }, { status: 429 });
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Enter a subject and describe the problem' }, { status: 400 });
    const data = parsed.data;
    const staff = hasPermission(user.role, 'monitoring:read');
    const at = new Date().toISOString();

    if (data.action === 'CREATE') {
      const id = newId();
      await addRecord('ticket', id, { id, userId: user.id, userName: fullName(user), role: user.role, category: data.category, subject: data.subject, status: 'OPEN', createdAt: at, messages: [{ name: fullName(user), staff: false, body: data.body, at }] });
      return NextResponse.json({ ok: true }, { status: 201 });
    }

    const ticket = await getRecord<Ticket>('ticket', data.id);
    allow(Boolean(ticket) && (staff || ticket!.userId === user.id));
    const own = ticket!.userId === user.id;
    if (data.action === 'CLOSE') ticket!.status = 'CLOSED';
    else {
      ticket!.messages.push({ name: fullName(user), staff: !own, body: data.body, at });
      ticket!.status = own ? 'OPEN' : 'ANSWERED';
    }
    await putRecord('ticket', ticket!.id, ticket!);
    if (!own) {
      const portal = ticket!.role === 'MENTOR' ? 'teacher' : ticket!.role.toLowerCase();
      await createNotification({ userId: ticket!.userId, title: data.action === 'CLOSE' ? 'Help request closed' : 'Reply to your help request', message: ticket!.subject, link: `/${portal}/helpdesk` });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to save');
  }
}
