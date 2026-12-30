import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';

export class QueryDto {
  @IsString() metric: string;
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
  @IsOptional() @IsIn(['day', 'week', 'month']) bucket?: string;
  @IsOptional() @IsString() groupBy?: string;
}
export class WidgetDto {
  @IsString() @Length(1, 80) title: string;
  @IsString() metric: string;
  @IsIn(['number', 'bar', 'line', 'table']) type: string;
  @IsInt() @Min(7) @Max(1825) rangeDays: number;
  @IsOptional() @IsIn(['day', 'week', 'month']) bucket?: string;
  @IsOptional() @IsString() groupBy?: string;
}
export class DashboardDto {
  @IsString() @Length(2, 80) name: string;
  @IsOptional() @IsBoolean() shared?: boolean;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => WidgetDto) widgets: WidgetDto[];
}
export class DashboardPatchDto {
  @IsOptional() @IsString() @Length(2, 80) name?: string;
  @IsOptional() @IsBoolean() shared?: boolean;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => WidgetDto) widgets?: WidgetDto[];
}

export class TimeZoneDto {
  @IsString() @Length(1, 60) timeZone: string;
}
