import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { CampaignJourneyMember, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { MailService } from '../common/mail.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct, type AuthUser } from '../common/auth.types';
import { unsubscribeUrl } from './unsubscribe';

export class StepDto {
  @IsInt() @Min(0) @Max(365) delayDays: number;
  @IsString() @Length(1, 200) subject: string;
  @IsString() @Length(1, 10000) body: string;
}
export class JourneyDto {
  @IsString() @Length(2, 80) name: string;
  @IsUUID() segmentId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => StepDto) steps: StepDto[];
}
export class JourneyStatusDto { @IsIn(['ACTIVE', 'PAUSED']) status: 'ACTIVE' | 'PAUSED'; }
export class PageDto {
  @Matches(/^[a-z0-9][a-z0-9-]{2,60}$/, { message: 'slug is 3–61 lower-case letters, numbers and hyphens' }) slug: string;
  @IsString() @Length(2, 120) title: string;
  @IsString() @Length(1, 200) headline: string;
  @IsString() @Length(1, 10000) body: string;
  /** A form from Forms to link to as the call to action. */
  @IsOptional() @IsUUID() formId?: string;
  @IsOptional() @IsString() @Length(1, 60) buttonLabel?: string;
  @IsOptional() @IsBoolean() published?: boolean;
}

const DAY = 86_400_000;

@Injectable()
export class JourneyService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private prisma: PrismaService, private audit: AuditService, private mail: MailService) {}
  onModuleInit() {
    if (process.env.OUTBOX_POLL_MS === '0') return;
    this.timer = setInterval(() => void this.runDue().catch((e) => new Logger('Journeys').error(e)), 5 * 60_000);
  }
  onModuleDestroy() { clearInterval(this.timer); }

  async list(u: AuthUser) {
    const rows = await this.prisma.campaignJourney.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' } });
    const counts = await this.prisma.campaignJourneyMember.groupBy({ by: ['journeyId', 'status'], where: { organizationId: u.organizationId }, _count: true });
    return rows.map((r) => ({ ...r, members: Object.fromEntries(counts.filter((c) => c.journeyId === r.id).map((c) => [c.status, c._count])) }));
  }
  async create(u: AuthUser, b: JourneyDto) {
    if (!(await this.prisma.campaignSegment.findFirst({ where: { id: b.segmentId, organizationId: u.organizationId } }))) throw new BadRequestException('segmentId not found');
    const row = await this.prisma.campaignJourney.create({ data: { organizationId: u.organizationId, name: b.name, segmentId: b.segmentId, steps: b.steps as unknown as Prisma.InputJsonValue } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaigns.journey.created', entity: 'campaign_journeys', entityId: row.id });
    return row;
  }
  /** Activating enrolls everyone in the segment who is not already on the journey. */
  async setStatus(u: AuthUser, id: string, status: 'ACTIVE' | 'PAUSED', now = new Date()) {
    const j = await this.prisma.campaignJourney.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!j) throw new NotFoundException('Journey not found');
    let enrolled = 0;
    if (status === 'ACTIVE') {
      const first = (j.steps as unknown as StepDto[])[0];
      const members = await this.prisma.campaignSegmentMember.findMany({ where: { segmentId: j.segmentId, organizationId: u.organizationId } });
      enrolled = (await this.prisma.campaignJourneyMember.createMany({ data: members.map((m) => ({ organizationId: u.organizationId, journeyId: id, contactId: m.contactId, nextAt: new Date(now.getTime() + first.delayDays * DAY) })), skipDuplicates: true })).count;
    }
    await this.prisma.campaignJourney.update({ where: { id }, data: { status } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaigns.journey.status', entity: 'campaign_journeys', entityId: id, metadata: { status, enrolled } });
    return { status, enrolled };
  }
  async remove(u: AuthUser, id: string) {
    const r = await this.prisma.campaignJourney.deleteMany({ where: { id, organizationId: u.organizationId, status: { not: 'ACTIVE' } } });
    if (!r.count) throw new ConflictException('Pause the journey before deleting it');
    await this.prisma.campaignJourneyMember.deleteMany({ where: { journeyId: id, organizationId: u.organizationId } });
    return { deleted: true };
  }

  /** Sends each due step once. A member is claimed by moving its step forward before the email goes out. */
  async runDue(now = new Date(), organizationId?: string) {
    // Only members of running journeys: people waiting on paused ones would otherwise fill every batch.
    const active = (await this.prisma.campaignJourney.findMany({ where: { status: 'ACTIVE', organizationId }, select: { id: true } })).map((j) => j.id);
    let sent = 0;
    for (let batch = 0; batch < 10 && active.length; batch++) {
      const due = await this.prisma.campaignJourneyMember.findMany({ where: { status: 'ACTIVE', nextAt: { lte: now }, journeyId: { in: active } }, orderBy: { nextAt: 'asc' }, take: 200 });
      sent += await this.sendSteps(due, now);
      if (due.length < 200) break;
    }
    return { sent };
  }

  private async sendSteps(due: CampaignJourneyMember[], now: Date) {
    let sent = 0;
    for (const m of due) {
      const j = await this.prisma.campaignJourney.findUnique({ where: { id: m.journeyId } });
      if (!j || j.status !== 'ACTIVE') continue;
      const steps = j.steps as unknown as StepDto[];
      const c = await this.prisma.crmContact.findFirst({ where: { id: m.contactId, organizationId: m.organizationId } });
      const stop = !c?.email || c.marketingOptOut || c.deletedAt || c.emailBouncedAt;
      const step = steps[m.nextStep];
      const following = steps[m.nextStep + 1];
      const claim = await this.prisma.campaignJourneyMember.updateMany({
        where: { id: m.id, nextStep: m.nextStep, status: 'ACTIVE' },
        data: stop ? { status: 'STOPPED' } : { nextStep: m.nextStep + 1, status: following ? 'ACTIVE' : 'DONE', nextAt: new Date(now.getTime() + (following?.delayDays ?? 0) * DAY) },
      });
      if (!claim.count || stop || !step) continue;
      const fill = (t: string) => t.replace(/\{\{\s*(name|firstName|lastName)\s*\}\}/g, (_, k) => (k === 'name' ? `${c.firstName} ${c.lastName}`.trim() : String((c as any)[k] ?? '')));
      if (await this.mail.send({ organizationId: m.organizationId, to: c.email!, subject: fill(step.subject), text: `${fill(step.body)}\n\n--\nUnsubscribe: ${unsubscribeUrl(c.id)}` }, { retry: false })) sent++;
    }
    return sent;
  }

  // ───────── landing pages ─────────
  pages(u: AuthUser) { return this.prisma.marketingPage.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' } }); }
  private async checkForm(u: AuthUser, formId?: string) {
    if (formId && !(await this.prisma.formDef.findFirst({ where: { id: formId, organizationId: u.organizationId } }))) throw new BadRequestException('formId not found');
  }
  async createPage(u: AuthUser, b: PageDto) {
    await this.checkForm(u, b.formId);
    if (await this.prisma.marketingPage.findUnique({ where: { slug: b.slug } })) throw new ConflictException('That page address is taken');
    const row = await this.prisma.marketingPage.create({ data: { ...b, organizationId: u.organizationId } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaigns.page.created', entity: 'marketing_pages', entityId: row.id });
    return row;
  }
  async updatePage(u: AuthUser, id: string, b: PageDto) {
    await this.checkForm(u, b.formId);
    const clash = await this.prisma.marketingPage.findUnique({ where: { slug: b.slug } });
    if (clash && clash.id !== id) throw new ConflictException('That page address is taken');
    const r = await this.prisma.marketingPage.updateMany({ where: { id, organizationId: u.organizationId }, data: b });
    if (!r.count) throw new NotFoundException('Page not found');
    return this.prisma.marketingPage.findUnique({ where: { id } });
  }
  async removePage(u: AuthUser, id: string) {
    const r = await this.prisma.marketingPage.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Page not found');
    return { deleted: true };
  }
  async publicPage(slug: string) {
    const p = await this.prisma.marketingPage.findFirst({ where: { slug, published: true } });
    if (!p) throw new NotFoundException('Page not found');
    await this.prisma.marketingPage.update({ where: { id: p.id }, data: { views: { increment: 1 } } });
    const form = p.formId ? await this.prisma.formDef.findFirst({ where: { id: p.formId, organizationId: p.organizationId, status: 'PUBLISHED' } }) : null;
    return { title: p.title, headline: p.headline, body: p.body, buttonLabel: p.buttonLabel, formToken: form?.publicToken ?? null };
  }
}

const R = RequirePermissions('campaigns.read'), W = RequirePermissions('campaigns.write');

@ApiTags('campaigns') @ApiBearerAuth() @RequireProduct('campaigns')
@Controller('marketing')
export class JourneyController {
  constructor(private s: JourneyService) {}
  @Get('journeys') @R list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post('journeys') @W create(@CurrentUser() u: AuthUser, @Body() b: JourneyDto) { return this.s.create(u, b); }
  @Post('journeys/run') @W @HttpCode(200) run(@CurrentUser() u: AuthUser) { return this.s.runDue(new Date(), u.organizationId); }
  @Patch('journeys/:id') @W status(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: JourneyStatusDto) { return this.s.setStatus(u, id, b.status); }
  @Delete('journeys/:id') @W remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
  @Get('pages') @R pages(@CurrentUser() u: AuthUser) { return this.s.pages(u); }
  @Post('pages') @W createPage(@CurrentUser() u: AuthUser, @Body() b: PageDto) { return this.s.createPage(u, b); }
  @Patch('pages/:id') @W updatePage(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: PageDto) { return this.s.updatePage(u, id, b); }
  @Delete('pages/:id') @W removePage(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removePage(u, id); }
}

@ApiTags('public') @Controller('public/pages')
export class PublicPageController {
  constructor(private s: JourneyService) {}
  @Public() @Get(':slug') page(@Param('slug') slug: string) { return this.s.publicPage(slug); }
}
