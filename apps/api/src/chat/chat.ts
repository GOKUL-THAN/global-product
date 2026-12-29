import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsISO8601, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct, type AuthUser } from '../common/auth.types';

export class ChannelDto {
  @IsString() @Length(2, 60) name: string;
  @IsOptional() @IsBoolean() isPrivate?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsUUID(undefined, { each: true }) memberIds?: string[];
}
export class DirectDto { @IsUUID() userId: string; }
export class MembersDto { @IsArray() @ArrayMaxSize(200) @IsUUID(undefined, { each: true }) userIds: string[]; }
export class ChatMessageDto { @IsString() @Length(1, 4000) body: string; }
export class AfterQuery { @IsOptional() @IsISO8601() after?: string; }

/** Team chat. Private channels and direct messages are visible to members only, administrators included. */
@Injectable()
export class ChatService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private async members(u: AuthUser, ids: string[]) {
    const unique = [...new Set(ids)];
    if ((await this.prisma.organizationUser.count({ where: { organizationId: u.organizationId, userId: { in: unique }, status: 'ACTIVE' } })) !== unique.length) throw new BadRequestException('Everyone added must be an active member');
    return unique;
  }
  private async channel(u: AuthUser, id: string) {
    const c = await this.prisma.chatChannel.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!c || (c.isPrivate && !c.memberIds.includes(u.id))) throw new NotFoundException('Channel not found');
    return c;
  }
  async people(u: AuthUser) {
    const rows = await this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE' }, select: { userId: true } });
    return this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } });
  }
  async channels(u: AuthUser) {
    const rows = await this.prisma.chatChannel.findMany({ where: { organizationId: u.organizationId, OR: [{ isPrivate: false }, { memberIds: { has: u.id } }] }, orderBy: { name: 'asc' } });
    const [reads, people] = await Promise.all([this.prisma.chatRead.findMany({ where: { userId: u.id, channelId: { in: rows.map((r) => r.id) } } }), this.people(u)]);
    return Promise.all(rows.map(async (c) => ({
      id: c.id, isPrivate: c.isPrivate, isDirect: c.isDirect, joined: c.memberIds.includes(u.id),
      name: c.isDirect ? people.find((p) => p.id === (c.memberIds.find((m) => m !== u.id) ?? u.id))?.fullName ?? 'Former member' : c.name,
      unread: c.memberIds.includes(u.id) ? await this.prisma.chatMessage.count({ where: { channelId: c.id, senderId: { not: u.id }, createdAt: { gt: reads.find((r) => r.channelId === c.id)?.readAt ?? new Date(0) } } }) : 0,
    })));
  }
  async create(u: AuthUser, b: ChannelDto) {
    if (await this.prisma.chatChannel.findFirst({ where: { organizationId: u.organizationId, isDirect: false, name: b.name } })) throw new ConflictException('A channel with that name exists');
    const memberIds = await this.members(u, [u.id, ...(b.memberIds ?? [])]);
    const c = await this.prisma.chatChannel.create({ data: { organizationId: u.organizationId, name: b.name, isPrivate: !!b.isPrivate, memberIds, createdById: u.id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'chat.channel.created', entity: 'chat_channels', entityId: c.id });
    return c;
  }
  async direct(u: AuthUser, userId: string) {
    const memberIds = (await this.members(u, [u.id, userId])).sort();
    const name = `direct:${memberIds.join(':')}`;
    const found = await this.prisma.chatChannel.findFirst({ where: { organizationId: u.organizationId, isDirect: true, name } });
    return found ?? this.prisma.chatChannel.create({ data: { organizationId: u.organizationId, name, isDirect: true, isPrivate: true, memberIds, createdById: u.id } });
  }
  async join(u: AuthUser, id: string) {
    const c = await this.channel(u, id);
    if (!c.memberIds.includes(u.id)) await this.prisma.chatChannel.update({ where: { id }, data: { memberIds: { push: u.id } } });
    return { joined: true };
  }
  async add(u: AuthUser, id: string, userIds: string[]) {
    const c = await this.channel(u, id);
    if (c.isDirect) throw new BadRequestException('A direct message has two people');
    if (!c.memberIds.includes(u.id)) throw new BadRequestException('Join the channel first');
    await this.prisma.chatChannel.update({ where: { id }, data: { memberIds: await this.members(u, [...c.memberIds, ...userIds]) } });
    return { added: true };
  }
  async leave(u: AuthUser, id: string) {
    const c = await this.channel(u, id);
    if (c.isDirect) throw new BadRequestException('A direct message cannot be left');
    await this.prisma.chatChannel.update({ where: { id }, data: { memberIds: c.memberIds.filter((m) => m !== u.id) } });
    return { left: true };
  }
  /** Newest 100, or everything after a time (for polling). Reading marks the channel read. */
  async messages(u: AuthUser, id: string, after?: string) {
    const c = await this.channel(u, id);
    const rows = await this.prisma.chatMessage.findMany({ where: { channelId: id, ...(after ? { createdAt: { gt: new Date(after) } } : {}) }, orderBy: { createdAt: after ? 'asc' : 'desc' }, take: 100 });
    if (!after) rows.reverse();
    if (c.memberIds.includes(u.id)) await this.prisma.chatRead.upsert({ where: { channelId_userId: { channelId: id, userId: u.id } }, create: { channelId: id, userId: u.id, readAt: new Date() }, update: { readAt: new Date() } });
    const names = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.senderId) } }, select: { id: true, fullName: true } });
    return rows.map((r) => ({ id: r.id, body: r.body, createdAt: r.createdAt, mine: r.senderId === u.id, sender: names.find((n) => n.id === r.senderId)?.fullName ?? 'Former member' }));
  }
  async post(u: AuthUser, id: string, body: string) {
    const c = await this.channel(u, id);
    if (!c.memberIds.includes(u.id)) throw new BadRequestException('Join the channel to write in it');
    return this.prisma.chatMessage.create({ data: { organizationId: u.organizationId, channelId: id, senderId: u.id, body } });
  }
  async remove(u: AuthUser, messageId: string) {
    const r = await this.prisma.chatMessage.deleteMany({ where: { id: messageId, organizationId: u.organizationId, senderId: u.id } });
    if (!r.count) throw new NotFoundException('Message not found');
    return { deleted: true };
  }
}

const R = RequirePermissions('chat.read'), W = RequirePermissions('chat.write');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('chat') @ApiBearerAuth() @RequireProduct('chat')
@Controller('chat')
export class ChatController {
  constructor(private s: ChatService) {}
  @Get('people') @R people(@CurrentUser() u: AuthUser) { return this.s.people(u); }
  @Get('channels') @R channels(@CurrentUser() u: AuthUser) { return this.s.channels(u); }
  @Post('channels') @W create(@CurrentUser() u: AuthUser, @Body() b: ChannelDto) { return this.s.create(u, b); }
  @Post('direct') @W @HttpCode(200) direct(@CurrentUser() u: AuthUser, @Body() b: DirectDto) { return this.s.direct(u, b.userId); }
  @Post('channels/:id/join') @W @HttpCode(200) join(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.join(u, id); }
  @Post('channels/:id/leave') @W @HttpCode(200) leave(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.leave(u, id); }
  @Post('channels/:id/members') @W @HttpCode(200) add(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: MembersDto) { return this.s.add(u, id, b.userIds); }
  @Get('channels/:id/messages') @R messages(@CurrentUser() u: AuthUser, @Id() id: string, @Query() q: AfterQuery) { return this.s.messages(u, id, q.after); }
  @Post('channels/:id/messages') @W post(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: ChatMessageDto) { return this.s.post(u, id, b.body); }
  @Delete('messages/:id') @W remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.remove(u, id); }
}
