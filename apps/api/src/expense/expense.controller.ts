import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { MAX_UPLOAD_BYTES, type UploadedBlob } from '../common/storage.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { ExpenseService } from './expense.service';
import * as d from './expense.dto';

const R = RequirePermissions('expense.read'), W = RequirePermissions('expense.write'), A = RequirePermissions('expense.admin');
type U = AuthUser;
const Id = (n = 'id') => Param(n, ParseUUIDPipe);

// Approving needs only expense.read: the service checks that the caller really is an approver of that claim.
@ApiTags('expense') @ApiBearerAuth() @RequireProduct('expense')
@Controller('expense')
export class ExpenseController {
  constructor(private s: ExpenseService) {}
  @Get('projects') @R projects(@CurrentUser() u: U) { return this.s.projects(u); }
  @Get('report') @A report(@CurrentUser() u: U) { return this.s.report(u); }
  @Get('claims') @R list(@CurrentUser() u: U, @Query() q: d.ClaimQuery) { return this.s.list(u, q); }
  @Post('claims') @W create(@CurrentUser() u: U, @Body() b: d.ClaimDto) { return this.s.create(u, b); }
  @Get('claims/:id') @R get(@CurrentUser() u: U, @Id() id: string) { return this.s.get(u, id); }
  @Patch('claims/:id') @W patch(@CurrentUser() u: U, @Id() id: string, @Body() b: d.ClaimPatchDto) { return this.s.patch(u, id, b); }
  @Delete('claims/:id') @W remove(@CurrentUser() u: U, @Id() id: string) { return this.s.remove(u, id); }
  @Post('claims/:id/lines') @W addLine(@CurrentUser() u: U, @Id() id: string, @Body() b: d.ExpenseLineDto) { return this.s.addLine(u, id, b); }
  @Delete('claims/:id/lines/:lineId') @W delLine(@CurrentUser() u: U, @Id() id: string, @Id('lineId') line: string) { return this.s.removeLine(u, id, line); }
  @Post('claims/:id/lines/:lineId/receipt') @W @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  upload(@CurrentUser() u: U, @Id() id: string, @Id('lineId') line: string, @UploadedFile() f?: UploadedBlob) { return this.s.attachReceipt(u, id, line, f); }
  @Get('claims/:id/lines/:lineId/receipt') @R receipt(@CurrentUser() u: U, @Id() id: string, @Id('lineId') line: string) { return this.s.receipt(u, id, line); }
  @Post('claims/:id/submit') @W @HttpCode(200) submit(@CurrentUser() u: U, @Id() id: string) { return this.s.submit(u, id); }
  @Post('claims/:id/decision') @R @HttpCode(200) decide(@CurrentUser() u: U, @Id() id: string, @Body() b: d.ClaimDecisionDto) { return this.s.decide(u, id, b); }
  @Post('claims/:id/reimburse') @R @HttpCode(200) pay(@CurrentUser() u: U, @Id() id: string, @Body() b: d.ReimburseDto) { return this.s.reimburse(u, id, b); }
}
