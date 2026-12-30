import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNumber, Matches, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';

export const CATEGORIES = ['TRAVEL', 'MEALS', 'LODGING', 'SUPPLIES', 'SOFTWARE', 'MILEAGE', 'OTHER'];

export class ClaimDto {
  @IsString() @Length(3, 120) title: string;
  @IsOptional() @IsUUID() projectId?: string;
}
export class ClaimPatchDto {
  @IsOptional() @IsString() @Length(3, 120) title?: string;
  @IsOptional() @IsUUID() projectId?: string | null;
}
export class ExpenseLineDto {
  @IsDateString() date: string;
  @IsIn(CATEGORIES) category: string;
  @IsString() @Length(1, 200) description: string;
  /** Rupee amount; worked out from distanceKm or the foreign amount when those are given. */
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 1 }) @Min(0.1) @Max(100000) distanceKm?: number;
  @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) foreignAmount?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 6 }) @Min(0.000001) @Max(100000) fxRate?: number;
}
export class ClaimDecisionDto {
  @IsIn(['approve', 'reject']) action: 'approve' | 'reject';
  @IsOptional() @IsString() @Length(1, 500) note?: string;
}
export class ReimburseDto {
  @IsUUID() paidFromId: string;
  @IsDateString() date: string;
  @IsOptional() @IsString() @Length(1, 80) reference?: string;
}
export class ClaimQuery {
  @IsOptional() @IsIn(['mine', 'approvals', 'all']) scope?: 'mine' | 'approvals' | 'all';
  @IsOptional() @IsIn(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'REIMBURSED']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
