import { NextRequest, NextResponse } from 'next/server';
import { apiError, readBody } from '@/lib/apiAuth';
import { csvResponse, toCsv } from '@/lib/csv';
import { todayIST } from '@/lib/dates';
import type { StaffDay } from '@/lib/deskTypes';
import { hasPermission } from '@/lib/rbac';
import { addRecord, getRecord, listRecords, putRecord } from '@/lib/store';
import { allow, fullName, isTeacher, signedIn } from '@/lib/who';

export const dynamic = 'force-dynamic';

const clock = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });

export async function GET(request: NextRequest) {
  try {
    const user = await signedIn();
    const all = hasPermission(user.role, 'monitoring:read');
    allow(all || isTeacher(user));
    const days = (await listRecords<StaffDay>('staff', all ? '' : `${user.id}.`))
      .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)).slice(0, 2000);
    if (request.nextUrl.searchParams.get('format') === 'csv') {
      allow(all);
      return csvResponse(`staff-attendance-${todayIST()}`, toCsv(['Date', 'Name', 'In', 'Out'], days.map((d) => [d.date, d.name, d.in, d.out])));
    }
    const today = days.find((d) => d.userId === user.id && d.date === todayIST()) ?? null;
    return NextResponse.json({ days: days.slice(0, 300), today, canCheckIn: user.role === 'TEACHER' || user.role === 'MENTOR', all });
  } catch (error) {
    return apiError(error, 'Failed to load staff attendance');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await signedIn();
    allow(user.role === 'TEACHER' || user.role === 'MENTOR');
    const { action } = await readBody(request);
    const id = `${user.id}.${todayIST()}`;
    if (action === 'IN') {
      await addRecord('staff', id, { userId: user.id, name: fullName(user), date: todayIST(), in: clock(), out: null });
    } else if (action === 'OUT') {
      const day = await getRecord<StaffDay>('staff', id);
      if (!day) return NextResponse.json({ error: 'Check in first' }, { status: 409 });
      if (!day.out) await putRecord('staff', id, { ...day, out: clock() });
    } else return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to record attendance');
  }
}
