import prisma from './db';
import { getClientIp } from './rateLimit';
import type { Prisma } from '@prisma/client';

export type AuditStatus = 'SUCCESS' | 'FAILURE' | 'DENIED';

export interface AuditInput {
  request?: Request | null;
  userId?: string | null;
  userRole?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  previous?: unknown;
  next?: unknown;
  metadata?: unknown;
  status?: AuditStatus;
}

const SECRET_KEYS = /password|passwordhash|token|secret/i;

/** Remove anything that must never be written to the log. */
export function redactForAudit<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => redactForAudit(v)) as unknown as T;
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEYS.test(k) ? '[redacted]' : redactForAudit(v);
    }
    return out as T;
  }
  return value;
}

export function requestMeta(request?: Request | null): { ipAddress: string | null; userAgent: string | null } {
  if (!request) return { ipAddress: null, userAgent: null };
  const ip = getClientIp(request.headers);
  return {
    ipAddress: ip && ip !== 'unknown' ? ip.slice(0, 64) : null,
    userAgent: request.headers.get('user-agent')?.slice(0, 500) ?? null,
  };
}

const toJson = (v: unknown): Prisma.InputJsonValue | undefined =>
  v === undefined || v === null ? undefined : (redactForAudit(v) as Prisma.InputJsonValue);

/** Write an audit record. Never throws: auditing must not break the action being audited. */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    const meta = requestMeta(input.request);
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        userRole: input.userRole ?? null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        previousValue: toJson(input.previous),
        newValue: toJson(input.next),
        metadata: toJson(input.metadata),
        status: input.status ?? 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });
  } catch (error) {
    console.error('Audit log write failed:', error instanceof Error ? error.message : error);
  }
}

/** Notify every active Super Admin (and optionally Academic Admins) in-app. Never throws. */
export async function notifyAdmins(params: {
  title: string;
  message: string;
  type?: string;
  link?: string;
  includeAcademic?: boolean;
}): Promise<void> {
  try {
    const admins = await prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        role: { in: params.includeAcademic ? ['SUPER_ADMIN', 'ACADEMIC_ADMIN'] : ['SUPER_ADMIN'] },
      },
      select: { id: true },
    });
    if (!admins.length) return;
    await prisma.notification.createMany({
      data: admins.map((a) => ({
        userId: a.id,
        title: params.title.slice(0, 200),
        message: params.message.slice(0, 1000),
        type: params.type ?? 'SYSTEM',
        link: params.link ?? null,
      })),
    });
  } catch (error) {
    console.error('Admin notification failed:', error instanceof Error ? error.message : error);
  }
}
