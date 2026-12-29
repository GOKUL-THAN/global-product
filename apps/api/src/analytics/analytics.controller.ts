import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import * as d from './analytics.dto';
import { TimeZoneDto } from './analytics.dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const R = RequirePermissions('analytics.read');
type U = AuthUser;
const id = () => Param('id', ParseUUIDPipe);

// Every metric is additionally limited to the viewer's own access to the metric's product (see catalog.ts).
@ApiTags('analytics') @ApiBearerAuth() @RequireProduct('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(private s: AnalyticsService) {}
  @Get('catalog') @R catalog(@CurrentUser() u: U) { return this.s.catalog(u); }
  @Get('overview') @R overview(@CurrentUser() u: U) { return this.s.overview(u); }
  @Get('query') @R query(@CurrentUser() u: U, @Query() q: d.QueryDto) { return this.s.query(u, q); }
  @Get('settings') @R async settings(@CurrentUser() u: U) { return { timeZone: await this.s.timeZone(u) }; }
  @Put('settings') @RequirePermissions('analytics.admin') save(@CurrentUser() u: U, @Body() b: TimeZoneDto) { return this.s.setTimeZone(u, b.timeZone); }
  @Get('export.pdf') @R async pdf(@CurrentUser() u: U, @Query() q: d.QueryDto) { return new StreamableFile(await this.s.exportPdf(u, q), { type: 'application/pdf', disposition: 'attachment; filename="analytics.pdf"' }); }
  @Get('export') @R @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="analytics.csv"') exp(@CurrentUser() u: U, @Query() q: d.QueryDto) { return this.s.exportCsv(u, q); }
  @Get('dashboards') @R dashboards(@CurrentUser() u: U) { return this.s.dashboards(u); }
  @Post('dashboards') @R mk(@CurrentUser() u: U, @Body() b: d.DashboardDto) { return this.s.createDashboard(u, b); }
  @Get('dashboards/:id') @R get(@CurrentUser() u: U, @id() i: string) { return this.s.dashboard(u, i); }
  @Patch('dashboards/:id') @R patch(@CurrentUser() u: U, @id() i: string, @Body() b: d.DashboardPatchDto) { return this.s.patchDashboard(u, i, b); }
  @Delete('dashboards/:id') @R del(@CurrentUser() u: U, @id() i: string) { return this.s.deleteDashboard(u, i); }
}
