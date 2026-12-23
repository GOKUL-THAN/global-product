import { IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';

export const STAGES = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'];
const TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN'];

export class JobDto {
  @IsString() @Length(3, 120) title: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsString() @Length(1, 120) location?: string;
  @IsOptional() @IsIn(TYPES) employmentType?: string;
  @IsOptional() @IsInt() @Min(1) @Max(500) openings?: number;
  @IsOptional() @IsString() @Length(1, 5000) description?: string;
}
export class JobPatchDto {
  @IsOptional() @IsString() @Length(3, 120) title?: string;
  @IsOptional() @IsInt() @Min(1) @Max(500) openings?: number;
  @IsOptional() @IsIn(['OPEN', 'ON_HOLD', 'CLOSED']) status?: string;
  @IsOptional() @IsString() @Length(1, 5000) description?: string;
}
export class CandidateDto {
  @IsString() @Length(2, 120) fullName: string;
  @IsEmail() email: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @IsString() @Length(1, 60) source?: string;
}
export class ApplicationDto {
  @IsUUID() jobId: string;
  @IsUUID() candidateId: string;
}
export class StageDto {
  @IsIn(['SCREENING', 'INTERVIEW', 'OFFER', 'REJECTED']) stage: string;
  @IsOptional() @IsString() @Length(1, 500) reason?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) offeredMonthlyPaise?: number;
}
export class InterviewDto {
  @IsDateString() at: string;
  @IsUUID() interviewerId: string;
  @IsOptional() @IsIn(['VIDEO', 'PHONE', 'ONSITE']) mode?: string;
}
export class FeedbackDto {
  @IsIn(['DONE', 'CANCELLED']) status: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) rating?: number;
  @IsOptional() @IsIn(['HIRE', 'HOLD', 'NO_HIRE']) recommendation?: string;
  @IsOptional() @IsString() @Length(1, 3000) feedback?: string;
}
export class HireDto {
  @IsDateString() joinDate: string;
  @IsOptional() @IsString() @Length(2, 120) designation?: string;
  @IsOptional() @IsUUID() managerId?: string;
}
export class RecQuery {
  @IsOptional() @IsUUID() jobId?: string;
  @IsOptional() @IsIn(STAGES) stage?: string;
  @IsOptional() @IsString() @Length(1, 80) q?: string;
}
