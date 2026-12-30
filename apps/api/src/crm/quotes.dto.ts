import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export class QuoteLineDto {
  @IsString() @Length(1, 300) description: string;
  @IsOptional() @IsString() @Matches(/^\d{4,8}$/, { message: 'hsn must be 4-8 digits' }) hsn?: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(1e6) quantity: number;
  @IsInt() @Min(0) @Max(1e12) ratePaise: number;
  @IsIn([0, 5, 12, 18, 28]) gstRate: number;
}
export class QuoteDto {
  @IsUUID() dealId: string;
  /** ISO currency of the line rates; fxRate is rupees per one unit of it. */
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(0.000001) @Max(100000) fxRate?: number;
  @IsString() @Length(2, 150) title: string;
  @Matches(DATE, { message: 'validUntil must be YYYY-MM-DD' }) validUntil: string;
  @IsOptional() @IsString() stateCode?: string;
  @IsOptional() @IsString() @Length(1, 2000) notes?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => QuoteLineDto) lines: QuoteLineDto[];
}
export class QuotePatchDto {
  @IsOptional() @IsString() @Length(2, 150) title?: string;
  @IsOptional() @Matches(DATE, { message: 'validUntil must be YYYY-MM-DD' }) validUntil?: string;
  @IsOptional() @IsString() stateCode?: string;
  @IsOptional() @IsString() @Length(1, 2000) notes?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => QuoteLineDto) lines?: QuoteLineDto[];
}
export class QuoteListQ {
  @IsOptional() @IsUUID() dealId?: string;
  @IsOptional() @IsIn(['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'SUPERSEDED']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
export class DecisionDto { @IsOptional() @IsString() @Length(1, 500) note?: string; }
export class RejectDto { @IsString() @Length(3, 500) note: string; }
