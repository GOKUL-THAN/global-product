import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CampaignsService } from './campaigns.service';
import * as d from './campaign.dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const R = RequirePermissions('campaigns.read');
const W = RequirePermissions('campaigns.write');
const A = RequirePermissions('campaigns.admin');
type U = AuthUser;

// Static routes must be declared before the `:id` param route so Express matches them first.
@ApiTags('campaigns') @ApiBearerAuth() @RequireProduct('campaigns')
@Controller('campaigns')
export class CampaignsController {
  constructor(private s: CampaignsService) {}

  // campaigns (list first)
  @Get() @R list(@CurrentUser() u: U, @Query() q: d.CampaignListQuery) { return this.s.list(u, q); }
  @Get('analytics') @R analytics(@CurrentUser() u: U) { return this.s.analytics(u); }

  // templates
  @Get('templates') @R templates(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.listTemplates(u, q); }

  // segments
  @Get('segments') @R segments(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.listSegments(u, q); }

  // campaign by id (param route — must come after static routes above)
  @Get(':id') @R get(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.get(u, id); }
  @Post() @W create(@CurrentUser() u: U, @Body() b: d.CampaignDto) { return this.s.create(u, b); }
  @Patch(':id') @W update(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.CampaignPatchDto) { return this.s.update(u, id, b); }
  @Delete(':id') @W remove(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
  @Post(':id/send') @W send(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.SendCampaignDto) { return this.s.sendCampaign(u, { ...b, campaignId: id }); }

  // templates (mutating)
  @Post('templates') @W createTemplate(@CurrentUser() u: U, @Body() b: d.TemplateDto) { return this.s.createTemplate(u, b); }
  @Patch('templates/:id') @W updateTemplate(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.TemplatePatchDto) { return this.s.updateTemplate(u, id, b); }
  @Delete('templates/:id') @W removeTemplate(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeTemplate(u, id); }

  // segments (mutating)
  @Post('segments') @W createSegment(@CurrentUser() u: U, @Body() b: d.SegmentDto) { return this.s.createSegment(u, b); }
  @Patch('segments/:id') @W updateSegment(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.SegmentPatchDto) { return this.s.updateSegment(u, id, b); }
  @Delete('segments/:id') @W removeSegment(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeSegment(u, id); }
  @Post('segments/:id/refresh') @W refreshSegment(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.refreshSegmentMembers(u, id); }

  // Recording events by hand or from an import. Recipients' own opens and clicks use signed links (see tracking.ts).
  @Post('events/track') @W track(@CurrentUser() u: U, @Body() b: d.CampaignEventDto) { return this.s.trackEvent(u, b.campaignId, b); }
  @Post('bounces') @W bounces(@CurrentUser() u: U, @Body() b: d.BounceDto) { return this.s.bounces(u, b.emails); }
}
