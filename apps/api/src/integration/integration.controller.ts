import { Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/guards';
import { RequirePermissions } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { OutboxService } from './outbox.service';

@ApiTags('integration') @ApiBearerAuth()
@Controller('admin/integration-events')
export class IntegrationController {
  constructor(private outbox: OutboxService) {}
  @Get() @RequirePermissions('admin.audit.read')
  list(@CurrentUser() u: AuthUser, @Query('status') status?: string, @Query('page') page?: string) { return this.outbox.list(u.organizationId, status, Math.max(1, Number(page) || 1)); }
  @Post(':id/retry') @RequirePermissions('admin.organization.manage')
  retry(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.outbox.retry(u.organizationId, id); }
}
