import { IsArray, IsBoolean, IsEnum, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';

export const FOLDER_ACTIONS = ['CREATE', 'RENAME', 'MOVE', 'DELETE', 'RESTORE'] as const;
export const FILE_ACTIONS = ['UPLOAD', 'DOWNLOAD', 'SHARE', 'RENAME', 'MOVE', 'VERSION', 'DELETE', 'RESTORE'] as const;
export const VISIBILITIES = ['PRIVATE', 'ORGANIZATION'] as const;
export const SHARE_ROLES = ['VIEWER', 'EDITOR', 'OWNER'] as const;

export class ListQuery {
  @IsOptional() @IsString() page?: string;
  @IsOptional() @IsString() pageSize?: string;
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsString() sort?: string;
  @IsOptional() @IsString() dir?: string;
  @IsOptional() @IsUUID() folderId?: string;
  @IsOptional() @IsUUID() fileId?: string;
}

export class FolderDto {
  @IsString() @Length(1, 120) name: string;
  @IsOptional() @IsUUID() parentId?: string;
  @IsOptional() @IsIn(VISIBILITIES) visibility?: string;
}

export class FolderPatchDto {
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsUUID() parentId?: string;
  @IsOptional() @IsIn(VISIBILITIES) visibility?: string;
}

export class FileUploadDto {
  @IsUUID() folderId: string;
  /** Defaults to the uploaded file's name. */
  @IsOptional() @IsString() @Length(1, 255) name?: string;
}

export class DownloadQuery {
  @IsOptional() @IsUUID() versionId?: string;
}

export class FilePatchDto {
  @IsOptional() @IsString() @Length(1, 255) name?: string;
  @IsOptional() @IsUUID() folderId?: string;
}

export class ShareDto {
  /** Give exactly one of sharedWithId, roleId, departmentId. */
  @IsOptional() @IsUUID() sharedWithId?: string;
  @IsOptional() @IsUUID() roleId?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsOptional() @IsIn(SHARE_ROLES) role?: string;
  @IsOptional() @IsUUID() fileId?: string;
  @IsOptional() @IsUUID() folderId?: string;
}

export class SharePatchDto {
  @IsOptional() @IsIn(SHARE_ROLES) role?: string;
}

export class ActivityQuery extends ListQuery {
  @IsOptional() @IsString() action?: string;
}
