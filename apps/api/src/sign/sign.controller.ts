import { Body, Controller, Delete, Get, HttpCode, Ip, Headers, Param, ParseUUIDPipe, Post, Query, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { SignService } from './sign.service';
import * as d from './sign.dto';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { MAX_UPLOAD_BYTES, type UploadedBlob } from '../common/storage.service';

const R = RequirePermissions('sign.read');
const W = RequirePermissions('sign.write');
const File = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }));
type U = AuthUser;

@ApiTags('sign') @ApiBearerAuth() @RequireProduct('sign')
@Controller('sign')
export class SignController {
  constructor(private s: SignService) {}

  @Get('documents') @R documents(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.listDocuments(u, q); }
  @Get('documents/:id') @R document(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.getDocument(u, id); }
  @Get('documents/:id/certificate') @R async certificate(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return new StreamableFile(await this.s.certificate(u, id), { type: 'application/pdf', disposition: 'attachment; filename="certificate.pdf"' }); }
  @Get('documents/:id/file') @R file(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.documentFile(u, id); }
  @Post('documents') @W @ApiConsumes('multipart/form-data') @File() createDocument(@CurrentUser() u: U, @Body() b: d.DocumentDto, @UploadedFile() f?: UploadedBlob) { return this.s.createDocument(u, b, f); }
  @Post('documents/:id/version') @W @ApiConsumes('multipart/form-data') @File() version(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() f?: UploadedBlob) { return this.s.addVersion(u, id, f); }
  @Post('documents/:id/verify') @R @HttpCode(200) @ApiConsumes('multipart/form-data') @File() verify(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() f?: UploadedBlob) { return this.s.verify(u, id, f); }
  @Delete('documents/:id') @W deleteDocument(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteDocument(u, id); }

  @Get('templates') @R templates(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.listTemplates(u, q); }
  @Post('templates') @W @ApiConsumes('multipart/form-data') @File() createTemplate(@CurrentUser() u: U, @Body() b: d.TemplateDto, @UploadedFile() f?: UploadedBlob) { return this.s.createTemplate(u, b, f); }
  @Post('templates/:id/bulk-send') @W bulkSend(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.BulkSendDto) { return this.s.bulkSend(u, id, b); }
  @Delete('templates/:id') @W deleteTemplate(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteTemplate(u, id); }

  @Get('requests') @R requests(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.listRequests(u, q); }
  @Get('awaiting-me') @R awaitingMe(@CurrentUser() u: U) { return this.s.awaitingMe(u); }
  @Post('awaiting-me/:id/open') @R @HttpCode(200) openMine(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.openMine(u, id); }
  @Get('requests/:id') @R request(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.getRequest(u, id); }
  @Post('requests') @W createRequest(@CurrentUser() u: U, @Body() b: d.RequestDto) { return this.s.createRequest(u, b); }
  @Post('requests/:id/cancel') @W cancel(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.cancelRequest(u, id); }
  @Post('requests/:id/remind') @W remind(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.remind(u, id); }

  @Get('summary') @R summary(@CurrentUser() u: U) { return this.s.summary(u); }
}

/** Signer-facing endpoints. No login: the secret link emailed to the signer is the credential. */
@ApiTags('sign (public)')
@Controller('sign/public')
export class SignPublicController {
  constructor(private s: SignService) {}
  @Public() @Get(':token') view(@Param() p: d.TokenParam, @Ip() ip: string, @Headers('user-agent') ua?: string) { return this.s.publicView(p.token, { ip, ua }); }
  @Public() @Get(':token/file') file(@Param() p: d.TokenParam) { return this.s.publicFile(p.token); }
  @Public() @Post(':token/sign') @HttpCode(200) sign(@Param() p: d.TokenParam, @Body() b: d.SignDto, @Ip() ip: string, @Headers('user-agent') ua?: string) { return this.s.sign(p.token, b, { ip, ua }); }
  @Public() @Post(':token/decline') @HttpCode(200) decline(@Param() p: d.TokenParam, @Body() b: d.DeclineDto, @Ip() ip: string, @Headers('user-agent') ua?: string) { return this.s.decline(p.token, b, { ip, ua }); }
}
