import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, Equals, IsArray, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export class ListQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() status?: string;
}
export class DocumentDto {
  @IsString() @Length(1, 200) title: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  /** Create from a template instead of uploading a file. */
  @IsOptional() @IsUUID() templateId?: string;
}
export class TemplateDto { @IsString() @Length(1, 120) name: string }
export class SignerDto {
  @IsEmail() email: string;
  @IsOptional() @IsString() @Length(1, 120) name?: string;
}
export class RequestDto {
  @IsUUID() documentId: string;
  @IsString() @Length(1, 200) title: string;
  @IsOptional() @IsString() @MaxLength(1000) message?: string;
  /** Signing order is the array order. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => SignerDto) signers: SignerDto[];
  @IsOptional() @IsInt() @Min(1) @Max(365) expiresInDays?: number;
}
export class SignDto {
  @IsString() @Length(1, 120) name: string;
  @IsIn(['TYPED', 'DRAWN']) signatureType: 'TYPED' | 'DRAWN';
  /** The typed name, or a PNG data URL of the drawing. */
  @IsString() @Length(1, 90000) signatureData: string;
  @Equals(true, { message: 'You must agree to sign electronically' }) consent: boolean;
}
export class DeclineDto { @IsOptional() @IsString() @MaxLength(500) reason?: string }
export class TokenParam { @Matches(/^[A-Za-z0-9_-]{43}$/) token: string }
