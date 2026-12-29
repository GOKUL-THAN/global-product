import { LOCALES } from '../i18n/translate';
import { IsZone } from '../i18n/validators';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, IsUUID, IsArray, IsIn } from 'class-validator';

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

/** Only the caller's own. Null goes back to the organization's default. */
export class PreferencesDto {
  @IsOptional() @IsIn(LOCALES) locale?: string | null;
  @IsOptional() @IsZone() timeZone?: string | null;
}
