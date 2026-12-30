import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { orgDate, orgDay } from '../common/time';
import { AuditService } from '../common/audit.service';
import { NotificationService } from '../common/notification.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const MANAGE = 'admin.compliance.manage';
const SEVERITY = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const INCIDENT_CATEGORY = ['SECURITY', 'PRIVACY', 'OPERATIONAL', 'COMPLIANCE'];
const INCIDENT_STATUS = ['OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED'];
const RISK_STATUS = ['OPEN', 'MITIGATING', 'CLOSED'];
const TREATMENT = ['MITIGATE', 'ACCEPT', 'TRANSFER', 'AVOID'];
const REQUEST_TYPE = ['ACCESS', 'CORRECTION', 'ERASURE', 'CONSENT_WITHDRAWAL', 'GRIEVANCE'];
const REQUEST_STATUS = ['OPEN', 'IN_PROGRESS', 'COMPLETED', 'REJECTED'];
export const HIGH_RISK = 15;

export class PolicyDto {
  @IsString() @Length(3, 150) title: string;
  @IsString() @Length(2, 60) category: string;
  @IsString() @Length(10, 50000) body: string;
}
export class PolicyPatchDto {
  @IsOptional() @IsString() @Length(3, 150) title?: string;
  @IsOptional() @IsString() @Length(2, 60) category?: string;
  @IsOptional() @IsString() @Length(10, 50000) body?: string;
}
export class AckDto { @IsInt() @Min(1) version: number }
export class RiskDto {
  @IsString() @Length(3, 150) title: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsString() @Length(2, 60) category: string;
  @IsInt() @Min(1) @Max(5) likelihood: number;
  @IsInt() @Min(1) @Max(5) impact: number;
  @IsOptional() @IsIn(TREATMENT) treatment?: string;
  @IsOptional() @IsString() @MaxLength(5000) mitigation?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsIn(RISK_STATUS) status?: string;
  @IsOptional() @IsDateString() reviewDate?: string;
}
export class RiskPatchDto {
  @IsOptional() @IsString() @Length(3, 150) title?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsString() @Length(2, 60) category?: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) likelihood?: number;
  @IsOptional() @IsInt() @Min(1) @Max(5) impact?: number;
  @IsOptional() @IsIn(TREATMENT) treatment?: string;
  @IsOptional() @IsString() @MaxLength(5000) mitigation?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsIn(RISK_STATUS) status?: string;
  @IsOptional() @IsDateString() reviewDate?: string;
}
export class IncidentDto {
  @IsString() @Length(3, 150) title: string;
  @IsString() @Length(5, 5000) description: string;
  @IsIn(INCIDENT_CATEGORY) category: string;
  @IsIn(SEVERITY) severity: string;
  @IsOptional() @IsBoolean() personalData?: boolean;
  @IsOptional() @IsDateString() occurredAt?: string;
}
export class IncidentPatchDto {
  @IsOptional() @IsIn(SEVERITY) severity?: string;
  @IsOptional() @IsIn(INCIDENT_STATUS) status?: string;
  @IsOptional() @IsBoolean() personalData?: boolean;
  @IsOptional() @IsString() @Length(3, 5000) note?: string;
}
export class PrivacyRequestDto {
  @IsIn(REQUEST_TYPE) type: string;
  @IsString() @Length(2, 100) requesterName: string;
  @IsEmail() @MaxLength(254) requesterEmail: string;
  @IsOptional() @IsString() @MaxLength(5000) details?: string;
  @IsOptional() @IsDateString() receivedOn?: string;
  @IsOptional() @IsDateString() dueDate?: string;
}
export class PrivacyRequestPatchDto {
  @IsOptional() @IsIn(REQUEST_STATUS) status?: string;
  @IsOptional() @IsString() @Length(3, 5000) resolution?: string;
  @IsOptional() @IsDateString() dueDate?: string;
}

const dayOf = (s: string | Date) => new Date(`${new Date(s).toISOString().slice(0, 10)}T00:00:00Z`);

/**
 * Records for an organization's own compliance work. It keeps evidence (who published, read, changed what); it does not
 * make the organization compliant with any law or standard, and closing a privacy request does not itself change data.
 */
@Injectable()
export class ComplianceService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notices: NotificationService) {}

  private manages(u: AuthUser) { return u.permissions.has(MANAGE); }
  private log(u: AuthUser, action: string, entity: string, entityId: string, metadata?: object) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `compliance.${action}`, entity, entityId, metadata });
  }
  private async names(ids: (string | null)[]) {
    const users = await this.prisma.user.findMany({ where: { id: { in: ids.filter((x): x is string => !!x) } }, select: { id: true, fullName: true } });
    return new Map(users.map((x) => [x.id, x.fullName]));
  }
  private async memberIds(organizationId: string) {
    return (await this.prisma.organizationUser.findMany({ where: { organizationId, status: 'ACTIVE' }, select: { userId: true } })).map((m) => m.userId);
  }

  // ───────── policies ─────────
  async policies(u: AuthUser) {
    const manage = this.manages(u);
    const rows = await this.prisma.compliancePolicy.findMany({
      where: { organizationId: u.organizationId, ...(manage ? {} : { status: 'PUBLISHED' }) },
      include: { acks: true }, orderBy: [{ status: 'asc' }, { title: 'asc' }],
    });
    const members = manage ? new Set(await this.memberIds(u.organizationId)) : null;
    return rows.map(({ acks, ...p }) => {
      const current = acks.filter((a) => a.version === p.version);
      return {
        ...p, acknowledged: p.status === 'PUBLISHED' && current.some((a) => a.userId === u.id),
        // Coverage counts people who are members today.
        ...(members ? { acknowledgedCount: current.filter((a) => members.has(a.userId)).length, memberCount: members.size } : {}),
      };
    });
  }
  private async policy(u: AuthUser, id: string) {
    const p = await this.prisma.compliancePolicy.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!p || (!this.manages(u) && p.status !== 'PUBLISHED')) throw new NotFoundException('Policy not found');
    return p;
  }
  async createPolicy(u: AuthUser, b: PolicyDto) {
    try {
      const p = await this.prisma.compliancePolicy.create({ data: { organizationId: u.organizationId, createdById: u.id, title: b.title, category: b.category, body: b.body } });
      await this.log(u, 'policy.created', 'policy', p.id); return p;
    } catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('A policy with that title exists'); throw e; }
  }
  /** Changing a published policy keeps it in draft wording until it is published again; readers keep the last published text. */
  async updatePolicy(u: AuthUser, id: string, b: PolicyPatchDto) {
    const p = await this.policy(u, id);
    if (p.status === 'RETIRED') throw new BadRequestException('A retired policy cannot be changed');
    try {
      const next = await this.prisma.compliancePolicy.update({ where: { id }, data: { title: b.title, category: b.category, body: b.body, status: 'DRAFT' } });
      await this.log(u, 'policy.updated', 'policy', id); return next;
    } catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('A policy with that title exists'); throw e; }
  }
  async publish(u: AuthUser, id: string) {
    const p = await this.policy(u, id);
    if (p.status !== 'DRAFT') throw new BadRequestException('Only a draft can be published');
    const version = p.version + 1;
    await this.prisma.$transaction([
      this.prisma.compliancePolicy.update({ where: { id }, data: { status: 'PUBLISHED', version, publishedAt: new Date() } }),
      this.prisma.compliancePolicyVersion.create({ data: { policyId: id, version, title: p.title, body: p.body, publishedById: u.id } }),
    ]);
    await this.log(u, 'policy.published', 'policy', id, { version });
    await this.notices.notify(u.organizationId, await this.memberIds(u.organizationId), { title: `Please read: ${p.title}`, body: `Version ${version} was published.`, link: '/compliance' }, u.id);
    return { id, version, status: 'PUBLISHED' };
  }
  async retire(u: AuthUser, id: string) {
    await this.policy(u, id);
    await this.prisma.compliancePolicy.update({ where: { id }, data: { status: 'RETIRED' } });
    await this.log(u, 'policy.retired', 'policy', id); return { id, status: 'RETIRED' };
  }
  async acknowledge(u: AuthUser, id: string, b: AckDto) {
    const p = await this.policy(u, id);
    // The version is sent back so that nobody acknowledges text published after they opened the page.
    if (p.status !== 'PUBLISHED' || b.version !== p.version) throw new ConflictException('This policy has changed. Reload and read it again.');
    await this.prisma.compliancePolicyAck.createMany({ data: [{ policyId: id, version: b.version, userId: u.id }], skipDuplicates: true });
    await this.log(u, 'policy.acknowledged', 'policy', id, { version: b.version }); return { acknowledged: true };
  }
  /** Evidence: every published text and who acknowledged which version. */
  async history(u: AuthUser, id: string) {
    await this.policy(u, id);
    const [versions, acks] = await Promise.all([
      this.prisma.compliancePolicyVersion.findMany({ where: { policyId: id }, orderBy: { version: 'desc' } }),
      this.prisma.compliancePolicyAck.findMany({ where: { policyId: id }, orderBy: { acknowledgedAt: 'desc' } }),
    ]);
    const names = await this.names([...acks.map((a) => a.userId), ...versions.map((v) => v.publishedById)]);
    return { versions: versions.map((v) => ({ ...v, publishedBy: names.get(v.publishedById) ?? null })), acknowledgements: acks.map((a) => ({ version: a.version, userId: a.userId, name: names.get(a.userId) ?? null, at: a.acknowledgedAt })) };
  }

  // ───────── risk register ─────────
  private async checkOwner(u: AuthUser, ownerId?: string) {
    if (ownerId && !(await this.prisma.organizationUser.findFirst({ where: { organizationId: u.organizationId, userId: ownerId, status: 'ACTIVE' } }))) throw new BadRequestException('Owner is not a member of this organization');
  }
  async risks(u: AuthUser) {
    const rows = await this.prisma.complianceRisk.findMany({ where: { organizationId: u.organizationId }, take: 2000 });
    const names = await this.names(rows.map((r) => r.ownerId));
    return rows.map((r) => ({ ...r, score: r.likelihood * r.impact, owner: r.ownerId ? names.get(r.ownerId) ?? null : null }))
      .sort((a, b) => Number(a.status === 'CLOSED') - Number(b.status === 'CLOSED') || b.score - a.score || a.title.localeCompare(b.title));
  }
  async createRisk(u: AuthUser, b: RiskDto) {
    await this.checkOwner(u, b.ownerId);
    const r = await this.prisma.complianceRisk.create({ data: { ...b, reviewDate: b.reviewDate ? dayOf(b.reviewDate) : undefined, organizationId: u.organizationId } });
    await this.log(u, 'risk.created', 'risk', r.id); return r;
  }
  async updateRisk(u: AuthUser, id: string, b: RiskPatchDto) {
    await this.checkOwner(u, b.ownerId);
    const before = await this.prisma.complianceRisk.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!before) throw new NotFoundException('Risk not found');
    const r = await this.prisma.complianceRisk.update({ where: { id }, data: { ...b, reviewDate: b.reviewDate ? dayOf(b.reviewDate) : undefined } });
    await this.log(u, 'risk.updated', 'risk', id, { changed: b, previousStatus: before.status, previousScore: before.likelihood * before.impact }); return r;
  }
  async risksCsv(u: AuthUser) {
    // A cell starting with = + - @ would run as a formula in a spreadsheet.
    const cell = (v: unknown) => { const t = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; };
    const rows = (await this.risks(u)).map((r) => [r.title, r.category, r.likelihood, r.impact, r.score, r.treatment, r.status, r.owner, r.reviewDate?.toISOString().slice(0, 10), r.mitigation]);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'compliance.risks.exported' });
    return [['Risk', 'Category', 'Likelihood', 'Impact', 'Score', 'Treatment', 'Status', 'Owner', 'Review date', 'Mitigation'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  // ───────── incidents ─────────
  /** Anyone may report; only compliance managers see other people's reports. */
  async incidents(u: AuthUser) {
    const rows = await this.prisma.complianceIncident.findMany({
      where: { organizationId: u.organizationId, ...(this.manages(u) ? {} : { reportedById: u.id }) },
      include: { updates: { orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'desc' }, take: 500,
    });
    const names = await this.names([...rows.map((r) => r.reportedById), ...rows.flatMap((r) => r.updates.map((x) => x.authorId))]);
    return rows.map((r) => ({ ...r, reportedBy: names.get(r.reportedById) ?? null, updates: r.updates.map((x) => ({ id: x.id, note: x.note, createdAt: x.createdAt, author: names.get(x.authorId) ?? null })) }));
  }
  async reportIncident(u: AuthUser, b: IncidentDto) {
    const occurredAt = b.occurredAt ? new Date(b.occurredAt) : new Date();
    if (occurredAt.getTime() > Date.now() + 86400e3) throw new BadRequestException('An incident cannot have happened in the future');
    const r = await this.prisma.complianceIncident.create({ data: { organizationId: u.organizationId, reportedById: u.id, title: b.title, description: b.description, category: b.category, severity: b.severity, personalData: !!b.personalData, occurredAt } });
    await this.log(u, 'incident.reported', 'incident', r.id, { severity: b.severity });
    const managers = await this.prisma.userRole.findMany({ where: { organizationId: u.organizationId, role: { permissions: { some: { permission: { key: MANAGE } } } } }, select: { userId: true } });
    await this.notices.notify(u.organizationId, managers.map((m) => m.userId), { title: `${b.severity} incident reported`, body: b.title, link: '/compliance' }, u.id);
    return r;
  }
  async updateIncident(u: AuthUser, id: string, b: IncidentPatchDto) {
    const cur = await this.prisma.complianceIncident.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Incident not found');
    if (b.status === 'RESOLVED' && cur.status !== 'RESOLVED' && !b.note) throw new BadRequestException('Add a note saying how it was resolved');
    const changes = [b.status && b.status !== cur.status && `Status ${cur.status} → ${b.status}`, b.severity && b.severity !== cur.severity && `Severity ${cur.severity} → ${b.severity}`,
      b.personalData !== undefined && b.personalData !== cur.personalData && `Personal data involved: ${b.personalData ? 'yes' : 'no'}`].filter(Boolean).join('; ');
    const note = [changes, b.note].filter(Boolean).join('. ');
    if (!note) throw new BadRequestException('Nothing to change');
    await this.prisma.$transaction([
      this.prisma.complianceIncident.update({ where: { id }, data: { status: b.status, severity: b.severity, personalData: b.personalData, ...(b.status ? { resolvedAt: b.status === 'RESOLVED' ? cur.resolvedAt ?? new Date() : null } : {}) } }),
      this.prisma.complianceIncidentUpdate.create({ data: { incidentId: id, authorId: u.id, note } }),
    ]);
    await this.log(u, 'incident.updated', 'incident', id); return { id };
  }

  // ───────── privacy requests ─────────
  requests(u: AuthUser) {
    return this.prisma.compliancePrivacyRequest.findMany({ where: { organizationId: u.organizationId }, orderBy: [{ closedAt: { sort: 'desc', nulls: 'first' } }, { dueDate: 'asc' }], take: 1000 });
  }
  async createRequest(u: AuthUser, b: PrivacyRequestDto) {
    const receivedOn = dayOf(b.receivedOn ?? await orgDay(this.prisma, u.organizationId));
    // 30 days is a working default. The organization sets the date its own obligations require.
    const dueDate = b.dueDate ? dayOf(b.dueDate) : new Date(receivedOn.getTime() + 30 * 86400e3);
    if (dueDate < receivedOn) throw new BadRequestException('Due date is before the date received');
    const r = await this.prisma.compliancePrivacyRequest.create({ data: { organizationId: u.organizationId, createdById: u.id, type: b.type, requesterName: b.requesterName, requesterEmail: b.requesterEmail.toLowerCase(), details: b.details ?? '', receivedOn, dueDate } });
    await this.log(u, 'privacy_request.created', 'privacy_request', r.id, { type: b.type }); return r;
  }
  async updateRequest(u: AuthUser, id: string, b: PrivacyRequestPatchDto) {
    const cur = await this.prisma.compliancePrivacyRequest.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Request not found');
    if (cur.closedAt) throw new BadRequestException('A closed request cannot be changed');
    const closing = b.status === 'COMPLETED' || b.status === 'REJECTED';
    if (closing && !(b.resolution ?? cur.resolution)) throw new BadRequestException('Record what was done, or why it was refused, before closing');
    const r = await this.prisma.compliancePrivacyRequest.update({ where: { id }, data: { status: b.status, resolution: b.resolution, dueDate: b.dueDate ? dayOf(b.dueDate) : undefined, closedAt: closing ? new Date() : undefined } });
    await this.log(u, 'privacy_request.updated', 'privacy_request', id, { status: r.status }); return r;
  }

  // ───────── dashboard ─────────
  async dashboard(u: AuthUser) {
    const o = u.organizationId; const today = await orgDate(this.prisma, o);
    const [policies, risks, incidents, personalDataIncidents, openRequests, overdueRequests] = await Promise.all([
      this.policies(u),
      this.prisma.complianceRisk.findMany({ where: { organizationId: o, status: { not: 'CLOSED' } }, select: { likelihood: true, impact: true, reviewDate: true } }),
      this.prisma.complianceIncident.count({ where: { organizationId: o, status: { not: 'RESOLVED' } } }),
      this.prisma.complianceIncident.count({ where: { organizationId: o, status: { not: 'RESOLVED' }, personalData: true } }),
      this.prisma.compliancePrivacyRequest.count({ where: { organizationId: o, closedAt: null } }),
      this.prisma.compliancePrivacyRequest.count({ where: { organizationId: o, closedAt: null, dueDate: { lt: today } } }),
    ]);
    const live = policies.filter((p) => p.status === 'PUBLISHED') as { acknowledgedCount?: number; memberCount?: number }[];
    const expected = live.reduce((s, p) => s + (p.memberCount ?? 0), 0);
    return {
      publishedPolicies: live.length, acknowledgementPct: expected ? Math.round((live.reduce((s, p) => s + (p.acknowledgedCount ?? 0), 0) / expected) * 100) : null,
      openRisks: risks.length, highRisks: risks.filter((r) => r.likelihood * r.impact >= HIGH_RISK).length, risksDueForReview: risks.filter((r) => r.reviewDate && r.reviewDate <= today).length,
      openIncidents: incidents, openPersonalDataIncidents: personalDataIncidents, openPrivacyRequests: openRequests, overduePrivacyRequests: overdueRequests,
    };
  }
}

const M = RequirePermissions(MANAGE);
const id = () => Param('id', ParseUUIDPipe);

@ApiTags('compliance') @ApiBearerAuth()
@Controller('compliance')
export class ComplianceController {
  constructor(private s: ComplianceService) {}
  @Get('dashboard') @M dashboard(@CurrentUser() u: AuthUser) { return this.s.dashboard(u); }

  @Get('policies') policies(@CurrentUser() u: AuthUser) { return this.s.policies(u); }
  @Post('policies') @M createPolicy(@CurrentUser() u: AuthUser, @Body() b: PolicyDto) { return this.s.createPolicy(u, b); }
  @Patch('policies/:id') @M updatePolicy(@CurrentUser() u: AuthUser, @id() i: string, @Body() b: PolicyPatchDto) { return this.s.updatePolicy(u, i, b); }
  @Post('policies/:id/publish') @M @HttpCode(200) publish(@CurrentUser() u: AuthUser, @id() i: string) { return this.s.publish(u, i); }
  @Delete('policies/:id') @M retire(@CurrentUser() u: AuthUser, @id() i: string) { return this.s.retire(u, i); }
  @Post('policies/:id/acknowledge') @HttpCode(200) ack(@CurrentUser() u: AuthUser, @id() i: string, @Body() b: AckDto) { return this.s.acknowledge(u, i, b); }
  @Get('policies/:id/history') @M history(@CurrentUser() u: AuthUser, @id() i: string) { return this.s.history(u, i); }

  @Get('risks') @M risks(@CurrentUser() u: AuthUser) { return this.s.risks(u); }
  @Get('risks.csv') @M @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="risk-register.csv"') csv(@CurrentUser() u: AuthUser) { return this.s.risksCsv(u); }
  @Post('risks') @M createRisk(@CurrentUser() u: AuthUser, @Body() b: RiskDto) { return this.s.createRisk(u, b); }
  @Patch('risks/:id') @M updateRisk(@CurrentUser() u: AuthUser, @id() i: string, @Body() b: RiskPatchDto) { return this.s.updateRisk(u, i, b); }

  @Get('incidents') incidents(@CurrentUser() u: AuthUser) { return this.s.incidents(u); }
  @Post('incidents') report(@CurrentUser() u: AuthUser, @Body() b: IncidentDto) { return this.s.reportIncident(u, b); }
  @Patch('incidents/:id') @M updateIncident(@CurrentUser() u: AuthUser, @id() i: string, @Body() b: IncidentPatchDto) { return this.s.updateIncident(u, i, b); }

  @Get('privacy-requests') @M requests(@CurrentUser() u: AuthUser) { return this.s.requests(u); }
  @Post('privacy-requests') @M createRequest(@CurrentUser() u: AuthUser, @Body() b: PrivacyRequestDto) { return this.s.createRequest(u, b); }
  @Patch('privacy-requests/:id') @M updateRequest(@CurrentUser() u: AuthUser, @id() i: string, @Body() b: PrivacyRequestPatchDto) { return this.s.updateRequest(u, i, b); }
}
