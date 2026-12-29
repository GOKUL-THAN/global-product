import { BadRequestException, Body, Controller, Delete, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct, type AuthUser } from '../common/auth.types';
import { DriveAccess, VIEW, assertLevel } from './drive-access';

export class RetentionDto {
  /** Older versions beyond this many are removed when a new one is uploaded. */
  @IsOptional() @IsInt() @Min(1) @Max(500) keepVersions?: number;
  /** A file cannot be deleted until it is this many days old. */
  @IsOptional() @IsInt() @Min(1) @Max(3650) keepDays?: number;
}
export class CompareQuery {
  @IsUUID() from: string;
  @IsUUID() to: string;
}

/** Line diff by longest common subsequence. */
export function diffLines(a: string[], b: string[]) {
  const n = a.length, m = b.length;
  const t = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out: { type: 'same' | 'removed' | 'added'; text: string }[] = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { out.push({ type: 'same', text: a[i] }); i++; j++; }
    else if (j >= m || (i < n && t[i + 1][j] >= t[i][j + 1])) out.push({ type: 'removed', text: a[i++] });
    else out.push({ type: 'added', text: b[j++] });
  }
  return out;
}

@Injectable()
export class WorkDriveMoreService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async retention(u: AuthUser) {
    return (await this.prisma.workDriveRetention.findUnique({ where: { organizationId: u.organizationId } })) ?? { keepVersions: null, keepDays: null };
  }
  async saveRetention(u: AuthUser, b: RetentionDto) {
    const data = { keepVersions: b.keepVersions ?? null, keepDays: b.keepDays ?? null };
    const row = await this.prisma.workDriveRetention.upsert({ where: { organizationId: u.organizationId }, create: { organizationId: u.organizationId, ...data }, update: data });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'workdrive.retention.saved', metadata: data });
    return row;
  }

  async compare(u: AuthUser, id: string, q: CompareQuery) {
    const file = await this.prisma.workDriveFile.findFirst({ where: { id, organizationId: u.organizationId }, include: { versions: true } });
    if (!file) throw new NotFoundException('File not found');
    assertLevel((await DriveAccess.load(this.prisma, u)).file(file), VIEW, 'File');
    const [a, b] = [q.from, q.to].map((v) => file.versions.find((x) => x.id === v));
    if (!a || !b) throw new NotFoundException('Version not found');
    if (a.searchText == null || b.searchText == null) throw new BadRequestException('These versions have no readable text to compare');
    const [x, y] = [a.searchText.split(/\r?\n/), b.searchText.split(/\r?\n/)];
    if (x.length > 3000 || y.length > 3000) throw new BadRequestException('Versions over 3,000 lines cannot be compared here');
    const lines = diffLines(x, y);
    return { from: a.versionNo, to: b.versionNo, added: lines.filter((l) => l.type === 'added').length, removed: lines.filter((l) => l.type === 'removed').length, lines };
  }
}

@ApiTags('workdrive') @ApiBearerAuth() @RequireProduct('workdrive')
@Controller('workdrive')
export class WorkDriveMoreController {
  constructor(private s: WorkDriveMoreService) {}
  @Get('retention') @RequirePermissions('workdrive.read') retention(@CurrentUser() u: AuthUser) { return this.s.retention(u); }
  @Put('retention') @RequirePermissions('workdrive.admin') save(@CurrentUser() u: AuthUser, @Body() b: RetentionDto) { return this.s.saveRetention(u, b); }
  @Get('files/:id/compare') @RequirePermissions('workdrive.read') compare(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: CompareQuery) { return this.s.compare(u, id, q); }
}
