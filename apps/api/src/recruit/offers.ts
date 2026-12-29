import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { randomToken, sha256 } from '../common/crypto.util';
import { loadEnv } from '../common/env';
import { CurrentUser } from '../common/guards';
import { MailService } from '../common/mail.service';
import { NotificationService } from '../common/notification.service';
import { PrismaService } from '../prisma/prisma.service';
import { orgDate } from '../common/time';

export class CandidateEmailDto {
  @IsString() @Length(2, 200) subject: string;
  @IsString() @Length(1, 5000) body: string;
}
export class OfferDto {
  @IsString() @Length(2, 120) designation: string;
  @IsInt() @Min(1) @Max(1_000_000_000_00) monthlyPaise: number;
  @IsDateString() joinDate: string;
  @IsDateString() expiresOn: string;
  @IsOptional() @IsString() @Length(1, 3000) message?: string;
}
export class OfferResponseDto { @IsIn(['ACCEPTED', 'DECLINED']) response: string; }

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);

@Injectable()
export class RecruitOffersService {
  constructor(private prisma: PrismaService, private mail: MailService, private audit: AuditService, private notices: NotificationService) {}

  async emailCandidate(u: AuthUser, candidateId: string, b: CandidateEmailDto) {
    const c = await this.prisma.recCandidate.findFirst({ where: { id: candidateId, organizationId: u.organizationId } });
    if (!c) throw new NotFoundException('Candidate not found');
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { fullName: true, email: true } });
    const sent = await this.mail.send({ organizationId: u.organizationId, to: c.email, subject: b.subject, text: b.body, sender: { name: me.fullName, email: me.email } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'recruit.candidate.emailed', entity: 'recruit', entityId: candidateId, metadata: { subject: b.subject } });
    return { sent, queued: !sent };
  }

  private async application(u: AuthUser, id: string) {
    const a = await this.prisma.recApplication.findFirst({ where: { id, organizationId: u.organizationId }, include: { candidate: true, job: true } });
    if (!a) throw new NotFoundException('Application not found');
    return a;
  }
  async offer(u: AuthUser, applicationId: string) {
    if (!u.permissions.has('recruit.admin')) throw new ForbiddenException('Offers are visible to Recruit admins');
    await this.application(u, applicationId);
    const o = await this.prisma.recOffer.findUnique({ where: { applicationId } });
    if (!o) return { offer: null };
    const { tokenHash, ...rest } = o;
    return { offer: rest };
  }
  /** Emails the candidate a link to accept or decline. Sending again replaces an unanswered offer. */
  async send(u: AuthUser, applicationId: string, b: OfferDto) {
    if (!u.permissions.has('recruit.admin')) throw new ForbiddenException('Only Recruit admins can send offers');
    const a = await this.application(u, applicationId);
    if (a.stage !== 'OFFER') throw new ConflictException('Move the application to the offer stage first');
    if (day(b.expiresOn) < await orgDate(this.prisma, u.organizationId)) throw new BadRequestException('The offer has already expired');
    const prior = await this.prisma.recOffer.findUnique({ where: { applicationId } });
    if (prior && prior.status === 'ACCEPTED') throw new ConflictException('The candidate has already accepted');
    const token = randomToken(32);
    const data = { designation: b.designation, monthlyPaise: BigInt(b.monthlyPaise), joinDate: day(b.joinDate), expiresOn: day(b.expiresOn), message: b.message ?? null, tokenHash: sha256(token), status: 'SENT', respondedAt: null };
    await this.prisma.recOffer.upsert({ where: { applicationId }, create: { organizationId: u.organizationId, applicationId, ...data }, update: data });
    await this.prisma.recApplication.update({ where: { id: applicationId }, data: { offeredMonthlyPaise: data.monthlyPaise } });
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: u.organizationId }, select: { name: true } });
    await this.mail.send({ organizationId: u.organizationId, to: a.candidate.email, subject: `Your offer from ${org.name}`, text: `Dear ${a.candidate.fullName},\n\nWe are pleased to offer you the position of ${b.designation}. View the offer and reply here:\n${loadEnv().webOrigin}/offer/${token}` });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'recruit.offer.sent', entity: 'recruit', entityId: applicationId });
    return this.offer(u, applicationId);
  }
  private async byToken(token: string) {
    const o = await this.prisma.recOffer.findUnique({ where: { tokenHash: sha256(token) } });
    if (!o) throw new NotFoundException('This offer link is not valid');
    return o;
  }
  /** The reply-by date itself still counts, in the organization's time zone. */
  private async expired(o: { expiresOn: Date; organizationId: string }) { return o.expiresOn < await orgDate(this.prisma, o.organizationId); }
  async view(token: string) {
    const o = await this.byToken(token);
    const a = await this.prisma.recApplication.findUniqueOrThrow({ where: { id: o.applicationId }, include: { candidate: { select: { fullName: true } } } });
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: o.organizationId }, select: { name: true } });
    return { company: org.name, candidate: a.candidate.fullName, designation: o.designation, monthlyPaise: o.monthlyPaise, joinDate: o.joinDate, expiresOn: o.expiresOn, message: o.message, status: o.status, expired: await this.expired(o) };
  }
  async respond(token: string, response: string) {
    const o = await this.byToken(token);
    if (await this.expired(o)) throw new ConflictException('This offer has expired');
    const r = await this.prisma.recOffer.updateMany({ where: { id: o.id, status: 'SENT' }, data: { status: response, respondedAt: new Date() } });
    if (!r.count) throw new ConflictException('You have already replied to this offer');
    const admins = await this.notices.usersWithPermission(o.organizationId, 'recruit.admin');
    await this.notices.notify(o.organizationId, admins, { title: `An offer was ${response.toLowerCase()}`, body: o.designation, link: `/recruit/applications/${o.applicationId}` });
    return { status: response };
  }
}

const W = RequirePermissions('recruit.write'), R = RequirePermissions('recruit.read');
const Id = () => Param('id', ParseUUIDPipe);
@ApiTags('recruit') @ApiBearerAuth() @RequireProduct('recruit')
@Controller('recruit')
export class RecruitOffersController {
  constructor(private s: RecruitOffersService) {}
  @Post('candidates/:id/email') @W @HttpCode(200) email(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: CandidateEmailDto) { return this.s.emailCandidate(u, id, b); }
  @Get('applications/:id/offer') @R offer(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.offer(u, id); }
  @Post('applications/:id/offer') @W send(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: OfferDto) { return this.s.send(u, id, b); }
}
@ApiTags('recruit (public)')
@Controller('public/offers')
export class PublicOfferController {
  constructor(private s: RecruitOffersService) {}
  @Public() @Get(':token') view(@Param('token') t: string) { return this.s.view(t); }
  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post(':token') @HttpCode(200) respond(@Param('token') t: string, @Body() b: OfferResponseDto) { return this.s.respond(t, b.response); }
}
