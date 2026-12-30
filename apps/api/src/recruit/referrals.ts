import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsInt, IsUUID, Max, Min } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';

export class ReferralDto {
  @IsUUID() applicationId: string;
  @IsUUID() referrerEmployeeId: string;
  @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise: number;
}

/** Who referred a candidate, and the reward once they are hired. Approval adds it to the referrer's next payroll. */
@Injectable()
export class ReferralService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, entityId: string) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `recruit.${action}`, entity: 'referral', entityId }); }
  async list(u: AuthUser) {
    const org = u.organizationId;
    const rows = await this.prisma.recReferral.findMany({ where: { organizationId: org }, orderBy: { createdAt: 'desc' }, take: 200 });
    const [apps, emps] = await Promise.all([
      this.prisma.recApplication.findMany({ where: { organizationId: org, id: { in: rows.map((r) => r.applicationId) } }, include: { candidate: true, job: true } }),
      this.prisma.hrEmployee.findMany({ where: { organizationId: org, id: { in: rows.map((r) => r.referrerEmployeeId) } }, select: { id: true, fullName: true } }),
    ]);
    return { items: rows.map((r) => { const a = apps.find((x) => x.id === r.applicationId); return { ...r, candidate: a?.candidate.fullName, job: a?.job.title, stage: a?.stage, referrer: emps.find((e) => e.id === r.referrerEmployeeId)?.fullName }; }) };
  }
  async create(u: AuthUser, b: ReferralDto) {
    const org = u.organizationId;
    const app = await this.prisma.recApplication.findFirst({ where: { id: b.applicationId, organizationId: org } });
    if (!app) throw new NotFoundException('Application not found');
    if (!(await this.prisma.hrEmployee.findFirst({ where: { id: b.referrerEmployeeId, organizationId: org, status: 'ACTIVE' } }))) throw new BadRequestException('Referrer must be an active employee');
    try {
      const r = await this.prisma.recReferral.create({ data: { organizationId: org, applicationId: b.applicationId, referrerEmployeeId: b.referrerEmployeeId, amountPaise: BigInt(b.amountPaise), createdById: u.id } });
      await this.log(u, 'referral.recorded', r.id); return r;
    } catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('This application already has a referral'); throw e; }
  }
  async approve(u: AuthUser, id: string) {
    const org = u.organizationId;
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.recReferral.findFirst({ where: { id, organizationId: org } });
      if (!r) throw new NotFoundException('Referral not found');
      const app = await tx.recApplication.findUniqueOrThrow({ where: { id: r.applicationId }, include: { candidate: true } });
      if (app.stage !== 'HIRED') throw new ConflictException('The reward is due once the candidate is hired');
      const n = await tx.recReferral.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED' } });
      if (!n.count) throw new ConflictException('This referral is not waiting for approval');
      const extra = await tx.hrPayExtra.create({ data: { organizationId: org, employeeId: r.referrerEmployeeId, code: 'REFERRAL', name: `Referral reward: ${app.candidate.fullName}`, amountPaise: r.amountPaise, source: 'REFERRAL', detail: { referralId: id } } });
      await tx.recReferral.update({ where: { id }, data: { extraId: extra.id } });
    });
    await this.log(u, 'referral.approved', id);
    return { status: 'APPROVED' };
  }
}

@ApiTags('recruit') @ApiBearerAuth() @RequireProduct('recruit')
@Controller('recruit/referrals')
export class ReferralController {
  constructor(private s: ReferralService) {}
  @Get() @RequirePermissions('recruit.write') list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post() @RequirePermissions('recruit.write') create(@CurrentUser() u: AuthUser, @Body() b: ReferralDto) { return this.s.create(u, b); }
  @Post(':id/approve') @HttpCode(200) @RequirePermissions('recruit.admin') approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.approve(u, id); }
}
