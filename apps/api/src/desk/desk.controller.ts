import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DeskService } from './desk.service';
import * as d from './desk.dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const R = RequirePermissions('desk.read'), W = RequirePermissions('desk.write'), A = RequirePermissions('desk.admin');
type U = AuthUser;
const Id = (n = 'id') => Param(n, ParseUUIDPipe);

@ApiTags('desk') @ApiBearerAuth() @RequireProduct('desk')
@Controller('desk')
export class DeskController {
  constructor(private s: DeskService) {}
  // CRM → Desk: needs access to both products, since it reveals CRM email addresses' ticket history.
  @Get('customer-history') @RequirePermissions('desk.read', 'crm.read') history(@CurrentUser() u: U, @Query('contactId') contactId?: string, @Query('accountId') accountId?: string) { return this.s.customerHistory(u, contactId, accountId); }
  @Get('dashboard') @R dash(@CurrentUser() u: U) { return this.s.dashboard(u); }
  @Get('reports/summary') @R rep(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.report(u, q); }
  @Get('agents') @R agents(@CurrentUser() u: U) { return this.s.agents(u); }

  @Get('tickets') @R list(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.list(u, q); }
  @Post('tickets') @W create(@CurrentUser() u: U, @Body() b: d.TicketDto) { return this.s.create(u, b); }
  @Get('tickets/:id') @R get(@CurrentUser() u: U, @Id() id: string) { return this.s.get(u, id); }
  @Patch('tickets/:id') @W patch(@CurrentUser() u: U, @Id() id: string, @Body() b: d.TicketPatchDto) { return this.s.patch(u, id, b); }
  @Post('tickets/:id/assign') @W assign(@CurrentUser() u: U, @Id() id: string, @Body() b: d.AssignDto) { return this.s.assign(u, id, b); }
  @Post('tickets/:id/status') @W status(@CurrentUser() u: U, @Id() id: string, @Body() b: d.StatusDto) { return this.s.setStatus(u, id, b); }
  @Post('tickets/:id/split') @W split(@CurrentUser() u: U, @Id() id: string, @Body() b: d.SplitDto) { return this.s.split(u, id, b); }
  @Post('tickets/:id/messages') @W msg(@CurrentUser() u: U, @Id() id: string, @Body() b: d.MessageDto) { return this.s.addMessage(u, id, b); }

  @Get('sla') @R sla(@CurrentUser() u: U) { return this.s.slaGet(u); }
  @Put('sla') @A putSla(@CurrentUser() u: U, @Body() b: d.SlaDto) { return this.s.slaPut(u, b); }
  @Get('canned') @W canned(@CurrentUser() u: U) { return this.s.canned(u); }
  @Post('canned') @W mkCanned(@CurrentUser() u: U, @Body() b: d.CannedDto) { return this.s.cannedCreate(u, b); }
  @Delete('canned/:id') @W delCanned(@CurrentUser() u: U, @Id() id: string) { return this.s.cannedDelete(u, id); }
  @Get('articles') @R arts(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.articles(u, q); }
  @Post('articles') @W mkArt(@CurrentUser() u: U, @Body() b: d.ArticleDto) { return this.s.articleCreate(u, b); }
  @Get('articles/:id') @R art(@CurrentUser() u: U, @Id() id: string) { return this.s.article(u, id); }
  @Patch('articles/:id') @W patchArt(@CurrentUser() u: U, @Id() id: string, @Body() b: d.ArticlePatchDto) { return this.s.articlePatch(u, id, b); }
  @Delete('articles/:id') @A delArt(@CurrentUser() u: U, @Id() id: string) { return this.s.articleDelete(u, id); }
}
