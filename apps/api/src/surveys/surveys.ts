import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsObject, IsOptional, IsString, Length, Matches, ValidateNested } from 'class-validator';
import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct, type AuthUser } from '../common/auth.types';

export class QuestionDto {
  @Matches(/^[a-z][a-z0-9_]{0,39}$/) key: string;
  @IsString() @Length(1, 300) label: string;
  /** rating is 1–5, nps is 0–10. */
  @IsIn(['text', 'rating', 'nps', 'choice', 'multi']) type: 'text' | 'rating' | 'nps' | 'choice' | 'multi';
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) options?: string[];
  @IsOptional() @IsBoolean() required?: boolean;
}
export class SurveyDto {
  @IsString() @Length(2, 120) title: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => QuestionDto) questions: QuestionDto[];
}
export class SurveyStatusDto { @IsIn(['OPEN', 'CLOSED']) status: string; }
export class ResponseDto { @IsObject() answers: Record<string, unknown>; }

@Injectable()
export class SurveysService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  private questions(b: SurveyDto) {
    if (new Set(b.questions.map((q) => q.key)).size !== b.questions.length) throw new BadRequestException('Question keys must be different');
    const bare = b.questions.find((q) => (q.type === 'choice' || q.type === 'multi') && !q.options?.length);
    if (bare) throw new BadRequestException(`"${bare.label}" needs options`);
    return b.questions as unknown as Prisma.InputJsonValue;
  }
  private async one(u: AuthUser, id: string) {
    const s = await this.prisma.survey.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!s) throw new NotFoundException('Survey not found');
    return s;
  }
  async list(u: AuthUser) {
    const rows = await this.prisma.survey.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' } });
    const counts = await this.prisma.surveyResponse.groupBy({ by: ['surveyId'], where: { organizationId: u.organizationId }, _count: true });
    return rows.map((r) => ({ ...r, responses: counts.find((c) => c.surveyId === r.id)?._count ?? 0 }));
  }
  async create(u: AuthUser, b: SurveyDto) {
    const s = await this.prisma.survey.create({ data: { organizationId: u.organizationId, title: b.title, questions: this.questions(b), publicToken: randomBytes(18).toString('base64url') } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'surveys.created', entity: 'surveys', entityId: s.id });
    return s;
  }
  async update(u: AuthUser, id: string, b: SurveyDto) {
    const s = await this.one(u, id);
    if (s.status !== 'DRAFT') throw new ConflictException('A published survey keeps its questions, so that answers stay comparable');
    return this.prisma.survey.update({ where: { id }, data: { title: b.title, questions: this.questions(b) } });
  }
  async setStatus(u: AuthUser, id: string, status: string) {
    await this.one(u, id);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'surveys.status', entity: 'surveys', entityId: id, metadata: { status } });
    return this.prisma.survey.update({ where: { id }, data: { status } });
  }
  async remove(u: AuthUser, id: string) {
    await this.one(u, id);
    await this.prisma.surveyResponse.deleteMany({ where: { surveyId: id, organizationId: u.organizationId } });
    await this.prisma.survey.delete({ where: { id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'surveys.deleted', entity: 'surveys', entityId: id });
    return { deleted: true };
  }
  async results(u: AuthUser, id: string) {
    const s = await this.one(u, id);
    const rows = await this.prisma.surveyResponse.findMany({ where: { surveyId: id }, orderBy: { createdAt: 'desc' }, take: 5000 });
    const questions = (s.questions as unknown as QuestionDto[]).map((q) => {
      const values = rows.map((r) => (r.answers as Record<string, unknown>)[q.key]).filter((v) => v !== undefined);
      const out: Record<string, unknown> = { key: q.key, label: q.label, type: q.type, answered: values.length };
      if (q.type === 'text') out.answers = values.slice(0, 100);
      else if (q.type === 'choice' || q.type === 'multi') out.counts = Object.fromEntries(q.options!.map((o) => [o, values.filter((v) => (Array.isArray(v) ? v.includes(o) : v === o)).length]));
      else {
        const n = values as number[];
        out.average = n.length ? Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 100) / 100 : null;
        if (q.type === 'nps') out.score = n.length ? Math.round(((n.filter((v) => v >= 9).length - n.filter((v) => v <= 6).length) / n.length) * 100) : null;
      }
      return out;
    });
    return { title: s.title, responses: rows.length, questions };
  }

  private async byToken(token: string) {
    const s = await this.prisma.survey.findFirst({ where: { publicToken: token, status: 'OPEN' } });
    if (!s) throw new NotFoundException('This survey is not open');
    return s;
  }
  async publicView(token: string) { const s = await this.byToken(token); return { title: s.title, questions: s.questions }; }
  async respond(token: string, b: ResponseDto) {
    const s = await this.byToken(token);
    const questions = s.questions as unknown as QuestionDto[];
    const unknown = Object.keys(b.answers).find((k) => !questions.some((q) => q.key === k));
    if (unknown) throw new BadRequestException('Unknown question');
    const answers: Record<string, unknown> = {};
    for (const q of questions) {
      const v = b.answers[q.key];
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) { if (q.required) throw new BadRequestException(`"${q.label}" is required`); continue; }
      const whole = (min: number, max: number) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
      const ok = q.type === 'text' ? typeof v === 'string' && v.length <= 2000 : q.type === 'rating' ? whole(1, 5) : q.type === 'nps' ? whole(0, 10)
        : q.type === 'choice' ? typeof v === 'string' && q.options!.includes(v) : Array.isArray(v) && new Set(v).size === v.length && v.every((x) => q.options!.includes(x as string));
      if (!ok) throw new BadRequestException(`"${q.label}" has an invalid answer`);
      answers[q.key] = v;
    }
    if ((await this.prisma.surveyResponse.count({ where: { surveyId: s.id } })) >= 50_000) throw new ConflictException('This survey is full');
    await this.prisma.surveyResponse.create({ data: { organizationId: s.organizationId, surveyId: s.id, answers: answers as Prisma.InputJsonValue } });
    return { received: true };
  }
}

const R = RequirePermissions('surveys.read'), W = RequirePermissions('surveys.write');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('surveys') @ApiBearerAuth() @RequireProduct('surveys')
@Controller('surveys')
export class SurveysController {
  constructor(private s: SurveysService) {}
  @Get() @R list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post() @W create(@CurrentUser() u: AuthUser, @Body() b: SurveyDto) { return this.s.create(u, b); }
  @Patch(':id') @W update(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: SurveyDto) { return this.s.update(u, id, b); }
  @Post(':id/status') @W @HttpCode(200) status(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: SurveyStatusDto) { return this.s.setStatus(u, id, b.status); }
  @Get(':id/results') @R results(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.results(u, id); }
  @Delete(':id') @W remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.remove(u, id); }
}

@ApiTags('public') @Controller('public/surveys')
export class PublicSurveysController {
  constructor(private s: SurveysService) {}
  @Public() @Get(':token') view(@Param('token') t: string) { return this.s.publicView(t); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post(':token') @HttpCode(200) respond(@Param('token') t: string, @Body() b: ResponseDto) { return this.s.respond(t, b); }
}
