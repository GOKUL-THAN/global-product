import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, IsUUID, IsArray, ValidateIf } from 'class-validator';

const PW = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/;
const PW_MSG = 'Password must be 10-128 chars with upper, lower case and a digit';

export class RegisterDto {
  @IsString() @Length(2, 100) fullName: string;
  @IsEmail() @MaxLength(254) email: string;
  @Matches(PW, { message: PW_MSG }) password: string;
  @IsString() @Length(2, 120) organizationName: string;
}
export class LoginDto {
  @IsEmail() email: string;
  @IsString() @MaxLength(128) password: string;
  @IsOptional() @IsString() @Length(6, 6) mfaCode?: string;
  @IsOptional() @IsUUID() organizationId?: string;
}
export class RefreshDto { @IsOptional() @IsString() refreshToken?: string }
export class TokenDto { @IsString() @Length(10, 200) token: string }
export class EmailDto { @IsEmail() email: string }
export class ResetPasswordDto {
  @IsString() @Length(10, 200) token: string;
  @Matches(PW, { message: PW_MSG }) password: string;
}
export class ChangePasswordDto {
  @IsString() @Length(1, 128) currentPassword: string;
  @Matches(PW, { message: PW_MSG }) newPassword: string;
}
export class PreferencesDto {
  /** An IANA zone such as Asia/Kolkata, or null to follow the organization. */
  @ValidateIf((_o, v) => v !== null) @IsString() @Length(1, 60) timeZone: string | null;
}
export class SwitchOrgDto { @IsUUID() organizationId: string }
export class MfaCodeDto { @IsString() @Length(6, 6) code: string }
export class AcceptInviteDto {
  @IsString() @Length(10, 200) token: string;
  @IsOptional() @IsString() @Length(2, 100) fullName?: string;
  @IsOptional() @Matches(PW, { message: PW_MSG }) password?: string;
}
export class InviteDto {
  @IsEmail() email: string;
  @IsUUID() roleId: string;
  @IsArray() @IsString({ each: true }) products: string[];
}
