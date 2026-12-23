import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { GST_RATES } from './coa';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAISE = 1_000_000_000_000; // ₹10,000 crore cap per amount keeps all maths exact

export class PartyDto {
  @IsIn(['CUSTOMER', 'VENDOR']) kind: string;
  @IsString() @Length(1, 120) name: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @Matches(GSTIN, { message: 'Invalid GSTIN format' }) gstin?: string;
  @IsOptional() @Matches(/^[0-9]{2}$/, { message: 'stateCode must be a 2-digit GST state code' }) stateCode?: string;
  @IsOptional() @IsString() @Length(1, 300) address?: string;
}
export class PartyPatchDto {
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(5, 20) phone?: string;
  @IsOptional() @Matches(GSTIN, { message: 'Invalid GSTIN format' }) gstin?: string;
  @IsOptional() @Matches(/^[0-9]{2}$/) stateCode?: string;
  @IsOptional() @IsString() @Length(1, 300) address?: string;
}
export class LineDto {
  @IsString() @Length(1, 200) description: string;
  @IsOptional() @IsString() @Matches(/^[0-9]{4,8}$/, { message: 'hsn must be 4-8 digits' }) hsn?: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(1_000_000) quantity: number;
  @IsInt() @Min(0) @Max(PAISE) ratePaise: number;
  @IsIn(GST_RATES as unknown as number[]) gstRate: number;
}
export class InvoiceDto {
  @IsUUID() customerId: string;
  @IsDateString() issueDate: string;
  @IsDateString() dueDate: string;
  @IsOptional() @Matches(/^[0-9]{2}$/) placeOfSupply?: string;
  @IsOptional() @IsString() @Length(1, 500) notes?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => LineDto) lines: LineDto[];
}
export class InvoicePatchDto {
  @IsOptional() @IsUUID() customerId?: string;
  @IsOptional() @IsDateString() issueDate?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @Matches(/^[0-9]{2}$/) placeOfSupply?: string;
  @IsOptional() @IsString() @Length(1, 500) notes?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => LineDto) lines?: LineDto[];
}
export class BillDto {
  @IsUUID() vendorId: string;
  @IsOptional() @IsString() @Length(1, 60) vendorRef?: string;
  @IsUUID() expenseAccountId: string;
  @IsDateString() issueDate: string;
  @IsDateString() dueDate: string;
  @IsOptional() @Matches(/^[0-9]{2}$/) placeOfSupply?: string;
  @IsOptional() @IsString() @Length(1, 500) notes?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => LineDto) lines: LineDto[];
}
export class PaymentDto {
  @IsIn(['RECEIVED', 'MADE']) kind: string;
  @IsUUID() documentId: string; // invoice (RECEIVED) or bill (MADE)
  @IsInt() @Min(1) @Max(PAISE) amountPaise: number;
  @IsDateString() date: string;
  @IsUUID() accountId: string;  // bank/cash account
  @IsOptional() @IsIn(['BANK', 'CASH', 'UPI', 'CARD', 'CHEQUE']) method?: string;
  @IsOptional() @IsString() @Length(1, 80) reference?: string;
}
export class ExpenseDto {
  @IsDateString() date: string;
  @IsUUID() expenseAccountId: string;
  @IsUUID() paidFromId: string;
  @IsInt() @Min(1) @Max(PAISE) amountPaise: number;
  @IsString() @Length(1, 200) description: string;
  @IsOptional() @IsUUID() vendorId?: string;
}
export class JournalLineDto {
  @IsUUID() accountId: string;
  @IsOptional() @IsInt() @Min(0) @Max(PAISE) debitPaise?: number;
  @IsOptional() @IsInt() @Min(0) @Max(PAISE) creditPaise?: number;
  @IsOptional() @IsString() @Length(1, 200) description?: string;
}
export class JournalDto {
  @IsDateString() date: string;
  @IsString() @Length(1, 200) memo: string;
  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => JournalLineDto) lines: JournalLineDto[];
}
export class AccountDto {
  @IsString() @Matches(/^[0-9]{3,8}$/, { message: 'code must be 3-8 digits' }) code: string;
  @IsString() @Length(1, 100) name: string;
  @IsIn(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE']) type: string;
}
export class AccountPatchDto {
  @IsOptional() @IsString() @Length(1, 100) name?: string;
  @IsOptional() @IsIn(['true', 'false']) active?: string;
}
export class ListQ {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsUUID() partyId?: string;
  @IsOptional() @IsIn(['CUSTOMER', 'VENDOR']) kind?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
export class RangeQ {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsUUID() accountId?: string;
}
