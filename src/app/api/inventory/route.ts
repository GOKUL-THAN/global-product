import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { todayIST } from '@/lib/dates';
import { ITEM_KINDS, type Item, type Loan } from '@/lib/deskTypes';
import { createNotification } from '@/lib/notifications';
import { hasPermission } from '@/lib/rbac';
import { addRecord, getRecord, listRecords, newId, putRecord, removeRecord } from '@/lib/store';
import { allow, fullName, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const schema = z.union([
  z.object({ action: z.literal('ADD_ITEM'), name: z.string().trim().min(2).max(150), kind: z.enum(ITEM_KINDS as [string, ...string[]]), total: z.number().int().min(1).max(10000) }),
  z.object({ action: z.literal('DELETE_ITEM'), id: z.string().min(1) }),
  z.object({ action: z.literal('ISSUE'), itemId: z.string().min(1), userId: z.string().min(1), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ action: z.literal('RETURN'), id: z.string().min(1) }),
]);

export async function GET() {
  try {
    const user = await signedIn();
    const manage = hasPermission(user.role, 'tuitions:manage');
    const loans = (await listRecords<Loan>('loan')).filter((l) => manage || l.userId === user.id)
      .sort((a, b) => Number(Boolean(a.returned)) - Number(Boolean(b.returned)) || a.due.localeCompare(b.due)).slice(0, 500);
    const [items, people] = manage
      ? await Promise.all([
        listRecords<Item>('item'),
        prisma.user.findMany({ where: { status: 'ACTIVE', role: { in: ['STUDENT', 'TEACHER', 'MENTOR'] } }, orderBy: { firstName: 'asc' }, select: { id: true, firstName: true, lastName: true, role: true } }),
      ])
      : [[], []];
    return NextResponse.json({
      manage, loans, today: todayIST(),
      items: items.sort((a, b) => a.name.localeCompare(b.name)).map((i) => ({ ...i, out: loans.filter((l) => l.itemId === i.id && !l.returned).length })),
      people: people.map((p) => ({ id: p.id, name: `${fullName(p)} (${p.role.toLowerCase()})` })),
    });
  } catch (error) {
    return apiError(error, 'Failed to load books and items');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    allow(hasPermission(user.role, 'tuitions:manage'));
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Check the details and try again' }, { status: 400 });
    const data = parsed.data;

    if (data.action === 'ADD_ITEM') {
      const id = newId();
      await addRecord('item', id, { id, name: data.name, kind: data.kind, total: data.total });
    } else if (data.action === 'DELETE_ITEM') {
      if ((await listRecords<Loan>('loan')).some((l) => l.itemId === data.id && !l.returned)) return NextResponse.json({ error: 'Some copies are still issued' }, { status: 409 });
      await removeRecord('item', data.id);
    } else if (data.action === 'ISSUE') {
      const [item, person, loans] = await Promise.all([
        getRecord<Item>('item', data.itemId),
        prisma.user.findUnique({ where: { id: data.userId }, select: { id: true, firstName: true, lastName: true, role: true } }),
        listRecords<Loan>('loan'),
      ]);
      if (!item || !person) return NextResponse.json({ error: 'Choose an item and a person' }, { status: 404 });
      if (loans.filter((l) => l.itemId === item.id && !l.returned).length >= item.total) return NextResponse.json({ error: 'No copies are left' }, { status: 409 });
      const id = newId();
      await addRecord('loan', id, { id, itemId: item.id, itemName: item.name, userId: person.id, userName: fullName(person), issued: todayIST(), due: data.due, returned: null });
      const portal = person.role === 'STUDENT' ? 'student' : 'teacher';
      await createNotification({ userId: person.id, title: 'Item issued to you', message: `${item.name} — return by ${data.due}`, link: `/${portal}/books` });
    } else {
      const loan = await getRecord<Loan>('loan', data.id);
      if (!loan) return NextResponse.json({ error: 'Not found' }, { status: 404 });
      await putRecord('loan', loan.id, { ...loan, returned: todayIST() });
    }
    await recordAudit({ request, userId: user.id, userRole: user.role, action: `INVENTORY_${data.action}`, entity: 'Inventory' });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to save');
  }
}
