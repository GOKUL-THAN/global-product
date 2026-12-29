import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, Res, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import * as dto from './dto';
import { AllowWithoutMfa, Public } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import type { AuthUser } from '../common/auth.types';
import { loadEnv } from '../common/env';

const strict = { default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } };

@ApiTags('auth')
@ApiBearerAuth()
@Controller('auth')
export class AuthController {
  private env = loadEnv();
  constructor(private auth: AuthService) {}

  private ctx(req: Request) { return { ip: req.ip, userAgent: req.headers['user-agent'] }; }
  /**
   * The refresh token goes into an httpOnly cookie. The web app never sees it in a response body: browsers set
   * Origin themselves, so page script (including injected script) cannot ask for the token. Other clients still get it.
   */
  private withCookie<T extends { refreshToken: string }>(req: Request, res: Response, t: T): T | Omit<T, 'refreshToken'> {
    res.cookie('gm_refresh', t.refreshToken, { httpOnly: true, sameSite: 'strict', secure: this.env.isProd, path: this.env.cookiePath, maxAge: this.env.refreshTtlDays * 86400e3 });
    if (req.headers.origin !== this.env.webOrigin) return t;
    const { refreshToken: _, ...rest } = t;
    return rest;
  }

  @Public() @Throttle(strict) @Post('register')
  async register(@Body() d: dto.RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.withCookie(req, res, await this.auth.register(d, this.ctx(req)));
  }
  @Public() @Throttle(strict) @HttpCode(200) @Post('login')
  async login(@Body() d: dto.LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.withCookie(req, res, await this.auth.login(d, this.ctx(req)));
  }
  @Public() @Throttle(strict) @HttpCode(200) @Post('refresh')
  async refresh(@Body() d: dto.RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.withCookie(req, res, await this.auth.refresh(d.refreshToken ?? req.cookies?.gm_refresh, this.ctx(req)));
  }
  @AllowWithoutMfa() @Post('logout') @HttpCode(200)
  logout(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response) {
    res.clearCookie('gm_refresh', { path: this.env.cookiePath });
    return this.auth.logout(u.sessionId, u.id);
  }
  @Public() @HttpCode(200) @Post('verify-email') verify(@Body() d: dto.TokenDto) { return this.auth.verifyEmail(d.token); }
  @Public() @Throttle(strict) @HttpCode(200) @Post('forgot-password') forgot(@Body() d: dto.EmailDto) { return this.auth.forgotPassword(d.email); }
  @Public() @Throttle(strict) @HttpCode(200) @Post('reset-password') reset(@Body() d: dto.ResetPasswordDto) { return this.auth.resetPassword(d); }
  @Public() @HttpCode(200) @Post('invitations/accept') accept(@Body() d: dto.AcceptInviteDto) { return this.auth.acceptInvite(d); }

  @Throttle(strict) @Post('resend-verification') @HttpCode(200) resend(@CurrentUser() u: AuthUser) { return this.auth.resendVerification(u.id); }
  @AllowWithoutMfa() @Get('me') me(@CurrentUser() u: AuthUser) { return this.auth.me(u.id, u.organizationId); }
  @AllowWithoutMfa() @Put('me/preferences') preferences(@CurrentUser() u: AuthUser, @Body() d: dto.PreferencesDto) { return this.auth.setPreferences(u.id, d); }
  @AllowWithoutMfa() @Post('switch-org') @HttpCode(200)
  async switchOrg(@CurrentUser() u: AuthUser, @Body() d: dto.SwitchOrgDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.withCookie(req, res, await this.auth.switchOrg(u.id, d.organizationId, this.ctx(req)));
  }
  @Throttle(strict) @Post('change-password') @HttpCode(200) changePassword(@CurrentUser() u: AuthUser, @Body() d: dto.ChangePasswordDto, @Req() req: Request) {
    return this.auth.changePassword(u.id, u.sessionId, d, this.ctx(req));
  }
  @AllowWithoutMfa() @Get('activity') activity(@CurrentUser() u: AuthUser) { return this.auth.activity(u.id); }
  @AllowWithoutMfa() @Post('mfa/setup') @HttpCode(200) mfaSetup(@CurrentUser() u: AuthUser) { return this.auth.mfaSetup(u.id); }
  @AllowWithoutMfa() @Post('mfa/enable') @HttpCode(200) mfaEnable(@CurrentUser() u: AuthUser, @Body() d: dto.MfaCodeDto) { return this.auth.mfaEnable(u.id, d.code); }
  @Post('mfa/disable') @HttpCode(200) mfaDisable(@CurrentUser() u: AuthUser, @Body() d: dto.MfaCodeDto) { return this.auth.mfaDisable(u.id, d.code); }
  @AllowWithoutMfa() @Get('sessions') sessions(@CurrentUser() u: AuthUser) { return this.auth.listSessions(u.id); }
  @AllowWithoutMfa() @Delete('sessions/:id') revoke(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.auth.revokeSession(u.id, id); }
}
