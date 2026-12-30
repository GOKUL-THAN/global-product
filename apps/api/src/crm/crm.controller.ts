import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CrmService } from './crm.service';
import { CrmPipelineService } from './pipelines';
import { CrmQuotesService } from './quotes.service';
import * as q from './quotes.dto';
import * as d from './crm.dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const R = RequirePermissions('crm.read');
const W = RequirePermissions('crm.write');
const A = RequirePermissions('crm.admin');
type U = AuthUser;
const id = () => Param('id', ParseUUIDPipe);

@ApiTags('crm') @ApiBearerAuth() @RequireProduct('crm')
@Controller('crm')
export class CrmController {
  constructor(private s: CrmService, private qs: CrmQuotesService, private ps: CrmPipelineService) {}
  @Get('quotes') @R quotes(@CurrentUser() u: U, @Query() x: q.QuoteListQ) { return this.qs.list(u, x); }
  @Post('quotes') @W mkQuote(@CurrentUser() u: U, @Body() b: q.QuoteDto) { return this.qs.create(u, b); }
  @Get('quotes/:id') @R quote(@CurrentUser() u: U, @id() i: string) { return this.qs.get(u, i); }
  @Patch('quotes/:id') @W upQuote(@CurrentUser() u: U, @id() i: string, @Body() b: q.QuotePatchDto) { return this.qs.update(u, i, b); }
  @Delete('quotes/:id') @W rmQuote(@CurrentUser() u: U, @id() i: string) { return this.qs.remove(u, i); }
  @Post('quotes/:id/duplicate') @W dupQuote(@CurrentUser() u: U, @id() i: string) { return this.qs.duplicate(u, i); }
  @Post('quotes/:id/revise') @W reviseQuote(@CurrentUser() u: U, @id() i: string) { return this.qs.revise(u, i); }
  @Post('quotes/:id/send') @W sendQuote(@CurrentUser() u: U, @id() i: string) { return this.qs.send(u, i); }
  @Post('quotes/:id/accept') @W okQuote(@CurrentUser() u: U, @id() i: string, @Body() b: q.DecisionDto) { return this.qs.accept(u, i, b); }
  @Post('quotes/:id/reject') @W noQuote(@CurrentUser() u: U, @id() i: string, @Body() b: q.RejectDto) { return this.qs.reject(u, i, b); }

  @Get('dashboard') @R dashboard(@CurrentUser() u: U) { return this.s.dashboard(u); }
  @Get('pipeline') @R pipeline(@CurrentUser() u: U, @Query('pipelineId', new ParseUUIDPipe({ optional: true })) p?: string) { return this.s.pipeline(u, p); }
  @Get('pipelines') @R pipelines(@CurrentUser() u: U) { return this.ps.list(u); }
  @Post('pipelines') @A mkPipeline(@CurrentUser() u: U, @Body() b: d.PipelineDto) { return this.ps.create(u, b); }
  @Patch('pipelines/:id') @A upPipeline(@CurrentUser() u: U, @id() i: string, @Body() b: d.PipelineDto) { return this.ps.update(u, i, b); }
  @Delete('pipelines/:id') @A rmPipeline(@CurrentUser() u: U, @id() i: string) { return this.ps.remove(u, i); }
  @Get('forecast') @R forecast(@CurrentUser() u: U) { return this.s.forecast(u); }

  // leads
  @Get('leads') @R leads(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.list(u, 'lead', q); }
  @Get('leads/export') @R async exp(@CurrentUser() u: U, @Res() res: Response) { res.type('text/csv').attachment('leads.csv').send(await this.s.exportCsv(u, 'lead')); }
  @Post('leads/import') @W impLeads(@CurrentUser() u: U, @Body() b: d.ImportDto) { return this.s.importCsv(u, 'lead', b.csv); }
  @Post('leads/assign') @W assign(@CurrentUser() u: U, @Body() b: d.AssignDto) { return this.s.assign(u, b); }
  @Post('leads/merge') @W mergeL(@CurrentUser() u: U, @Body() b: d.MergeDto) { return this.s.merge(u, 'lead', b.keepId, b.mergeId); }
  @Post('contacts/merge') @W mergeC(@CurrentUser() u: U, @Body() b: d.MergeDto) { return this.s.merge(u, 'contact', b.keepId, b.mergeId); }
  @Get('leads/duplicates') @R dupL(@CurrentUser() u: U) { return this.s.duplicates(u, 'lead'); }
  @Get('leads/:id') @R lead(@CurrentUser() u: U, @id() i: string) { return this.s.get(u, 'lead', i); }
  @Post('leads') @W mkLead(@CurrentUser() u: U, @Body() b: d.LeadDto) { return this.s.create(u, 'lead', b); }
  @Patch('leads/:id') @W upLead(@CurrentUser() u: U, @id() i: string, @Body() b: d.LeadPatchDto) { return this.s.update(u, 'lead', i, b); }
  @Delete('leads/:id') @W rmLead(@CurrentUser() u: U, @id() i: string) { return this.s.remove(u, 'lead', i); }
  @Post('leads/:id/convert') @W convert(@CurrentUser() u: U, @id() i: string, @Body() b: d.ConvertDto) { return this.s.convertLead(u, i, b); }

  // contacts
  @Get('contacts') @R contacts(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.list(u, 'contact', q); }
  @Get('contacts/export') @R async expC(@CurrentUser() u: U, @Res() res: Response) { res.type('text/csv').attachment('contacts.csv').send(await this.s.exportCsv(u, 'contact')); }
  @Post('contacts/import') @W impContacts(@CurrentUser() u: U, @Body() b: d.ImportDto) { return this.s.importCsv(u, 'contact', b.csv); }
  @Get('contacts/duplicates') @R dupC(@CurrentUser() u: U) { return this.s.duplicates(u, 'contact'); }
  @Get('contacts/:id') @R contact(@CurrentUser() u: U, @id() i: string) { return this.s.get(u, 'contact', i); }
  @Post('contacts') @W mkContact(@CurrentUser() u: U, @Body() b: d.ContactDto) { return this.s.create(u, 'contact', b); }
  @Patch('contacts/:id') @W upContact(@CurrentUser() u: U, @id() i: string, @Body() b: d.ContactPatchDto) { return this.s.update(u, 'contact', i, b); }
  @Delete('contacts/:id') @W rmContact(@CurrentUser() u: U, @id() i: string) { return this.s.remove(u, 'contact', i); }

  // accounts
  @Get('accounts') @R accounts(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.list(u, 'account', q); }
  @Get('accounts/:id') @R account(@CurrentUser() u: U, @id() i: string) { return this.s.get(u, 'account', i); }
  @Post('accounts') @W mkAccount(@CurrentUser() u: U, @Body() b: d.AccountDto) { return this.s.create(u, 'account', b); }
  @Patch('accounts/:id') @W upAccount(@CurrentUser() u: U, @id() i: string, @Body() b: d.AccountPatchDto) { return this.s.update(u, 'account', i, b); }
  @Delete('accounts/:id') @W rmAccount(@CurrentUser() u: U, @id() i: string) { return this.s.remove(u, 'account', i); }

  // deals
  @Get('deals') @R deals(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.list(u, 'deal', q); }
  @Get('deals/:id') @R deal(@CurrentUser() u: U, @id() i: string) { return this.s.get(u, 'deal', i); }
  @Post('deals') @W mkDeal(@CurrentUser() u: U, @Body() b: d.DealDto) { return this.s.create(u, 'deal', b); }
  @Patch('deals/:id') @W upDeal(@CurrentUser() u: U, @id() i: string, @Body() b: d.DealPatchDto) { return this.s.update(u, 'deal', i, b); }
  @Post('deals/:id/stage') @W stage(@CurrentUser() u: U, @id() i: string, @Body() b: d.StageDto) { return this.s.setStage(u, i, b); }
  @Delete('deals/:id') @W rmDeal(@CurrentUser() u: U, @id() i: string) { return this.s.remove(u, 'deal', i); }

  // activities
  @Get('activities') @R acts(@CurrentUser() u: U, @Query() q: d.ActivityQuery) { return this.s.listActivities(u, q); }
  @Post('activities') @W mkAct(@CurrentUser() u: U, @Body() b: d.ActivityDto) { return this.s.createActivity(u, b); }
  @Post('activities/:id/complete') @W done(@CurrentUser() u: U, @id() i: string) { return this.s.completeActivity(u, i); }
  @Delete('activities/:id') @W rmAct(@CurrentUser() u: U, @id() i: string) { return this.s.deleteActivity(u, i); }

  // custom fields (admin)
  @Get('custom-fields') @R fields(@CurrentUser() u: U) { return this.s.listFields(u); }
  @Post('custom-fields') @A mkField(@CurrentUser() u: U, @Body() b: d.CustomFieldDto) { return this.s.createField(u, b); }
  @Delete('custom-fields/:id') @A rmField(@CurrentUser() u: U, @id() i: string) { return this.s.deleteField(u, i); }
}
