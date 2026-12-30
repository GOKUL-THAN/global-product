import { Type } from 'class-transformer';
import { IsArray, ArrayMinSize, ArrayMaxSize, ValidateNested, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export const STATUSES = ['OPEN', 'PENDING', 'ON_HOLD', 'RESOLVED', 'CLOSED'] as const;

export class TicketDto {
  @IsString() @Length(3, 200) subject: string;
  @IsOptional() @IsString() @Length(1, 10000) description?: string;
  @IsString() @Length(2, 120) requesterName: string;
  @IsEmail() requesterEmail: string;
  @IsOptional() @IsIn(PRIORITIES as unknown as string[]) priority?: string;
  @IsOptional() @IsIn(['WEB', 'EMAIL', 'PHONE', 'CHAT']) channel?: string;
  @IsOptional() @IsString() @Length(2, 60) category?: string;
  @IsOptional() @IsUUID() assigneeId?: string;
}
export class TicketPatchDto {
  @IsOptional() @IsString() @Length(3, 200) subject?: string;
  @IsOptional() @IsString() @Length(1, 10000) description?: string;
  @IsOptional() @IsIn(PRIORITIES as unknown as string[]) priority?: string;
  @IsOptional() @IsString() @Length(2, 60) category?: string;
}
export class AssignDto { @IsOptional() @IsUUID() assigneeId?: string | null }
export class StatusDto { @IsIn(STATUSES as unknown as string[]) status: string }
export class SplitDto {
  @IsUUID() messageId: string;
  @IsString() @Length(3, 200) subject: string;
}
export class MessageDto {
  @IsIn(['REPLY', 'NOTE', 'CUSTOMER']) kind: string;
  @IsString() @Length(1, 10000) body: string;
  @IsOptional() @IsIn(['OPEN', 'PENDING', 'ON_HOLD', 'RESOLVED']) setStatus?: string;
}
export class SlaItem { @IsIn(PRIORITIES as unknown as string[]) priority: string; @IsInt() @Min(1) @Max(43200) firstResponseMinutes: number; @IsInt() @Min(1) @Max(129600) resolutionMinutes: number }
export class SlaDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => SlaItem) policies: SlaItem[] }
export class CannedDto { @IsString() @Length(2, 80) name: string; @IsString() @Length(1, 5000) body: string }
export class ArticleDto {
  @IsString() @Length(3, 200) title: string; @IsString() @Length(1, 20000) body: string;
  @IsOptional() @IsString() @Length(2, 60) category?: string; @IsOptional() @IsIn(['DRAFT', 'PUBLISHED']) status?: string;
}
export class ArticlePatchDto {
  @IsOptional() @IsString() @Length(3, 200) title?: string; @IsOptional() @IsString() @Length(1, 20000) body?: string;
  @IsOptional() @IsString() @Length(2, 60) category?: string; @IsOptional() @IsIn(['DRAFT', 'PUBLISHED']) status?: string;
}
export class ListQ {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsIn(STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsString() view?: string; // open | mine | unassigned | breached
  @IsOptional() @IsIn(PRIORITIES as unknown as string[]) priority?: string;
  @IsOptional() @IsUUID() assigneeId?: string;
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
