import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { MAX_UPLOAD_BYTES, type UploadedBlob } from '../common/storage.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { RecruitService } from './recruit.service';
import * as d from './recruit.dto';

const R = RequirePermissions('recruit.read'), W = RequirePermissions('recruit.write');
type U = AuthUser;
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('recruit') @ApiBearerAuth() @RequireProduct('recruit')
@Controller('recruit')
export class RecruitController {
  constructor(private s: RecruitService) {}
  @Get('interviewers') @W interviewers(@CurrentUser() u: U) { return this.s.interviewers(u); }
  @Get('departments') @R departments(@CurrentUser() u: U) { return this.s.departments(u); }
  @Get('report') @R report(@CurrentUser() u: U) { return this.s.report(u); }
  @Get('jobs') @R jobs(@CurrentUser() u: U) { return this.s.jobs(u); }
  @Post('jobs') @W createJob(@CurrentUser() u: U, @Body() b: d.JobDto) { return this.s.createJob(u, b); }
  @Patch('jobs/:id') @W patchJob(@CurrentUser() u: U, @Id() id: string, @Body() b: d.JobPatchDto) { return this.s.patchJob(u, id, b); }
  @Get('candidates') @R candidates(@CurrentUser() u: U, @Query() q: d.RecQuery) { return this.s.candidates(u, q); }
  @Patch('candidates/:id') @W patchCandidate(@CurrentUser() u: U, @Id() id: string, @Body() b: d.CandidatePatchDto) { return this.s.patchCandidate(u, id, b); }
  @Post('candidates') @W createCandidate(@CurrentUser() u: U, @Body() b: d.CandidateDto) { return this.s.createCandidate(u, b); }
  @Post('candidates/:id/resume') @W @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  upload(@CurrentUser() u: U, @Id() id: string, @UploadedFile() f?: UploadedBlob) { return this.s.uploadResume(u, id, f); }
  @Get('candidates/:id/resume') @R resume(@CurrentUser() u: U, @Id() id: string) { return this.s.resume(u, id); }
  @Get('applications') @R applications(@CurrentUser() u: U, @Query() q: d.RecQuery) { return this.s.applications(u, q); }
  @Post('applications') @W apply(@CurrentUser() u: U, @Body() b: d.ApplicationDto) { return this.s.apply(u, b); }
  @Get('applications/:id') @R application(@CurrentUser() u: U, @Id() id: string) { return this.s.application(u, id); }
  @Post('applications/:id/stage') @W @HttpCode(200) stage(@CurrentUser() u: U, @Id() id: string, @Body() b: d.StageDto) { return this.s.setStage(u, id, b); }
  @Post('applications/:id/interviews') @W schedule(@CurrentUser() u: U, @Id() id: string, @Body() b: d.InterviewDto) { return this.s.schedule(u, id, b); }
  @Post('applications/:id/hire') @W @HttpCode(200) hire(@CurrentUser() u: U, @Id() id: string, @Body() b: d.HireDto) { return this.s.hire(u, id, b); }
  @Post('interviews/:id/feedback') @R @HttpCode(200) feedback(@CurrentUser() u: U, @Id() id: string, @Body() b: d.FeedbackDto) { return this.s.feedback(u, id, b); }
}
