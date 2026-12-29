import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';

const RATE = 1_000_000_000_000; // ₹10,000 crore in paise; keeps Number() exact
export const PROJECT_STATUS = ['ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;
export const TASK_STATUS = ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'] as const;

export class ProjectDto {
  @IsString() @Length(2, 120) name: string;
  @IsOptional() @IsString() @Length(1, 2000) description?: string;
  @IsOptional() @IsString() @Length(1, 160) clientName?: string;
  @IsOptional() @IsEmail() clientEmail?: string;
  @IsOptional() @IsBoolean() billable?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(RATE) defaultRatePaise?: number;
  @IsOptional() @IsInt() @Min(1) @Max(10_000_000) budgetMinutes?: number;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
}
export class ProjectPatchDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsString() @Length(1, 2000) description?: string;
  @IsOptional() @IsString() @Length(1, 160) clientName?: string;
  @IsOptional() @IsEmail() clientEmail?: string;
  @IsOptional() @IsIn(PROJECT_STATUS as unknown as string[]) status?: string;
  @IsOptional() @IsBoolean() billable?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(RATE) defaultRatePaise?: number;
  @IsOptional() @IsInt() @Min(1) @Max(10_000_000) budgetMinutes?: number;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
}
export class MemberDto {
  @IsUUID() userId: string;
  @IsOptional() @IsIn(['MANAGER', 'MEMBER']) role?: string;
  @IsOptional() @IsInt() @Min(0) @Max(RATE) ratePaise?: number;
  @IsOptional() @IsInt() @Min(0) @Max(RATE) costPaise?: number;
}
export class MemberPatchDto {
  @IsOptional() @IsInt() @Min(0) @Max(RATE) costPaise?: number;
  @IsOptional() @IsIn(['MANAGER', 'MEMBER']) role?: string;
  @IsOptional() @IsInt() @Min(0) @Max(RATE) ratePaise?: number;
}
export class TaskDto {
  @IsString() @Length(1, 200) title: string;
  @IsOptional() @IsString() @Length(1, 5000) description?: string;
  @IsOptional() @IsIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']) priority?: string;
  @IsOptional() @IsUUID() assigneeId?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100_000) estimateMinutes?: number;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsUUID() parentId?: string;
  @IsOptional() @IsUUID() milestoneId?: string;
  @IsOptional() @IsIn(['DAILY', 'WEEKLY', 'MONTHLY']) repeatEvery?: string;
}
export class TaskPatchDto {
  @IsOptional() @IsIn(['DAILY', 'WEEKLY', 'MONTHLY', 'NEVER']) repeatEvery?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsUUID() milestoneId?: string;
  @IsOptional() @IsString() @Length(1, 200) title?: string;
  @IsOptional() @IsString() @Length(1, 5000) description?: string;
  @IsOptional() @IsIn(TASK_STATUS as unknown as string[]) status?: string;
  @IsOptional() @IsIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']) priority?: string;
  @IsOptional() @IsUUID() assigneeId?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100_000) estimateMinutes?: number;
}
export class CommentDto { @IsString() @Length(1, 2000) body: string }

export class TimeDto {
  @IsUUID() projectId: string;
  @IsOptional() @IsUUID() taskId?: string;
  @IsDateString() date: string;
  @IsInt() @Min(1) @Max(1440) minutes: number;
  @IsOptional() @IsString() @Length(1, 500) note?: string;
  @IsOptional() @IsBoolean() billable?: boolean;
}
export class TimePatchDto {
  @IsOptional() @IsUUID() taskId?: string;
  @IsOptional() @IsDateString() date?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1440) minutes?: number;
  @IsOptional() @IsString() @Length(1, 500) note?: string;
  @IsOptional() @IsBoolean() billable?: boolean;
}
export class IdsDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('4', { each: true }) ids: string[] }
export class ReviewDto extends IdsDto {
  @IsIn(['approve', 'reject']) action: string;
  @IsOptional() @IsString() @Length(2, 300) reason?: string;
}

export class ListQ {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsUUID() projectId?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsUUID() assigneeId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsIn(['all']) scope?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
