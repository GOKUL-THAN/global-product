import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { MailService } from '../common/mail.service';
import { NotificationService } from '../common/notification.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct, type AuthUser } from '../common/auth.types';

export class BookingServiceDto {
  @IsString() @Length(2, 80) name: string;
  @IsInt() @Min(5) @Max(480) durationMinutes: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID(undefined, { each: true }) staffIds: string[];
  /** 0 = Sunday. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) weekdays: number[];
  /** Minutes after local midnight. */
  @IsInt() @Min(0) @Max(1439) startMinute: number;
  @IsInt() @Min(1) @Max(1440) endMinute: number;
  /** Local time minus UTC, e.g. 330 for India. */
  @IsInt() @Min(-720) @Max(840) utcOffsetMinutes: number;
  @IsOptional() @IsBoolean() active?: boolean;
}
export class DayQuery { @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string; }
export class BookDto {
  @IsISO8601() startAt: string;
  @IsString() @Length(2, 80) name: string;
  @IsEmail() email: string;
  @IsOptional() @IsString() @Length(0, 500) notes?: string;
}
export class BookingStatusDto { @IsIn(['CANCELLED', 'COMPLETED', 'NO_SHOW']) status: string; }

const MIN = 60_000, DAY = 86_400_000;

@Injectable()
export class BookingsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private mail: MailService, private notices: NotificationService) {}

  private async check(u: AuthUser, b: BookingServiceDto) {
    if (b.endMinute - b.startMinute < b.durationMinutes) throw new BadRequestException('Opening hours are shorter than one appointment');
    if ((await this.prisma.organizationUser.count({ where: { organizationId: u.organizationId, userId: { in: b.staffIds }, status: 'ACTIVE' } })) !== new Set(b.staffIds).size) throw new BadRequestException('Staff must be active members');
  }
  services(u: AuthUser) { return this.prisma.bookingService.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' } }); }
  async create(u: AuthUser, b: BookingServiceDto) {
    await this.check(u, b);
    const row = await this.prisma.bookingService.create({ data: { ...b, organizationId: u.organizationId, publicToken: randomBytes(18).toString('base64url') } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'bookings.service.created', entity: 'booking_services', entityId: row.id });
    return row;
  }
  async update(u: AuthUser, id: string, b: BookingServiceDto) {
    await this.check(u, b);
    const r = await this.prisma.bookingService.updateMany({ where: { id, organizationId: u.organizationId }, data: b });
    if (!r.count) throw new NotFoundException('Service not found');
    return this.prisma.bookingService.findUnique({ where: { id } });
  }
  list(u: AuthUser) {
    return this.prisma.booking.findMany({ where: { organizationId: u.organizationId, startAt: { gte: new Date(Date.now() - 30 * DAY) } }, orderBy: { startAt: 'asc' }, take: 500 });
  }
  async setStatus(u: AuthUser, id: string, status: string) {
    const r = await this.prisma.booking.updateMany({ where: { id, organizationId: u.organizationId, status: 'BOOKED' }, data: { status } });
    if (!r.count) throw new ConflictException('This booking is not open');
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `bookings.${status.toLowerCase()}`, entity: 'bookings', entityId: id });
    return { status };
  }

  private async byToken(token: string) {
    const s = await this.prisma.bookingService.findFirst({ where: { publicToken: token, active: true } });
    if (!s) throw new NotFoundException('This booking page is not available');
    return s;
  }
  /** Free start times on a local date, each with the staff member who would take it. */
  private async slots(s: Awaited<ReturnType<BookingsService['byToken']>>, date: string, db: Pick<PrismaService, 'booking' | 'organizationUser'> = this.prisma) {
    const midnight = Date.parse(`${date}T00:00:00Z`);
    if (Number.isNaN(midnight) || !s.weekdays.includes(new Date(midnight).getUTCDay())) return [];
    const base = midnight - s.utcOffsetMinutes * MIN;
    const staff = (await db.organizationUser.findMany({ where: { organizationId: s.organizationId, userId: { in: s.staffIds }, status: 'ACTIVE' }, select: { userId: true } })).map((m) => m.userId);
    // Across every service: a person cannot be in two places.
    const busy = await db.booking.findMany({ where: { organizationId: s.organizationId, staffId: { in: staff }, status: 'BOOKED', startAt: { lt: new Date(base + DAY) }, endAt: { gt: new Date(base) } } });
    const out: { startAt: string; staffId: string }[] = [];
    for (let m = s.startMinute; m + s.durationMinutes <= s.endMinute; m += s.durationMinutes) {
      const start = base + m * MIN, end = start + s.durationMinutes * MIN;
      if (start <= Date.now()) continue;
      const free = staff.filter((id) => !busy.some((b) => b.staffId === id && b.startAt.getTime() < end && b.endAt.getTime() > start));
      const load = (id: string) => busy.filter((b) => b.staffId === id).length;
      if (free.length) out.push({ startAt: new Date(start).toISOString(), staffId: free.sort((a, b) => load(a) - load(b))[0] });
    }
    return out;
  }
  async publicView(token: string, date?: string) {
    const s = await this.byToken(token);
    const org = await this.prisma.organization.findUnique({ where: { id: s.organizationId }, select: { name: true } });
    return { business: org?.name, name: s.name, durationMinutes: s.durationMinutes, weekdays: s.weekdays, slots: date ? (await this.slots(s, date)).map((x) => x.startAt) : [] };
  }
  async book(token: string, b: BookDto) {
    const s = await this.byToken(token);
    const start = new Date(b.startAt);
    const localDate = new Date(start.getTime() + s.utcOffsetMinutes * MIN).toISOString().slice(0, 10);
    if (start.getTime() > Date.now() + 120 * DAY) throw new BadRequestException('Bookings open 120 days ahead');
    const row = await this.prisma.$transaction(async (tx) => {
      // Serialises bookings per organization so one slot cannot be taken twice.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + s.organizationId}))`;
      const slot = (await this.slots(s, localDate, tx as unknown as PrismaService)).find((x) => x.startAt === start.toISOString());
      if (!slot) throw new ConflictException('That time is no longer free');
      return tx.booking.create({ data: { organizationId: s.organizationId, serviceId: s.id, staffId: slot.staffId, name: b.name, email: b.email.toLowerCase(), notes: b.notes, startAt: start, endAt: new Date(start.getTime() + s.durationMinutes * MIN) } });
    });
    const when = new Date(start.getTime() + s.utcOffsetMinutes * MIN).toISOString().slice(0, 16).replace('T', ' ');
    await this.notices.notify(s.organizationId, [row.staffId], { title: `New booking: ${s.name}`, body: `${b.name} at ${when}`, link: '/bookings' });
    await this.mail.send({ organizationId: s.organizationId, to: row.email, subject: `Your booking: ${s.name}`, text: `Hello ${b.name},\n\nYou are booked for ${s.name} on ${when}.` }, { retry: false });
    return { id: row.id, startAt: row.startAt };
  }
}

const R = RequirePermissions('bookings.read'), W = RequirePermissions('bookings.write');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('bookings') @ApiBearerAuth() @RequireProduct('bookings')
@Controller('bookings')
export class BookingsController {
  constructor(private s: BookingsService) {}
  @Get('services') @R services(@CurrentUser() u: AuthUser) { return this.s.services(u); }
  @Post('services') @W create(@CurrentUser() u: AuthUser, @Body() b: BookingServiceDto) { return this.s.create(u, b); }
  @Patch('services/:id') @W update(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: BookingServiceDto) { return this.s.update(u, id, b); }
  @Get() @R list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post(':id/status') @W @HttpCode(200) status(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: BookingStatusDto) { return this.s.setStatus(u, id, b.status); }
}

@ApiTags('public') @Controller('public/bookings')
export class PublicBookingsController {
  constructor(private s: BookingsService) {}
  @Public() @Get(':token') view(@Param('token') t: string) { return this.s.publicView(t); }
  @Public() @Get(':token/slots') slots(@Param('token') t: string, @Query() q: DayQuery) { return this.s.publicView(t, q.date); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post(':token') @HttpCode(200) book(@Param('token') t: string, @Body() b: BookDto) { return this.s.book(t, b); }
}
