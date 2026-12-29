import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsOptional, IsString, IsUUID, Length, Matches, ValidateNested } from 'class-validator';
import { LineDto } from './books.dto';

export class NoteDto {
  @IsUUID() documentId: string; // the invoice (credit note) or bill (debit note) being adjusted
  @IsDateString() date: string;
  @IsString() @Length(3, 300) reason: string;
  /** Credit notes only: anything beyond what is still owed becomes customer credit that can be applied or refunded. */
  @IsOptional() @IsBoolean() keepExcessAsCredit?: boolean;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => LineDto) lines: LineDto[];
}
export class PoBillDto {
  @IsUUID() purchaseOrderId: string;
  @IsOptional() @IsString() @Length(1, 60) vendorRef?: string;
  @IsDateString() issueDate: string;
  @IsDateString() dueDate: string;
  @IsOptional() @Matches(/^[0-9]{2}$/) placeOfSupply?: string;
  /** VAT and sales tax companies only: the code applied to every line of the bill. */
  @IsOptional() @IsString() @Length(1, 20) taxCode?: string;
}
export class SalaryPaymentDto {
  @IsUUID() runId: string;
  @IsUUID() accountId: string;
  @IsDateString() date: string;
  @IsOptional() @IsString() @Length(1, 80) reference?: string;
}
