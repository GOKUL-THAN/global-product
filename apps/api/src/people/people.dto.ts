import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested, IsLatitude, IsLongitude } from 'class-validator';

const MONEY = 1_000_000_000_000;
const MONTH = /^20[0-9]{2}-(0[1-9]|1[0-2])$/;
export const monthRe = MONTH;

export class DepartmentDto { @IsString() @Length(2, 80) name: string }
export class EmployeeDto {
  @IsString() @Length(2, 120) fullName: string;
  @IsEmail() email: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsString() @Length(2, 80) designation?: string;
  @IsOptional() @IsUUID() managerId?: string;
  @IsOptional() @IsIn(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']) employmentType?: string;
  @IsOptional() @IsString() @Length(2, 80) workLocation?: string;
  @IsDateString() joinDate: string;
  @IsOptional() @IsDateString() dob?: string;
  @IsOptional() @IsString() @Length(5, 20) personalPhone?: string;
  @IsOptional() @IsString() @Length(2, 300) address?: string;
  @IsOptional() @IsInt() @Min(0) @Max(MONEY) monthlyGrossPaise?: number;
}
export class EmployeePatchDto {
  @IsOptional() @IsString() @Length(2, 120) fullName?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsString() @Length(2, 80) designation?: string;
  @IsOptional() @IsUUID() managerId?: string;
  @IsOptional() @IsIn(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']) employmentType?: string;
  @IsOptional() @IsString() @Length(2, 80) workLocation?: string;
  @IsOptional() @IsDateString() dob?: string;
  @IsOptional() @IsString() @Length(5, 20) personalPhone?: string;
  @IsOptional() @IsString() @Length(2, 300) address?: string;
  @IsOptional() @IsInt() @Min(0) @Max(MONEY) monthlyGrossPaise?: number;
}
export class ExitDto { @IsDateString() exitDate: string }

export class LeaveTypeDto {
  @IsString() @Matches(/^[A-Z]{1,6}$/, { message: 'code: 1-6 capital letters' }) code: string;
  @IsString() @Length(2, 60) name: string;
  @IsOptional() @IsBoolean() paid?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(730) annualHalfDays?: number;
  @IsOptional() @IsInt() @Min(0) @Max(730) carryForwardHalfDays?: number;
  @IsOptional() @IsIn(['YEARLY', 'MONTHLY']) accrual?: string;
}
export class LeaveTypePatchDto {
  @IsOptional() @IsInt() @Min(0) @Max(730) carryForwardHalfDays?: number;
  @IsOptional() @IsString() @Length(2, 60) name?: string;
  @IsOptional() @IsInt() @Min(0) @Max(730) annualHalfDays?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class AllocateDto { @IsInt() @Min(2020) @Max(2100) year: number }
export class AdjustDto {
  @IsUUID() employeeId: string; @IsUUID() leaveTypeId: string; @IsInt() @Min(2020) @Max(2100) year: number;
  @IsInt() @Min(-730) @Max(730) deltaHalfDays: number; @IsString() @Length(3, 200) reason: string;
}
export class LeaveRequestDto {
  @IsUUID() leaveTypeId: string;
  @IsDateString() startDate: string;
  @IsDateString() endDate: string;
  @IsOptional() @IsBoolean() halfDay?: boolean;
  @IsOptional() @IsString() @Length(2, 500) reason?: string;
}
export class DecisionDto { @IsIn(['approve', 'reject']) action: string; @IsOptional() @IsString() @Length(2, 300) note?: string }
export class HolidayDto { @IsDateString() date: string; @IsString() @Length(2, 80) name: string; @IsOptional() @IsString() @Length(0, 80) location?: string }
/** What employees may change about themselves; pay, role and dates stay with HR. */
export class SelfPatchDto {
  @IsOptional() @IsString() @Length(0, 30) phone?: string;
  @IsOptional() @IsString() @Length(0, 30) personalPhone?: string;
  @IsOptional() @IsString() @Length(0, 300) address?: string;
}

export class RegularizeDto {
  @IsUUID() employeeId: string;
  @IsDateString() date: string;
  @IsOptional() @IsDateString() checkIn?: string;
  @IsOptional() @IsDateString() checkOut?: string;
  @IsString() @Length(3, 200) note: string;
}
export class PayrollDto { @Matches(MONTH, { message: 'month must be YYYY-MM' }) month: string }

export class SlabDto {
  /** Upper limit of the monthly wage for this band; leave out for the top band. */
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000_00) uptoPaise?: number | null;
  @IsInt() @Min(0) @Max(1_000_000_000) amountPaise: number;
}
export class ComponentDto {
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) eligibilityMaxPaise?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => SlabDto) slabs?: SlabDto[];
  @Matches(/^[A-Z][A-Z0-9_]{1,19}$/, { message: 'code must be 2-20 capital letters, digits or _' }) code: string;
  @IsString() @Length(2, 80) name: string;
  @IsIn(['EARNING', 'DEDUCTION', 'EMPLOYER']) kind: string;
  @IsIn(['FIXED', 'PERCENT_GROSS', 'PERCENT_BASIC', 'SLAB']) calc: string;
  /** Paise for FIXED, basis points (1% = 100) for percentages. */
  @IsInt() @Min(0) @Max(1_000_000_000) value: number;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) wageCeilingPaise?: number;
}
export class ComponentPatchDto {
  @IsOptional() @IsString() @Length(2, 80) name?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000) value?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) wageCeilingPaise?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ListQ {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsUUID() employeeId?: string;
  @IsOptional() @IsIn(['mine', 'team', 'all']) scope?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(2020) @Max(2100) year?: number;
  @IsOptional() @Matches(MONTH) month?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
export class _Unused { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1) x: string[] }

export class CheckInDto {
  @IsOptional() @IsLatitude() latitude?: number;
  @IsOptional() @IsLongitude() longitude?: number;
}
export class ReverseDto { @IsString() @Length(5, 300) reason: string }
