import { FIELD_TYPES } from '../common/fields';
import { ArrayMaxSize, ArrayMinSize, Matches, ValidateNested, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED'] as const;
export const DEAL_STAGES = ['PROSPECTING', 'QUALIFICATION', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'] as const;
export const STAGE_PROB: Record<string, number> = { PROSPECTING: 10, QUALIFICATION: 25, PROPOSAL: 50, NEGOTIATION: 75, WON: 100, LOST: 0 };

export class LeadDto {
  @IsString() @Length(1, 80) firstName: string;
  @IsString() @Length(1, 80) lastName: string;
  @IsOptional() @IsString() @Length(1, 120) company?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @IsString() @Length(1, 60) source?: string;
  @IsOptional() @IsString() @Length(2, 2) stateCode?: string;
  @IsOptional() @IsIn(LEAD_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsObject() custom?: Record<string, unknown>;
}
export class LeadPatchDto {
  @IsOptional() @IsString() @Length(1, 80) firstName?: string;
  @IsOptional() @IsString() @Length(1, 80) lastName?: string;
  @IsOptional() @IsString() @Length(1, 120) company?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @IsString() @Length(1, 60) source?: string;
  @IsOptional() @IsString() @Length(2, 2) stateCode?: string;
  @IsOptional() @IsIn(LEAD_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsObject() custom?: Record<string, unknown>;
}
export class ContactDto {
  @IsOptional() @IsBoolean() marketingOptOut?: boolean;
  @IsString() @Length(1, 80) firstName: string;
  @IsString() @Length(1, 80) lastName: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @IsString() @Length(1, 80) title?: string;
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsObject() custom?: Record<string, unknown>;
}
export class ContactPatchDto {
  @IsOptional() @IsBoolean() marketingOptOut?: boolean;
  @IsOptional() @IsString() @Length(1, 80) firstName?: string;
  @IsOptional() @IsString() @Length(1, 80) lastName?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @IsString() @Length(1, 80) title?: string;
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsObject() custom?: Record<string, unknown>;
}
export class AccountDto {
  @IsString() @Length(1, 120) name: string;
  @IsOptional() @IsString() @Length(1, 80) industry?: string;
  @IsOptional() @IsString() @Length(1, 200) website?: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @IsString() @Length(1, 80) city?: string;
  @IsOptional() @IsString() @Length(1, 80) state?: string;
  @IsOptional() @IsString() @Length(15, 15) gstin?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsObject() custom?: Record<string, unknown>;
}
export class AccountPatchDto {
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsString() @Length(1, 80) industry?: string;
  @IsOptional() @IsString() @Length(1, 200) website?: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @IsString() @Length(1, 80) city?: string;
  @IsOptional() @IsString() @Length(1, 80) state?: string;
  @IsOptional() @IsString() @Length(15, 15) gstin?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsObject() custom?: Record<string, unknown>;
}
export class DealDto {
  @IsString() @Length(1, 160) name: string;
  @IsOptional() @IsInt() @Min(0) @Max(9_000_000_000_000_000) amountPaise?: number;
  @IsOptional() @IsString() @Length(1, 60) stage?: string;
  @IsOptional() @IsString() @Length(0, 120) competitor?: string;
  @IsOptional() @IsUUID() pipelineId?: string;
  @IsOptional() @IsDateString() expectedClose?: string;
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @IsUUID() contactId?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsObject() custom?: Record<string, unknown>;
}
export class DealPatchDto {
  @IsOptional() @IsString() @Length(0, 120) competitor?: string;
  @IsOptional() @IsString() @Length(1, 160) name?: string;
  @IsOptional() @IsInt() @Min(0) @Max(9_000_000_000_000_000) amountPaise?: number;
  @IsOptional() @IsDateString() expectedClose?: string;
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @IsUUID() contactId?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsObject() custom?: Record<string, unknown>;
}
export class MergeDto { @IsUUID() keepId: string; @IsUUID() mergeId: string }
export class PipelineStageDto {
  @IsOptional() @Matches(/^[A-Z0-9_]{1,60}$/) key?: string;
  @IsString() @Length(1, 60) name: string;
  @IsInt() @Min(0) @Max(100) probability: number;
}
export class PipelineDto {
  @IsString() @Length(2, 60) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => PipelineStageDto) stages: PipelineStageDto[];
}
export class StageDto {
  @IsString() @Length(1, 60) stage: string;
  @IsOptional() @IsString() @Length(2, 200) lostReason?: string;
}
export class ConvertDto {
  @IsOptional() @IsString() @Length(1, 160) dealName?: string;
  @IsOptional() @IsInt() @Min(0) amountPaise?: number;
}
export class AssignDto {
  @IsArray() @IsUUID('4', { each: true }) leadIds: string[];
  @IsArray() @IsUUID('4', { each: true }) ownerIds: string[]; // 1 = direct assign, >1 = round-robin
}
export class ActivityDto {
  @IsIn(['TASK', 'CALL', 'MEETING', 'NOTE']) type: string;
  @IsString() @Length(1, 200) subject: string;
  @IsOptional() @IsString() @Length(1, 2000) notes?: string;
  @IsOptional() @IsDateString() dueAt?: string;
  @IsOptional() @IsIn(['lead', 'contact', 'account', 'deal']) entity?: string;
  @IsOptional() @IsUUID() entityId?: string;
  @IsOptional() @IsUUID() assigneeId?: string;
}
export class ShowWhenDto {
  @IsString() @Length(2, 40) key: string;
  @IsString() @Length(1, 80) equals: string;
}
export class CustomFieldDto {
  @IsIn(['lead', 'contact', 'account', 'deal']) entity: string;
  @IsString() @Length(2, 40) key: string;
  @IsString() @Length(1, 80) label: string;
  @IsIn(FIELD_TYPES) type: string;
  @IsOptional() @IsBoolean() required?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsString({ each: true }) options?: string[];
  @IsOptional() defaultValue?: unknown;
  @IsOptional() @ValidateNested() @Type(() => ShowWhenDto) showWhen?: ShowWhenDto;
}
export class ImportDto { @IsString() @Length(1, 2_000_000) csv: string }

export class ListQuery {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() stage?: string;
  /** A pipeline id, or "default" for the built-in one. */
  @IsOptional() @IsString() @Matches(/^(default|[0-9a-f-]{36})$/) pipelineId?: string;
  @IsOptional() @IsString() source?: string;
  @IsOptional() @IsUUID() ownerId?: string;
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @IsIn(['createdAt', 'updatedAt', 'name', 'score', 'amountPaise', 'lastName']) sort?: string;
  @IsOptional() @IsIn(['asc', 'desc']) dir?: 'asc' | 'desc';
}
export class ActivityQuery {
  @IsOptional() @IsIn(['lead', 'contact', 'account', 'deal']) entity?: string;
  @IsOptional() @IsUUID() entityId?: string;
  @IsOptional() @IsIn(['open', 'done', 'overdue']) state?: string;
  @IsOptional() @IsIn(['true']) mine?: string;
}
