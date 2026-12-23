import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import * as d from './admin.dto';
import { InviteDto } from '../auth/dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(private s: AdminService) {}

  @Get('organization') @RequirePermissions('admin.users.read') org(@CurrentUser() u: AuthUser) { return this.s.organization(u); }
  @Patch('organization') @RequirePermissions('admin.organization.manage') updOrg(@CurrentUser() u: AuthUser, @Body() b: d.UpdateOrgDto) { return this.s.updateOrganization(u, b); }
  @Get('usage') @RequirePermissions('admin.users.read') usage(@CurrentUser() u: AuthUser) { return this.s.usage(u); }

  @Get('users') @RequirePermissions('admin.users.read') users(@CurrentUser() u: AuthUser, @Query() q: d.PageDto) { return this.s.listUsers(u, q); }
  @Post('invitations') @RequirePermissions('admin.users.manage') invite(@CurrentUser() u: AuthUser, @Body() b: InviteDto) { return this.s.invite(u, b); }
  @Get('invitations') @RequirePermissions('admin.users.read') invites(@CurrentUser() u: AuthUser) { return this.s.listInvitations(u); }
  @Patch('users/:id/status') @RequirePermissions('admin.users.manage')
  status(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.StatusDto) { return this.s.setStatus(u, id, b.status); }
  @Put('users/:id/roles') @RequirePermissions('admin.roles.manage')
  setRoles(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.SetRolesDto) { return this.s.setRoles(u, id, b.roleIds); }
  @Put('users/:id/products') @RequirePermissions('admin.products.manage')
  setProducts(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.SetProductsDto) { return this.s.setProducts(u, id, b.products); }

  @Get('roles') @RequirePermissions('admin.users.read') roles(@CurrentUser() u: AuthUser) { return this.s.roles(u); }
  @Post('roles') @RequirePermissions('admin.roles.manage') createRole(@CurrentUser() u: AuthUser, @Body() b: d.CreateRoleDto) { return this.s.createRole(u, b); }
  @Delete('roles/:id') @RequirePermissions('admin.roles.manage') delRole(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteRole(u, id); }

  @Get('products') @RequirePermissions('admin.users.read') products(@CurrentUser() u: AuthUser) { return this.s.products(u); }
  @Post('products/:key/activate') @RequirePermissions('admin.products.manage') act(@CurrentUser() u: AuthUser, @Param('key') k: string) { return this.s.setProductStatus(u, k, 'ACTIVE'); }
  @Post('products/:key/deactivate') @RequirePermissions('admin.products.manage') deact(@CurrentUser() u: AuthUser, @Param('key') k: string) { return this.s.setProductStatus(u, k, 'DEACTIVATED'); }

  @Get('audit-logs') @RequirePermissions('admin.audit.read') audit(@CurrentUser() u: AuthUser, @Query() q: d.PageDto) { return this.s.auditLogs(u, q); }

  @Get('mail-log') @RequirePermissions('admin.audit.read') mailLog(@CurrentUser() u: AuthUser, @Query() q: d.PageDto) { return this.s.mailLog(u, q); }
  @Post('mail-log/:id/retry') @RequirePermissions('admin.organization.manage') retryMail(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.retryMail(u, id); }

  @Get('api-keys') @RequirePermissions('admin.apikeys.manage') keys(@CurrentUser() u: AuthUser) { return this.s.listApiKeys(u); }
  @Post('api-keys') @RequirePermissions('admin.apikeys.manage') mkKey(@CurrentUser() u: AuthUser, @Body() b: d.ApiKeyDto) { return this.s.createApiKey(u, b); }
  @Delete('api-keys/:id') @RequirePermissions('admin.apikeys.manage') rmKey(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.revokeApiKey(u, id); }
}
