import { LOCALES } from '../i18n/translate';
import { IsZone } from '../i18n/validators';
import { IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, ArrayMaxSize, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateOrgDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsString() @Length(15, 15) gstin?: string;
  @IsOptional() @IsString() @Length(3, 3) currency?: string;
  @IsOptional() @IsString() @Length(2, 2) stateCode?: string;
  @IsOptional() @IsBoolean() requireMfa?: boolean;
  /** Default language and time zone for people who have not chosen their own. Null clears them. */
  @IsOptional() @IsIn(LOCALES) locale?: string | null;
  @IsOptional() @IsZone() timeZone?: string | null;
}
export class CreateRoleDto {
  @IsString() @Length(2, 60) name: string;
  @IsArray() @IsString({ each: true }) permissions: string[];
}
export class SetRolesDto { @IsArray() @IsUUID('4', { each: true }) roleIds: string[] }
export class SetProductsDto { @IsArray() @IsString({ each: true }) products: string[] }
export class StatusDto { @IsIn(['ACTIVE', 'SUSPENDED']) status: 'ACTIVE' | 'SUSPENDED' }
export class ApiKeyDto {
  @IsString() @Length(2, 80) name: string;
  @IsOptional() @IsArray() @ArrayMaxSize(80) @IsString({ each: true }) scopes?: string[];
  @IsOptional() @IsInt() @Min(1) @Max(730) expiresInDays?: number;
}
export class PageDto {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
