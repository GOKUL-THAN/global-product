import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ProjectsService } from './projects.service';
import * as d from './projects.dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const R = RequirePermissions('projects.read'), W = RequirePermissions('projects.write'), A = RequirePermissions('projects.admin');
type U = AuthUser;
const Id = (n = 'id') => Param(n, ParseUUIDPipe);

// Fine-grained rules (membership, project manager, assignee) are enforced in the service; static routes come before :id.
@ApiTags('projects') @ApiBearerAuth() @RequireProduct('projects')
@Controller('projects')
export class ProjectsController {
  constructor(private s: ProjectsService) {}
  @Get('dashboard') @R dash(@CurrentUser() u: U) { return this.s.dashboard(u); }
  @Get('people') @R people(@CurrentUser() u: U) { return this.s.people(u); }
  @Get('reports/utilization') @A util(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.utilization(u, q); }

  @Get('tasks/mine') @R mine(@CurrentUser() u: U) { return this.s.myTasks(u); }
  @Get('tasks/:taskId') @R task(@CurrentUser() u: U, @Id('taskId') t: string) { return this.s.getTask(u, t); }
  @Patch('tasks/:taskId') @R patchTask(@CurrentUser() u: U, @Id('taskId') t: string, @Body() b: d.TaskPatchDto) { return this.s.patchTask(u, t, b); }
  @Delete('tasks/:taskId') @R delTask(@CurrentUser() u: U, @Id('taskId') t: string) { return this.s.deleteTask(u, t); }
  @Post('tasks/:taskId/comments') @R comment(@CurrentUser() u: U, @Id('taskId') t: string, @Body() b: d.CommentDto) { return this.s.comment(u, t, b); }

  @Get('time') @R time(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.timeList(u, q); }
  @Post('time') @R mkTime(@CurrentUser() u: U, @Body() b: d.TimeDto) { return this.s.timeCreate(u, b); }
  @Post('time/submit') @R submit(@CurrentUser() u: U, @Body() b: d.IdsDto) { return this.s.timeSubmit(u, b); }
  @Post('time/review') @R review(@CurrentUser() u: U, @Body() b: d.ReviewDto) { return this.s.timeReview(u, b); }
  @Patch('time/:id') @R patchTime(@CurrentUser() u: U, @Id() i: string, @Body() b: d.TimePatchDto) { return this.s.timePatch(u, i, b); }
  @Delete('time/:id') @R delTime(@CurrentUser() u: U, @Id() i: string) { return this.s.timeDelete(u, i); }

  @Get() @R list(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.list(u, q); }
  @Post() @W create(@CurrentUser() u: U, @Body() b: d.ProjectDto) { return this.s.create(u, b); }
  @Get(':id') @R get(@CurrentUser() u: U, @Id() i: string) { return this.s.get(u, i); }
  @Patch(':id') @R patch(@CurrentUser() u: U, @Id() i: string, @Body() b: d.ProjectPatchDto) { return this.s.patch(u, i, b); }
  @Get(':id/summary') @R summary(@CurrentUser() u: U, @Id() i: string) { return this.s.summary(u, i); }
  @Post(':id/members') @R addMember(@CurrentUser() u: U, @Id() i: string, @Body() b: d.MemberDto) { return this.s.addMember(u, i, b); }
  @Patch(':id/members/:userId') @R upMember(@CurrentUser() u: U, @Id() i: string, @Id('userId') m: string, @Body() b: d.MemberPatchDto) { return this.s.updateMember(u, i, m, b); }
  @Delete(':id/members/:userId') @R rmMember(@CurrentUser() u: U, @Id() i: string, @Id('userId') m: string) { return this.s.removeMember(u, i, m); }
  @Get(':id/tasks') @R tasks(@CurrentUser() u: U, @Id() i: string, @Query() q: d.ListQ) { return this.s.tasks(u, i, q); }
  @Post(':id/tasks') @R mkTask(@CurrentUser() u: U, @Id() i: string, @Body() b: d.TaskDto) { return this.s.createTask(u, i, b); }
  @Get(':id/billing') @R billing(@CurrentUser() u: U, @Id() i: string) { return this.s.billing(u, i); }
  @Post(':id/bill') @R bill(@CurrentUser() u: U, @Id() i: string) { return this.s.bill(u, i); }
}
