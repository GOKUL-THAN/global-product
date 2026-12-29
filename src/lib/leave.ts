import { randomUUID } from 'crypto';
import prisma from './db';

/** Absence requests, kept in SiteConfig rows so no database change is needed. */
export interface LeaveRequest {
  id: string;
  studentUserId: string;
  studentName: string;
  requestedById: string;
  requestedByName: string;
  from: string;
  to: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  reviewedByName?: string;
  note?: string;
  createdAt: string;
}

const PREFIX = 'leave.';

export async function listLeave(studentUserIds?: string[]): Promise<LeaveRequest[]> {
  const rows = await prisma.siteConfig.findMany({ where: { key: { startsWith: PREFIX } } });
  const all = rows.map((row) => row.value as unknown as LeaveRequest);
  const allowed = studentUserIds && new Set(studentUserIds);
  return all.filter((r) => !allowed || allowed.has(r.studentUserId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function findLeave(id: string): Promise<LeaveRequest | null> {
  const row = await prisma.siteConfig.findUnique({ where: { key: PREFIX + id } });
  return (row?.value as unknown as LeaveRequest) ?? null;
}

export async function createLeave(input: Omit<LeaveRequest, 'id' | 'status' | 'createdAt'>): Promise<LeaveRequest> {
  const request: LeaveRequest = { ...input, id: randomUUID(), status: 'PENDING', createdAt: new Date().toISOString() };
  await prisma.siteConfig.create({ data: { key: PREFIX + request.id, value: request as never } });
  return request;
}

export async function saveLeave(request: LeaveRequest): Promise<void> {
  await prisma.siteConfig.update({ where: { key: PREFIX + request.id }, data: { value: request as never } });
}

/** Why a pair of YYYY-MM-DD dates cannot be requested, or null if it can. */
export function leaveDateError(from: string, to: string, today: string): string | null {
  if (to < from) return 'The end date is before the start date.';
  if (to < today) return 'Leave cannot be requested for days that have passed.';
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > 30) return 'Ask for 31 days or fewer at a time.';
  return null;
}
