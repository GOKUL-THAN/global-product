import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export class BankLineInDto {
  @Matches(DATE, { message: 'date must be YYYY-MM-DD' }) date: string;
  @IsString() @Length(1, 200) description: string;
  @IsOptional() @IsString() @Length(1, 80) reference?: string;
  /** Signed paise: positive = money in, negative = money out. */
  @IsInt() @Min(-1e12) @Max(1e12) amountPaise: number;
}
export class ImportDto {
  @IsUUID() accountId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => BankLineInDto) lines: BankLineInDto[];
}
export class StatementFileDto {
  @IsUUID() accountId: string;
  @IsIn(['ofx', 'mt940']) format: 'ofx' | 'mt940';
  @IsString() @Length(10, 90_000) content: string;
}
export class BankListQ {
  @IsUUID() accountId: string;
  @IsOptional() @IsIn(['matched', 'unmatched']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
export class AccountQ { @IsUUID() accountId: string; }
export class MatchDto { @IsUUID() journalLineId: string; }
export class EntryFromLineDto {
  @IsUUID() counterAccountId: string;
  @IsOptional() @IsString() @Length(2, 200) memo?: string;
}
export class YearCloseDto {
  @Matches(DATE, { message: 'yearEnd must be YYYY-MM-DD' }) yearEnd: string;
}
export class LockDto {
  @Matches(DATE, { message: 'lockedThrough must be YYYY-MM-DD' }) lockedThrough: string;
  /** Required when moving the lock earlier (reopening a closed period). */
  @IsOptional() @IsString() @Length(5, 300) reason?: string;
}
