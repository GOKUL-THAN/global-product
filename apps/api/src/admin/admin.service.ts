import { PRODUCT_PERMISSIONS } from '../common/catalog';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { MailService } from '../common/mail.service';
import { randomToken, sha256 } from '../common/crypto.util';
import type { AuthUser } from '../common/auth.types';
import * as d from './admin.dto';
import { InviteDto } from '../auth/dto';
import { loadEnv } from '../common/env';

@Injectable()
export class AdminService {
  constructor(private prisma: PrismaService, private audit: AuditService, private mail: MailService) {}

  async mailLog(u: AuthUser, q: { page?: number; pageSize?: number }) {
    const page = Number(q.page ?? 1), pageSize = Number(q.pageSize ?? 20), where = { organizationId: u.organizationId };
    const [total, items] = await Promise.all([
      this.prisma.systemEmail.count({ where }),
      this.prisma.systemEmail.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, to: true, subject: true, status: true, attempts: true, lastError: true, createdAt: true, sentAt: true } }),
    ]);
    return { total, page, pageSize, configured: this.mail.delivers, items };
  }
  async retryMail(u: AuthUser, id: string) {
    const r = await this.prisma.systemEmail.updateMany({ where: { id, organizationId: u.organizationId, status: 'FAILED', payload: { not: null } }, data: { status: 'QUEUED', attempts: 0, nextAttemptAt: new Date() } });
    if (!r.count) throw new NotFoundException('No failed message with that id');
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'mail.retry', entity: 'system_email', entityId: id });
    return { queued: true };
  }

  // Every query below is scoped by u.organizationId taken from the verified token (tenant isolation).
  organization(u: AuthUser) { return this.prisma.organization.findUniqueOrThrow({ where: { id: u.organizationId } }); }

  async updateOrganization(u: AuthUser, body: d.UpdateOrgDto) {
    const data: any = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
    if (data.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(data.gstin)) throw new BadRequestException('Invalid GSTIN format');
    if (data.gstin && !data.stateCode) data.stateCode = data.gstin.slice(0, 2);
    // Whoever turns the requirement on must already meet it, so it cannot lock the whole organization out.
    if (data.requireMfa && !(await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { mfaEnabled: true } })).mfaEnabled)
      throw new BadRequestException('Turn on two-factor authentication for your own account first');
    const org = await this.prisma.organization.update({ where: { id: u.organizationId }, data });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'org.updated', entity: 'organization', entityId: org.id, metadata: body });
    return org;
  }

  async listUsers(u: AuthUser, q: d.PageDto) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where: any = { organizationId: u.organizationId };
    if (q.q) where.user = { OR: [{ email: { contains: q.q, mode: 'insensitive' } }, { fullName: { contains: q.q, mode: 'insensitive' } }] };
    const [total, rows] = await Promise.all([
      this.prisma.organizationUser.count({ where }),
      this.prisma.organizationUser.findMany({ where, include: { user: { select: { id: true, email: true, fullName: true, mfaEnabled: true, lastLoginAt: true } } },
        orderBy: { createdAt: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    const ids = rows.map((r) => r.userId);
    const [roles, access] = await Promise.all([
      this.prisma.userRole.findMany({ where: { organizationId: u.organizationId, userId: { in: ids } }, include: { role: { select: { id: true, key: true, name: true } } } }),
      this.prisma.productAccess.findMany({ where: { organizationId: u.organizationId, userId: { in: ids } }, include: { product: { select: { key: true } } } }),
    ]);
    return { total, page, pageSize, items: rows.map((r) => ({
      ...r.user, status: r.status,
      roles: roles.filter((x) => x.userId === r.userId).map((x) => x.role),
      products: access.filter((x) => x.userId === r.userId).map((x) => x.product.key),
    })) };
  }

  async invite(u: AuthUser, b: InviteDto) {
    const role = await this.prisma.role.findFirst({ where: { id: b.roleId, organizationId: u.organizationId } });
    if (!role) throw new BadRequestException('Role not found in this organization');
    const email = b.email.toLowerCase();
    const existing = await this.prisma.organizationUser.findFirst({ where: { organizationId: u.organizationId, user: { email } } });
    if (existing) throw new ConflictException('User is already a member');
    const raw = randomToken();
    const inv = await this.prisma.invitation.create({ data: { organizationId: u.organizationId, email, roleId: role.id, products: b.products, tokenHash: sha256(raw), invitedById: u.id, expiresAt: new Date(Date.now() + 7 * 86400e3) } });
    await this.mail.send({ organizationId: u.organizationId, to: email, subject: 'You are invited to GMT Business Suite', text: `Open ${loadEnv().webOrigin}/accept-invite?token=${raw}\n\nInvitation token: ${raw}` });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'user.invited', entity: 'invitation', entityId: inv.id, metadata: { email, role: role.key } });
    return { id: inv.id, email, expiresAt: inv.expiresAt };
  }
  listInvitations(u: AuthUser) {
    return this.prisma.invitation.findMany({ where: { organizationId: u.organizationId, acceptedAt: null }, select: { id: true, email: true, products: true, expiresAt: true, role: { select: { name: true } } }, orderBy: { createdAt: 'desc' } });
  }

  private async member(u: AuthUser, userId: string) {
    const m = await this.prisma.organizationUser.findUnique({ where: { organizationId_userId: { organizationId: u.organizationId, userId } } });
    if (!m) throw new NotFoundException('User not found in this organization');
    return m;
  }
  private async assertAdminRemains(u: AuthUser, excludingUserId: string) {
    const left = await this.prisma.userRole.count({ where: { organizationId: u.organizationId, role: { key: 'ORG_ADMIN' }, userId: { not: excludingUserId }, user: { memberships: { some: { organizationId: u.organizationId, status: 'ACTIVE' } } } } });
    if (!left) throw new BadRequestException('The organization must keep at least one active Organization Admin');
  }

  async setStatus(u: AuthUser, userId: string, status: 'ACTIVE' | 'SUSPENDED') {
    await this.member(u, userId);
    if (userId === u.id && status === 'SUSPENDED') throw new ForbiddenException('You cannot suspend yourself');
    if (status === 'SUSPENDED') {
      const isAdmin = await this.prisma.userRole.count({ where: { organizationId: u.organizationId, userId, role: { key: 'ORG_ADMIN' } } });
      if (isAdmin) await this.assertAdminRemains(u, userId);
    }
    await this.prisma.organizationUser.update({ where: { organizationId_userId: { organizationId: u.organizationId, userId } }, data: { status } });
    if (status === 'SUSPENDED') await this.prisma.session.updateMany({ where: { userId, organizationId: u.organizationId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `user.${status.toLowerCase()}`, entity: 'user', entityId: userId });
    return { userId, status };
  }

  async setRoles(u: AuthUser, userId: string, roleIds: string[]) {
    await this.member(u, userId);
    const roles = await this.prisma.role.findMany({ where: { id: { in: roleIds }, organizationId: u.organizationId } });
    if (roles.length !== new Set(roleIds).size || !roles.length) throw new BadRequestException('One or more roles are invalid for this organization');
    if (!roles.some((r) => r.key === 'ORG_ADMIN')) {
      const wasAdmin = await this.prisma.userRole.count({ where: { organizationId: u.organizationId, userId, role: { key: 'ORG_ADMIN' } } });
      if (wasAdmin) await this.assertAdminRemains(u, userId);
    }
    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { organizationId: u.organizationId, userId } }),
      this.prisma.userRole.createMany({ data: roles.map((r) => ({ organizationId: u.organizationId, userId, roleId: r.id })) }),
    ]);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'user.roles_changed', entity: 'user', entityId: userId, metadata: { roles: roles.map((r) => r.key) } });
    return { userId, roles: roles.map((r) => ({ id: r.id, key: r.key, name: r.name })) };
  }

  async setProducts(u: AuthUser, userId: string, keys: string[]) {
    await this.member(u, userId);
    const prods = await this.prisma.product.findMany({ where: { key: { in: keys }, subscriptions: { some: { organizationId: u.organizationId, status: 'ACTIVE' } } } });
    if (prods.length !== new Set(keys).size) throw new BadRequestException('Unknown product or product not active for this organization');
    await this.prisma.$transaction([
      this.prisma.productAccess.deleteMany({ where: { organizationId: u.organizationId, userId } }),
      this.prisma.productAccess.createMany({ data: prods.map((p) => ({ organizationId: u.organizationId, userId, productId: p.id })) }),
    ]);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'user.products_changed', entity: 'user', entityId: userId, metadata: { products: keys } });
    return { userId, products: keys };
  }

  async roles(u: AuthUser) {
    const rows = await this.prisma.role.findMany({ where: { organizationId: u.organizationId }, include: { permissions: { include: { permission: { select: { key: true } } } }, _count: { select: { userRoles: true } } }, orderBy: { name: 'asc' } });
    return rows.map((r) => ({ id: r.id, key: r.key, name: r.name, isSystem: r.isSystem, users: r._count.userRoles, permissions: r.permissions.map((p) => p.permission.key).sort() }));
  }
  async createRole(u: AuthUser, b: d.CreateRoleDto) {
    const perms = await this.prisma.permission.findMany({ where: { key: { in: b.permissions } } });
    if (perms.length !== new Set(b.permissions).size) throw new BadRequestException('Unknown permission key');
    // Callers cannot grant permissions they do not hold themselves (no privilege escalation).
    if (!u.isSuperAdmin && b.permissions.some((p) => !u.permissions.has(p))) throw new ForbiddenException('Cannot grant permissions you do not hold');
    const key = `CUSTOM_${b.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
    if (await this.prisma.role.findFirst({ where: { organizationId: u.organizationId, key } })) throw new ConflictException('A role with this name exists');
    const role = await this.prisma.role.create({ data: { organizationId: u.organizationId, key, name: b.name, permissions: { create: perms.map((p) => ({ permissionId: p.id })) } } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'role.created', entity: 'role', entityId: role.id });
    return { id: role.id, key, name: role.name };
  }
  async deleteRole(u: AuthUser, id: string) {
    const role = await this.prisma.role.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem) throw new BadRequestException('System roles cannot be deleted');
    if (await this.prisma.userRole.count({ where: { roleId: id } })) throw new ConflictException('Role is assigned to users');
    await this.prisma.role.delete({ where: { id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'role.deleted', entity: 'role', entityId: id });
    return { deleted: true };
  }

  async products(u: AuthUser) {
    const subs = await this.prisma.subscription.findMany({ where: { organizationId: u.organizationId }, include: { product: true }, orderBy: { product: { key: 'asc' } } });
    const counts = await this.prisma.productAccess.groupBy({ by: ['productId'], where: { organizationId: u.organizationId }, _count: true });
    return subs.map((s) => ({ key: s.product.key, name: s.product.name, plan: s.plan, status: s.status, seats: s.seats, users: counts.find((c) => c.productId === s.productId)?._count ?? 0 }));
  }
  async setProductStatus(u: AuthUser, key: string, status: 'ACTIVE' | 'DEACTIVATED') {
    const product = await this.prisma.product.findUnique({ where: { key } });
    if (!product) throw new NotFoundException('Unknown product');
    await this.prisma.subscription.update({ where: { organizationId_productId: { organizationId: u.organizationId, productId: product.id } }, data: { status } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: status === 'ACTIVE' ? 'product.activated' : 'product.deactivated', entity: 'product', entityId: product.id, metadata: { key } });
    return { key, status };
  }

  async auditLogs(u: AuthUser, q: d.PageDto) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 25;
    const where: any = { organizationId: u.organizationId };
    if (q.q) where.action = { contains: q.q, mode: 'insensitive' };
    const [total, items] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, include: { user: { select: { email: true } } } }),
    ]);
    return { total, page, pageSize, items: items.map((i) => ({ id: i.id, action: i.action, entity: i.entity, entityId: i.entityId, metadata: i.metadata, user: i.user?.email ?? null, createdAt: i.createdAt })) };
  }

  async createApiKey(u: AuthUser, b: d.ApiKeyDto) {
    const scopes = [...new Set(b.scopes ?? [])];
    // A key can never do more than its creator, and never anything administrative or through the AI assistant.
    const bad = scopes.filter((s) => !PRODUCT_PERMISSIONS.includes(s) || s.startsWith('ai.') || !u.permissions.has(s));
    if (bad.length) throw new BadRequestException(`You cannot grant these scopes: ${bad.join(', ')}`);
    const raw = `gmk_${randomToken(32)}`;
    const expiresAt = b.expiresInDays ? new Date(Date.now() + b.expiresInDays * 86400e3) : null;
    const k = await this.prisma.apiKey.create({ data: { organizationId: u.organizationId, name: b.name, keyHash: sha256(raw), prefix: raw.slice(0, 8), createdById: u.id, scopes, expiresAt } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'apikey.created', entity: 'api_key', entityId: k.id, metadata: { scopes } });
    return { id: k.id, name: b.name, key: raw, scopes, expiresAt, note: 'Store this key now; it cannot be shown again.' };
  }
  listApiKeys(u: AuthUser) {
    return this.prisma.apiKey.findMany({ where: { organizationId: u.organizationId, revokedAt: null }, select: { id: true, name: true, prefix: true, scopes: true, expiresAt: true, createdAt: true, lastUsedAt: true }, orderBy: { createdAt: 'desc' } });
  }
  async revokeApiKey(u: AuthUser, id: string) {
    const r = await this.prisma.apiKey.updateMany({ where: { id, organizationId: u.organizationId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw new NotFoundException('API key not found');
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'apikey.revoked', entity: 'api_key', entityId: id });
    return { revoked: true };
  }

  async usage(u: AuthUser) {
    const o = u.organizationId;
    const [users, activeUsers, roles, products, sessions, logs24h, pendingInvites] = await Promise.all([
      this.prisma.organizationUser.count({ where: { organizationId: o } }),
      this.prisma.organizationUser.count({ where: { organizationId: o, status: 'ACTIVE' } }),
      this.prisma.role.count({ where: { organizationId: o } }),
      this.prisma.subscription.count({ where: { organizationId: o, status: 'ACTIVE' } }),
      this.prisma.session.count({ where: { organizationId: o, revokedAt: null, expiresAt: { gt: new Date() } } }),
      this.prisma.auditLog.count({ where: { organizationId: o, createdAt: { gt: new Date(Date.now() - 86400e3) } } }),
      this.prisma.invitation.count({ where: { organizationId: o, acceptedAt: null, expiresAt: { gt: new Date() } } }),
    ]);
    return { users, activeUsers, roles, activeProducts: products, activeSessions: sessions, auditEvents24h: logs24h, pendingInvitations: pendingInvites };
  }
}
