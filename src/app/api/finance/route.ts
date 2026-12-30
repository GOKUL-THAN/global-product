import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requirePermission } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { todayIST } from '@/lib/dates';
import { EXPENSE_CATEGORIES, monthlyTotals, type Expense } from '@/lib/deskTypes';
import { addRecord, listRecords, newId, removeRecord } from '@/lib/store';
import { fullName } from '@/lib/who';

export const dynamic = 'force-dynamic';

const schema = z.union([
  z.object({ action: z.literal('ADD'), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), category: z.enum(EXPENSE_CATEGORIES as [string, ...string[]]), amount: z.number().positive().max(10_000_000), note: z.string().trim().max(300) }),
  z.object({ action: z.literal('DELETE'), id: z.string().min(1) }),
  z.object({ action: z.literal('REMIND') }),
]);

const overdueWhere = () => ({ status: { in: ['PENDING', 'PARTIAL', 'OVERDUE'] }, dueDate: { lt: new Date() } });
const month = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);

export async function GET() {
  try {
    await requirePermission('payments:read');
    const [expenses, paid, overdue] = await Promise.all([
      listRecords<Expense>('expense'),
      prisma.feeInvoice.findMany({ where: { paidAt: { not: null }, status: { not: 'REFUNDED' } }, select: { paidAt: true, paidPaise: true, amountPaise: true, discountPaise: true } }),
      prisma.feeInvoice.findMany({ where: overdueWhere(), select: { amountPaise: true, discountPaise: true, paidPaise: true } }),
    ]);
    return NextResponse.json({
      expenses: expenses.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 300),
      months: monthlyTotals(
        paid.map((i) => ({ month: month(i.paidAt!), paise: i.paidPaise || i.amountPaise - i.discountPaise })),
        expenses.map((e) => ({ month: e.date.slice(0, 7), paise: e.amountPaise })),
      ).slice(0, 12),
      overdue: { count: overdue.length, paise: overdue.reduce((s, i) => s + i.amountPaise - i.discountPaise - i.paidPaise, 0) },
    });
  } catch (error) {
    return apiError(error, 'Failed to load finance');
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requirePermission('payments:write');
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Enter a date, a category and an amount' }, { status: 400 });
    const data = parsed.data;
    let sent = 0;

    if (data.action === 'ADD') {
      const id = newId();
      await addRecord('expense', id, { id, date: data.date, category: data.category, amountPaise: Math.round(data.amount * 100), note: data.note, by: fullName(admin) });
    } else if (data.action === 'DELETE') {
      await removeRecord('expense', data.id);
    } else {
      // Once a day, however often the button is pressed.
      if (!(await addRecord('reminder', todayIST(), { by: admin.id }))) return NextResponse.json({ error: 'Reminders were already sent today' }, { status: 409 });
      const invoices = await prisma.feeInvoice.findMany({ where: overdueWhere(), select: { userId: true, studentId: true } });
      const links = await prisma.parentStudent.findMany({ where: { verified: true, studentId: { in: invoices.map((i) => i.studentId).filter((x): x is string => Boolean(x)) } }, select: { parent: { select: { userId: true } } } });
      const owners = await prisma.user.findMany({ where: { id: { in: [...invoices.map((i) => i.userId), ...links.map((l) => l.parent.userId)] }, status: 'ACTIVE' }, select: { id: true, role: true } });
      sent = (await prisma.notification.createMany({ data: owners.map((u) => ({ userId: u.id, title: 'Fee payment is overdue', message: 'Please check your fees page. Ignore this if you have already paid.', type: 'PAYMENT', link: u.role === 'PARENT' ? '/parent/fees' : '/student/fees' })) })).count;
    }
    await recordAudit({ request, userId: admin.id, userRole: admin.role, action: `FINANCE_${data.action}`, entity: 'Finance' });
    return NextResponse.json({ ok: true, sent });
  } catch (error) {
    return apiError(error, 'Failed to save');
  }
}
