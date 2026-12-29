import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes } from '@nestjs/swagger';
import { MAX_UPLOAD_BYTES, type UploadedBlob } from '../common/storage.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { WorkDriveService } from './workdrive.service';
import * as d from './workdrive.dto';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const R = RequirePermissions('workdrive.read');
const W = RequirePermissions('workdrive.write');
const A = RequirePermissions('workdrive.admin');
type U = AuthUser;

@ApiTags('workdrive') @ApiBearerAuth() @RequireProduct('workdrive')
@Controller('workdrive')
export class WorkDriveController {
  constructor(private s: WorkDriveService) {}

  // folders
  @Get('folders') @R folders(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.listFolders(u, q); }
  @Get('folders/:id') @R folder(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.getFolder(u, id); }
  @Post('folders') @W createFolder(@CurrentUser() u: U, @Body() b: d.FolderDto) { return this.s.createFolder(u, b); }
  @Patch('folders/:id') @W updateFolder(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.FolderPatchDto) { return this.s.updateFolder(u, id, b); }
  @Delete('folders/:id') @W deleteFolder(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteFolder(u, id); }

  // files
  @Get('files') @R files(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.listFiles(u, q); }
  @Get('files/:id') @R file(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.getFile(u, id); }
  @Post('files/upload') @W @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  upload(@CurrentUser() u: U, @Body() b: d.FileUploadDto, @UploadedFile() file?: UploadedBlob) { return this.s.upload(u, b, file); }
  @Patch('files/:id') @W updateFile(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.FilePatchDto) { return this.s.updateFile(u, id, b); }
  @Delete('files/:id') @W deleteFile(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteFile(u, id); }
  @Get('files/:id/download') @R download(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @Query() q: d.DownloadQuery) { return this.s.download(u, id, q.versionId); }
  @Get('people') @R people(@CurrentUser() u: U) { return this.s.people(u); }

  @Get('groups') @W groups(@CurrentUser() u: U) { return this.s.groups(u); }

  @Get('shared-with-me') @R sharedWithMe(@CurrentUser() u: U) { return this.s.sharedWithMe(u); }

  // shares
  @Get('shares') @R shares(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.listShares(u, q); }
  @Post('shares') @W createShare(@CurrentUser() u: U, @Body() b: d.ShareDto) { return this.s.createShare(u, b); }
  @Patch('shares/:id') @W updateShare(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string, @Body() b: d.SharePatchDto) { return this.s.updateShare(u, id, b); }
  @Delete('shares/:id') @W deleteShare(@CurrentUser() u: U, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteShare(u, id); }

  // activity
  @Get('activity') @R activity(@CurrentUser() u: U, @Query() q: d.ActivityQuery) { return this.s.listActivity(u, q); }

  // search
  @Get('search') @R search(@CurrentUser() u: U, @Query() q: d.ListQuery) { return this.s.search(u, q.q ?? ''); }
}
