import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsInt, IsISO8601, IsJSON, IsObject, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';

export const CAMPAIGN_STATUSES = ['DRAFT', 'SCHEDULED', 'SENDING', 'COMPLETED', 'PAUSED', 'CANCELLED'] as const;
export const CAMPAIGN_TYPES = ['EMAIL'] as const;
export const SEND_STATUSES = ['QUEUED', 'SENT', 'BOUNCED', 'FAILED', 'UNSUBSCRIBED'] as const;
export const EVENT_TYPES = ['SENT', 'OPENED', 'CLICKED', 'BOUNCED', 'UNSUBSCRIBED', 'COMPLAINED'] as const;

export class ListQuery {
  @IsOptional() @IsString() page?: string;
  @IsOptional() @IsString() pageSize?: string;
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() sort?: string;
  @IsOptional() @IsString() dir?: string;
  @IsOptional() @IsString() status?: string;
}

export class CampaignDto {
  /** A second subject line; recipients are split evenly between the two. */
  @IsOptional() @IsString() @Length(1, 200) subjectB?: string;
  /** A follow-up: sent this many days after another campaign, to the same people. */
  @IsOptional() @IsUUID() followUpOfId?: string;
  @IsOptional() @IsInt() @Min(0) @Max(365) followUpDays?: number;
  @IsOptional() @IsIn(['ALL', 'UNOPENED', 'UNCLICKED']) followUpAudience?: string;
  @IsString() @Length(1, 120) name: string;
  @IsString() @Length(1, 200) subject: string;
  @IsString() @Length(1, 80) fromName: string;
  @IsEmail() fromEmail: string;
  @IsOptional() @IsIn(CAMPAIGN_STATUSES) status?: string;
  @IsOptional() @IsUUID() templateId?: string;
  @IsOptional() @IsUUID() segmentId?: string;
  @IsOptional() @IsISO8601() scheduledAt?: string;
}

export class CampaignPatchDto {
  @IsOptional() @IsString() @Length(1, 200) subjectB?: string;
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsString() @Length(1, 200) subject?: string;
  @IsOptional() @IsString() @Length(1, 80) fromName?: string;
  @IsOptional() @IsEmail() fromEmail?: string;
  @IsOptional() @IsIn(CAMPAIGN_STATUSES) status?: string;
  @IsOptional() @IsUUID() templateId?: string;
  @IsOptional() @IsUUID() segmentId?: string;
  @IsOptional() @IsISO8601() scheduledAt?: string;
}

export class CampaignListQuery extends ListQuery {
  @IsOptional() @IsUUID() segmentId?: string;
}

export class TemplateDto {
  @IsString() @Length(1, 120) name: string;
  @IsString() @Length(1, 200) subject: string;
  @IsString() htmlBody: string;
  @IsOptional() @IsString() textBody?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

export class TemplatePatchDto {
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsString() @Length(1, 200) subject?: string;
  @IsOptional() @IsString() htmlBody?: string;
  @IsOptional() @IsString() textBody?: string;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}

export class SegmentDto {
  @IsString() @Length(1, 120) name: string;
  @IsOptional() @IsString() description?: string;
  @IsArray() conditions: Record<string, unknown>[];
}

export class SegmentPatchDto {
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsObject() conditions?: Record<string, unknown>[];
}

export class SendCampaignDto {
  @IsOptional() @IsUUID() campaignId?: string;
  @IsOptional() @IsArray() contactIds?: string[];
  @IsOptional() @IsISO8601() scheduledAt?: string;
}

export class BounceDto { @IsArray() @ArrayMaxSize(1000) @IsEmail({}, { each: true }) emails: string[]; }

export class CampaignEventDto {
  @IsUUID() campaignId: string;
  @IsString() @IsIn(EVENT_TYPES) type: string;
  @IsOptional() @IsUUID() sendId?: string;
  @IsOptional() @IsUUID() contactId?: string;
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
}
