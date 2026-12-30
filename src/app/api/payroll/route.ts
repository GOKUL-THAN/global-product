import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { todayIST } from '@/lib/dates';
import type { Payslip } from '@/lib/deskTypes';
import { createNotification } from '@/lib/notifications';
import { hasPermission } from '@/lib/rbac';
import { addRecord, listRecords, removeRecord } from '@/lib/store';
import { allow, fullName, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const money = z.number().min(0).max(10_000_000);
const schema = z.union([
  z.object({ action: z.literal('ADD'), userId: z.string().min(1), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), basic: money, allowance: money, deduction: money, note: z.string().trim().max(300) }),
  z.object({ action: z.literal('DELETE'), id: z.string().min(1) }),
]);

export async function GET() {
  try {
    const user = await signedIn();
    const manage = hasPermission(user.role, 'refunds:approve');
    // Everyone else sees only their own payslips.
    const slips = (await listRecords<Payslip>('pay', manage ? '' : `${user.id}.`)).sort((a, b) => b.month.localeCompare(a.month) || a.name.localeCompare(b.name)).slice(0, 600);
    const staff = manage
      ? (await prisma.user.findMany({ where: { status: 'ACTIVE', role: { notIn: ['STUDENT', 'PARENT'] } }, orderBy: { firstName: 'asc' }, select: { id: true, firstName: true, lastName: true } })).map((s) => ({ id: s.id, name: fullName(s) }))
      : [];
    return NextResponse.json({ manage, slips, staff });
  } catch (error) {
    return apiError(error, 'Failed to load payslips');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    allow(hasPermission(user.role, 'refunds:approve'));
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Choose a person, a month and the amounts' }, { status: 400 });
    const data = parsed.data;

    if (data.action === 'DELETE') await removeRecord('pay', data.id);
    else {
      const person = await prisma.user.findFirst({ where: { id: data.userId, role: { notIn: ['STUDENT', 'PARENT'] } }, select: { id: true, firstName: true, lastName: true } });
      if (!person) return NextResponse.json({ error: 'Staff member not found' }, { status: 404 });
      const [basicPaise, allowancePaise, deductionPaise] = [data.basic, data.allowance, data.deduction].map((n) => Math.round(n * 100));
      const netPaise = basicPaise + allowancePaise - deductionPaise;
      if (netPaise < 0) return NextResponse.json({ error: 'Deductions are more than the pay' }, { status: 400 });
      const id = `${person.id}.${data.month}`;
      const added = await addRecord('pay', id, { id, userId: person.id, name: fullName(person), month: data.month, basicPaise, allowancePaise, deductionPaise, netPaise, note: data.note, paidOn: todayIST() });
      if (!added) return NextResponse.json({ error: 'A payslip for that month already exists' }, { status: 409 });
      await createNotification({ userId: person.id, title: 'Payslip ready', message: `Your payslip for ${data.month} is available.`, category: 'PAYMENT', link: '/teacher/payslips' });
    }
    await recordAudit({ request, userId: user.id, userRole: user.role, action: `PAYROLL_${data.action}`, entity: 'Payslip' });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to save');
  }
}
