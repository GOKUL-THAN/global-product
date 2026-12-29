import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export class TeamDto {
  @IsString() @Length(2, 80) name: string;
  @IsArray() @ArrayMaxSize(100) @IsUUID('all', { each: true }) memberIds: string[];
  /** Tickets with one of these categories go to this team. */
  @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) @Length(1, 80, { each: true }) categories: string[];
}
export class RuleDto {
  @IsString() @Length(2, 80) name: string;
  @IsIn(['FIRST_RESPONSE_OVERDUE', 'RESOLUTION_OVERDUE', 'OPEN_HOURS']) trigger: string;
  @IsOptional() @IsInt() @Min(1) @Max(8760) hours?: number;
  @IsOptional() @IsIn(PRIORITIES) whenPriority?: string;
  @IsOptional() @IsIn(PRIORITIES) setPriority?: string;
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @IsUUID() notifyUserId?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class FormFieldDto {
  @Matches(/^[a-z][a-z0-9_]{0,39}$/) key: string;
  @IsString() @Length(1, 80) label: string;
  @IsIn(['text', 'number', 'date', 'select', 'checkbox']) type: string;
  @IsOptional() @IsBoolean() required?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) options?: string[];
}
export class TicketFormDto {
  @IsString() @Length(2, 80) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => FormFieldDto) fields: FormFieldDto[];
}
export class TicketFormValuesDto { @IsUUID() formId: string; @IsObject() values: Record<string, unknown> }

export function checkForm(fields: FormFieldDto[], values: Record<string, unknown>) {
  const out: Record<string, string | number | boolean> = {};
  const unknown = Object.keys(values).find((k) => !fields.some((f) => f.key === k));
  if (unknown) throw new BadRequestException(`Unknown field "${unknown}"`);
  for (const f of fields) {
    const v = values[f.key];
    if (v === undefined || v === null || v === '' || (f.type === 'checkbox' && f.required && v === false)) {
      if (f.required) throw new BadRequestException(`${f.label} is required`);
      continue;
    }
    if (f.type === 'number') { if (typeof v !== 'number' || !Number.isFinite(v)) throw new BadRequestException(`${f.label} must be a number`); }
    else if (f.type === 'checkbox') { if (typeof v !== 'boolean') throw new BadRequestException(`${f.label} must be yes or no`); }
    else if (typeof v !== 'string' || v.length > 1000) throw new BadRequestException(`${f.label} must be text`);
    else if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BadRequestException(`${f.label} must be a date`);
    else if (f.type === 'select' && !f.options?.includes(v)) throw new BadRequestException(`${f.label} must be one of the listed choices`);
    out[f.key] = v as string | number | boolean;
  }
  return out;
}

/** Support teams, escalation rules and custom ticket forms. */
@Injectable()
export class DeskRoutingService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, entityId?: string) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `desk.${action}`, entity: 'desk', entityId }); }
  private async members(org: string, ids: string[]) {
    const found = await this.prisma.organizationUser.count({ where: { organizationId: org, userId: { in: ids }, status: 'ACTIVE' } });
    if (found !== new Set(ids).size) throw new BadRequestException('Every member must be an active user of this organization');
  }
  async teams(u: AuthUser) { return { items: await this.prisma.deskTeam.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' } }) }; }
  async saveTeam(u: AuthUser, b: TeamDto, id?: string) {
    await this.members(u.organizationId, b.memberIds);
    const data = { name: b.name, memberIds: [...new Set(b.memberIds)], categories: [...new Set(b.categories.map((c) => c.trim().toLowerCase()))] };
    try {
      if (id) {
        const n = await this.prisma.deskTeam.updateMany({ where: { id, organizationId: u.organizationId }, data });
        if (!n.count) throw new NotFoundException('Team not found');
        return { id, ...data };
      }
      const t = await this.prisma.deskTeam.create({ data: { organizationId: u.organizationId, ...data } });
      await this.log(u, 'team.created', t.id); return t;
    } catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('A team with that name exists'); throw e; }
  }
  async removeTeam(u: AuthUser, id: string) {
    const n = await this.prisma.deskTeam.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!n.count) throw new NotFoundException('Team not found');
    await this.prisma.deskTicket.updateMany({ where: { organizationId: u.organizationId, teamId: id }, data: { teamId: null } });
    return { removed: true };
  }
  async assignTeam(u: AuthUser, ticketId: string, teamId: string) {
    if (!(await this.prisma.deskTeam.findFirst({ where: { id: teamId, organizationId: u.organizationId } }))) throw new BadRequestException('Team not found');
    const n = await this.prisma.deskTicket.updateMany({ where: { id: ticketId, organizationId: u.organizationId }, data: { teamId } });
    if (!n.count) throw new NotFoundException('Ticket not found');
    return { teamId };
  }

  async rules(u: AuthUser) { return { items: await this.prisma.deskEscalationRule.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'asc' } }) }; }
  async addRule(u: AuthUser, b: RuleDto) {
    if (b.trigger === 'OPEN_HOURS' && !b.hours) throw new BadRequestException('Say after how many hours');
    if (!b.setPriority && !b.teamId && !b.notifyUserId) throw new BadRequestException('A rule needs something to do');
    if (b.notifyUserId) await this.members(u.organizationId, [b.notifyUserId]);
    if (b.teamId && !(await this.prisma.deskTeam.findFirst({ where: { id: b.teamId, organizationId: u.organizationId } }))) throw new BadRequestException('Team not found');
    const r = await this.prisma.deskEscalationRule.create({ data: { organizationId: u.organizationId, ...b } });
    await this.log(u, 'escalation.created', r.id); return r;
  }
  async removeRule(u: AuthUser, id: string) {
    const n = await this.prisma.deskEscalationRule.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!n.count) throw new NotFoundException('Rule not found');
    return { removed: true };
  }

  async forms(u: AuthUser) { return { items: await this.prisma.deskForm.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' } }) }; }
  async addForm(u: AuthUser, b: TicketFormDto) {
    if (new Set(b.fields.map((f) => f.key)).size !== b.fields.length) throw new BadRequestException('Field keys must be different');
    if (b.fields.some((f) => f.type === 'select' && !f.options?.length)) throw new BadRequestException('A choice field needs choices');
    return this.prisma.deskForm.create({ data: { organizationId: u.organizationId, name: b.name, fields: JSON.parse(JSON.stringify(b.fields)) } });
  }
  async removeForm(u: AuthUser, id: string) {
    const n = await this.prisma.deskForm.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!n.count) throw new NotFoundException('Form not found');
    return { removed: true };
  }
  async fill(u: AuthUser, ticketId: string, b: TicketFormValuesDto) {
    const form = await this.prisma.deskForm.findFirst({ where: { id: b.formId, organizationId: u.organizationId } });
    if (!form) throw new BadRequestException('Form not found');
    const values = checkForm(form.fields as unknown as FormFieldDto[], b.values);
    // Labels are stored with the values, so the ticket still reads correctly if the form changes later.
    const formData = { form: form.name, answers: (form.fields as unknown as FormFieldDto[]).filter((f) => f.key in values).map((f) => ({ key: f.key, label: f.label, value: values[f.key] })) };
    const n = await this.prisma.deskTicket.updateMany({ where: { id: ticketId, organizationId: u.organizationId }, data: { formData } });
    if (!n.count) throw new NotFoundException('Ticket not found');
    return formData;
  }
}

const R = RequirePermissions('desk.read'), W = RequirePermissions('desk.write'), A = RequirePermissions('desk.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('desk') @ApiBearerAuth() @RequireProduct('desk')
@Controller('desk')
export class DeskRoutingController {
  constructor(private s: DeskRoutingService) {}
  @Get('teams') @R teams(@CurrentUser() u: AuthUser) { return this.s.teams(u); }
  @Post('teams') @A addTeam(@CurrentUser() u: AuthUser, @Body() b: TeamDto) { return this.s.saveTeam(u, b); }
  @Put('teams/:id') @A editTeam(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: TeamDto) { return this.s.saveTeam(u, b, id); }
  @Delete('teams/:id') @A removeTeam(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeTeam(u, id); }
  @Post('tickets/:id/team/:teamId') @HttpCode(200) @W assign(@CurrentUser() u: AuthUser, @Id() id: string, @Param('teamId', ParseUUIDPipe) teamId: string) { return this.s.assignTeam(u, id, teamId); }
  @Get('escalation-rules') @R rules(@CurrentUser() u: AuthUser) { return this.s.rules(u); }
  @Post('escalation-rules') @A addRule(@CurrentUser() u: AuthUser, @Body() b: RuleDto) { return this.s.addRule(u, b); }
  @Delete('escalation-rules/:id') @A removeRule(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeRule(u, id); }
  @Get('forms') @R forms(@CurrentUser() u: AuthUser) { return this.s.forms(u); }
  @Post('forms') @A addForm(@CurrentUser() u: AuthUser, @Body() b: TicketFormDto) { return this.s.addForm(u, b); }
  @Delete('forms/:id') @A removeForm(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeForm(u, id); }
  @Put('tickets/:id/form') @W fill(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: TicketFormValuesDto) { return this.s.fill(u, id, b); }
}
