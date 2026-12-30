import { Body, Ip, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PeopleService } from './people.service';
import * as d from './people.dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const R = RequirePermissions('people.read'), W = RequirePermissions('people.write'), A = RequirePermissions('people.admin');
type U = AuthUser;
const Id = (n = 'id') => Param(n, ParseUUIDPipe);

// Self-service routes need only people.read; the service narrows further (own record, direct reports, HR).
@ApiTags('people') @ApiBearerAuth() @RequireProduct('people')
@Controller('people')
export class PeopleController {
  constructor(private s: PeopleService) {}
  @Get('dashboard') @R dash(@CurrentUser() u: U) { return this.s.dashboard(u); }
  @Get('me') @R me(@CurrentUser() u: U) { return this.s.me(u); }
  @Patch('me') @R upMe(@CurrentUser() u: U, @Body() b: d.SelfPatchDto) { return this.s.updateMe(u, b); }
  @Get('directory') @R dir(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.directory(u, q); }

  @Get('users') @W users(@CurrentUser() u: U) { return this.s.unlinkedUsers(u); }

  @Get('departments') @R deps(@CurrentUser() u: U) { return this.s.departments(u); }
  @Post('departments') @W mkDep(@CurrentUser() u: U, @Body() b: d.DepartmentDto) { return this.s.createDepartment(u, b); }
  @Delete('departments/:id') @W delDep(@CurrentUser() u: U, @Id() id: string) { return this.s.deleteDepartment(u, id); }

  @Get('employees') @W emps(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listEmployees(u, q); }
  @Post('employees') @W mkEmp(@CurrentUser() u: U, @Body() b: d.EmployeeDto) { return this.s.createEmployee(u, b); }
  @Get('employees/:id') @R emp(@CurrentUser() u: U, @Id() id: string) { return this.s.getEmployee(u, id); }
  @Patch('employees/:id') @W patchEmp(@CurrentUser() u: U, @Id() id: string, @Body() b: d.EmployeePatchDto) { return this.s.patchEmployee(u, id, b); }
  @Post('employees/:id/exit') @W exit(@CurrentUser() u: U, @Id() id: string, @Body() b: d.ExitDto) { return this.s.exitEmployee(u, id, b); }

  @Get('leave/types') @R lt(@CurrentUser() u: U) { return this.s.leaveTypes(u); }
  @Post('leave/types') @A mkLt(@CurrentUser() u: U, @Body() b: d.LeaveTypeDto) { return this.s.createLeaveType(u, b); }
  @Patch('leave/types/:id') @A patchLt(@CurrentUser() u: U, @Id() id: string, @Body() b: d.LeaveTypePatchDto) { return this.s.patchLeaveType(u, id, b); }
  @Post('leave/allocate') @A alloc(@CurrentUser() u: U, @Body() b: d.AllocateDto) { return this.s.allocate(u, b); }
  @Post('leave/adjust') @A adj(@CurrentUser() u: U, @Body() b: d.AdjustDto) { return this.s.adjust(u, b); }
  @Get('leave/balances') @R bal(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.balances(u, q); }
  @Get('leave/requests') @R reqs(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.listRequests(u, q); }
  @Post('leave/requests') @R mkReq(@CurrentUser() u: U, @Body() b: d.LeaveRequestDto) { return this.s.requestLeave(u, b); }
  @Post('leave/requests/:id/cancel') @R cancel(@CurrentUser() u: U, @Id() id: string) { return this.s.cancelRequest(u, id); }
  @Post('leave/requests/:id/decision') @R decide(@CurrentUser() u: U, @Id() id: string, @Body() b: d.DecisionDto) { return this.s.decide(u, id, b); }

  @Get('holidays') @R hol(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.holidays(u, q); }
  @Post('holidays') @W mkHol(@CurrentUser() u: U, @Body() b: d.HolidayDto) { return this.s.createHoliday(u, b); }
  @Delete('holidays/:id') @W delHol(@CurrentUser() u: U, @Id() id: string) { return this.s.deleteHoliday(u, id); }

  @Post('attendance/check-in') @R ci(@CurrentUser() u: U, @Ip() ip: string, @Body() b: d.CheckInDto) { return this.s.checkIn(u, { ip, latitude: b.latitude, longitude: b.longitude }); }
  @Post('attendance/check-out') @R co(@CurrentUser() u: U) { return this.s.checkOut(u); }
  @Get('attendance') @R att(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.attendance(u, q); }
  @Get('attendance/summary') @W attSum(@CurrentUser() u: U, @Query() q: d.ListQ) { return this.s.attendanceSummary(u, q); }
  @Post('attendance/regularize') @W reg(@CurrentUser() u: U, @Body() b: d.RegularizeDto) { return this.s.regularize(u, b); }

  @Get('payroll/mine') @R mySlips(@CurrentUser() u: U) { return this.s.myPayslips(u); }
  @Get('payroll/components') @A comps(@CurrentUser() u: U) { return this.s.components(u); }
  @Post('payroll/components') @A mkComp(@CurrentUser() u: U, @Body() b: d.ComponentDto) { return this.s.createComponent(u, b); }
  @Patch('payroll/components/:id') @A patchComp(@CurrentUser() u: U, @Id() id: string, @Body() b: d.ComponentPatchDto) { return this.s.patchComponent(u, id, b); }
  @Get('payroll') @A runs(@CurrentUser() u: U) { return this.s.payrollRuns(u); }
  @Post('payroll') @A mkRun(@CurrentUser() u: U, @Body() b: d.PayrollDto) { return this.s.createPayroll(u, b); }
  @Get('payroll/:id') @A run(@CurrentUser() u: U, @Id() id: string) { return this.s.payrollRun(u, id); }
  @Post('payroll/:id/reverse') @A reverse(@CurrentUser() u: U, @Id() id: string, @Body() b: d.ReverseDto) { return this.s.reversePayroll(u, id, b.reason); }
  @Post('payroll/:id/finalize') @A fin(@CurrentUser() u: U, @Id() id: string) { return this.s.finalizePayroll(u, id); }
}
