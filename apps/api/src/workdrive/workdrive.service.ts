import { NotificationService } from '../common/notification.service';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import * as d from './workdrive.dto';
import { extractText } from './extract';
import { releaseObjects } from '../common/storage-refs';
import { attachment, StorageService, type UploadedBlob } from '../common/storage.service';
import { assertLevel, DriveAccess, EDIT, MANAGE, VIEW, type Level } from './drive-access';

@Injectable()
export class WorkDriveService {
  constructor(private prisma: PrismaService, private audit: AuditService, private storage: StorageService, private notices: NotificationService) {}

  // ───────── access ─────────

  private access(u: AuthUser) { return DriveAccess.load(this.prisma, u); }

  private async folderFor(u: AuthUser, id: string, need: Level, a?: DriveAccess) {
    const row = await this.prisma.workDriveFolder.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!row) throw new NotFoundException('Folder not found');
    const access = (a ?? (await this.access(u))).folder(row.id);
    assertLevel(access, need, 'Folder');
    return { ...row, access };
  }

  private async fileFor(u: AuthUser, id: string, need: Level, a?: DriveAccess) {
    const row = await this.prisma.workDriveFile.findFirst({ where: { id, organizationId: u.organizationId }, include: { versions: { orderBy: { versionNo: 'desc' } } } });
    if (!row) throw new NotFoundException('File not found');
    const access = (a ?? (await this.access(u))).file(row);
    assertLevel(access, need, 'File');
    return { ...row, access };
  }

  /** A folder id supplied in a request body: it must be visible (else 400, as for an unknown id) and editable. */
  private destination(a: DriveAccess, id: string, field: string) {
    if (a.folder(id) < VIEW) throw new BadRequestException(`${field} not found`);
    assertLevel(a.folder(id), EDIT, 'Folder');
  }

  // ───────── folders ─────────

  async listFolders(u: AuthUser, q: d.ListQuery) {
    const page = Number(q.page ?? 1), pageSize = Number(q.pageSize ?? 50);
    const a = await this.access(u);
    if (q.folderId && a.folder(q.folderId) < VIEW) return { total: 0, page, pageSize, items: [] };
    const where: any = { organizationId: u.organizationId, parentId: q.folderId ? q.folderId : null, id: { in: a.folderIds() } };
    if (q.q) where.name = { contains: q.q, mode: 'insensitive' };
    const sort = ['name', 'createdAt', 'updatedAt'].includes(q.sort ?? '') ? q.sort! : 'name';
    const [total, items] = await Promise.all([
      this.prisma.workDriveFolder.count({ where }),
      this.prisma.workDriveFolder.findMany({
        where, orderBy: { [sort]: q.dir ?? 'asc' }, skip: (page - 1) * pageSize, take: pageSize,
        include: { _count: { select: { children: true, files: true } } },
      }),
    ]);
    return { total, page, pageSize, items: items.map((f) => ({ ...f, access: a.folder(f.id) })) };
  }

  async listFiles(u: AuthUser, q: d.ListQuery) {
    const page = Number(q.page ?? 1), pageSize = Number(q.pageSize ?? 50);
    if (!q.folderId) throw new BadRequestException('folderId required');
    const a = await this.access(u);
    const where: any = { organizationId: u.organizationId, folderId: q.folderId };
    // Without access to the folder, only files shared one by one are listed.
    if (a.folder(q.folderId) < VIEW) where.id = { in: a.sharedFileIds() };
    if (q.q) where.name = { contains: q.q, mode: 'insensitive' };
    const sort = ['name', 'createdAt', 'updatedAt', 'sizeBytes'].includes(q.sort ?? '') ? q.sort! : 'name';
    const [total, items] = await Promise.all([
      this.prisma.workDriveFile.count({ where }),
      this.prisma.workDriveFile.findMany({
        where, orderBy: { [sort]: q.dir ?? 'asc' }, skip: (page - 1) * pageSize, take: pageSize,
        include: { versions: { orderBy: { versionNo: 'desc' }, take: 1 } },
      }),
    ]);
    return { total, page, pageSize, items: items.map((f) => ({ ...f, sizeBytes: Number(f.sizeBytes), currentVersionId: f.currentVersion, access: a.file(f) })) };
  }

  async getFolder(u: AuthUser, id: string) {
    return this.folderFor(u, id, VIEW);
  }

  /** Items shared directly with the caller, wherever they sit in the tree. */
  async sharedWithMe(u: AuthUser) {
    const a = await this.access(u);
    const [folders, files] = await Promise.all([
      this.prisma.workDriveFolder.findMany({ where: { organizationId: u.organizationId, id: { in: a.sharedFolderIds() } }, orderBy: { name: 'asc' } }),
      this.prisma.workDriveFile.findMany({ where: { organizationId: u.organizationId, id: { in: a.sharedFileIds() } }, orderBy: { name: 'asc' } }),
    ]);
    return {
      folders: folders.map((f) => ({ ...f, access: a.folder(f.id) })),
      files: files.map((f) => ({ ...f, sizeBytes: Number(f.sizeBytes), access: a.file(f) })),
    };
  }

  async createFolder(u: AuthUser, body: d.FolderDto) {
    if (body.parentId) this.destination(await this.access(u), body.parentId, 'parentId');
    if (body.parentId && body.visibility) throw new BadRequestException('Visibility is set on top-level folders only');
    // Top-level names only need to be unique per creator, so private folder names are not disclosed.
    const exists = await this.prisma.workDriveFolder.findFirst({ where: { organizationId: u.organizationId, parentId: body.parentId ?? null, name: body.name, ...(body.parentId ? {} : { createdById: u.id }) } });
    if (exists) throw new ConflictException('A folder with this name already exists');
    const row = await this.prisma.workDriveFolder.create({
      data: { organizationId: u.organizationId, name: body.name, parentId: body.parentId ?? null, createdById: u.id, visibility: body.parentId ? null : body.visibility ?? 'PRIVATE' },
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'workdrive.folder.created', entity: 'wd_folders', entityId: row.id });
    return row;
  }

  async updateFolder(u: AuthUser, id: string, rawBody: d.FolderPatchDto) {
    const body: any = Object.fromEntries(Object.entries(rawBody).filter(([, v]) => v !== undefined));
    const a = await this.access(u);
    const cur = await this.folderFor(u, id, EDIT, a);
    const moving = 'parentId' in body && body.parentId !== cur.parentId;
    // Moving or changing visibility changes who can see the contents.
    if (moving || 'visibility' in body) assertLevel(cur.access, MANAGE, 'Folder');
    if (moving && body.parentId) {
      // The new parent must belong to this organization and must not be the folder itself or one of its descendants.
      for (let at: string | null = body.parentId, depth = 0; at; depth++) {
        if (at === id || depth > 100) throw new BadRequestException('A folder cannot be moved inside itself');
        const p: { parentId: string | null } | null = await this.prisma.workDriveFolder.findFirst({ where: { id: at, organizationId: u.organizationId }, select: { parentId: true } });
        if (!p) throw new BadRequestException('parentId not found');
        at = p.parentId;
      }
      this.destination(a, body.parentId, 'parentId');
    }
    const parentId: string | null = moving ? body.parentId : cur.parentId;
    if (parentId && body.visibility) throw new BadRequestException('Visibility is set on top-level folders only');
    if (moving) body.visibility = parentId ? null : body.visibility ?? 'PRIVATE';
    else if (body.visibility === null) delete body.visibility;
    if (body.name && body.name !== cur.name) {
      const dup = await this.prisma.workDriveFolder.findFirst({ where: { organizationId: u.organizationId, parentId, name: body.name, ...(parentId ? {} : { createdById: cur.createdById }) } });
      if (dup) throw new ConflictException('A folder with this name already exists');
    }
    const row = await this.prisma.workDriveFolder.update({ where: { id }, data: body });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'workdrive.folder.updated', entity: 'wd_folders', entityId: id, metadata: { fields: Object.keys(body) } });
    return row;
  }

  async deleteFolder(u: AuthUser, id: string) {
    await this.folderFor(u, id, MANAGE);
    const hasChildren = await this.prisma.workDriveFolder.findFirst({ where: { parentId: id } });
    const hasFiles = await this.prisma.workDriveFile.findFirst({ where: { folderId: id } });
    if (hasChildren || hasFiles) throw new ConflictException('Folder is not empty');
    await this.prisma.workDriveFolder.delete({ where: { id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'workdrive.folder.deleted', entity: 'wd_folders', entityId: id });
    return { deleted: true };
  }

  // ───────── files ─────────

  async getFile(u: AuthUser, id: string) {
    const f = await this.fileFor(u, id, VIEW);
    return { ...f, sizeBytes: Number(f.sizeBytes) };
  }

  async upload(u: AuthUser, dto: d.FileUploadDto, blob?: UploadedBlob) {
    const a = await this.access(u);
    const name = dto.name ?? blob?.originalname;
    // An editor of a single shared file may add versions to it without access to its folder.
    const existing = name ? await this.prisma.workDriveFile.findFirst({ where: { organizationId: u.organizationId, folderId: dto.folderId, name } }) : null;
    if (!existing || a.file(existing) < EDIT) {
      if (existing && a.file(existing) >= VIEW) assertLevel(a.file(existing), EDIT, 'File');
      this.destination(a, dto.folderId, 'folderId');
    }
    const stored = await this.storage.put(u.organizationId, blob);
    const saved = await this.addVersion(u, { folderId: dto.folderId, name: dto.name ?? stored.name }, stored.storageKey, stored.sizeBytes, stored.mimeType, stored.checksum);
    const searchText = extractText(dto.name ?? stored.name, blob!.buffer);
    if (searchText) await this.prisma.workDriveFileVersion.updateMany({ where: { storageKey: stored.storageKey }, data: { searchText } });
    await this.prune(u, saved.id);
    return saved;
  }

  /** Applies the "keep the newest N versions" rule. */
  private async prune(u: AuthUser, fileId: string) {
    const rule = await this.prisma.workDriveRetention.findUnique({ where: { organizationId: u.organizationId } });
    if (!rule?.keepVersions) return;
    const old = await this.prisma.workDriveFileVersion.findMany({ where: { fileId, organizationId: u.organizationId }, orderBy: { versionNo: 'desc' }, skip: rule.keepVersions });
    if (!old.length) return;
    await this.prisma.workDriveFileVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
    await releaseObjects(this.prisma, this.storage, u.organizationId, old.map((v) => v.storageKey));
  }

  private async addVersion(u: AuthUser, body: { folderId: string; name: string }, storageKey: string, sizeBytes: number, mimeType: string, checksum: string) {
    const folder = await this.prisma.workDriveFolder.findFirst({ where: { id: body.folderId, organizationId: u.organizationId } });
    if (!folder) throw new BadRequestException('folderId not found');
    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.workDriveFile.findFirst({ where: { organizationId: u.organizationId, folderId: body.folderId, name: body.name } });
      let file: any;
      let versionNo: number;
      if (existing) {
        const last = await tx.workDriveFileVersion.findFirst({ where: { fileId: existing.id }, orderBy: { versionNo: 'desc' } });
        versionNo = (last?.versionNo ?? 0) + 1;
        const ver = await tx.workDriveFileVersion.create({ data: { organizationId: u.organizationId, fileId: existing.id, versionNo, mimeType, sizeBytes: BigInt(sizeBytes), storageKey, checksum, uploadedById: u.id } });
        file = await tx.workDriveFile.update({ where: { id: existing.id }, data: { mimeType, sizeBytes: BigInt(sizeBytes), currentVersion: ver.id } });
      } else {
        const created = await tx.workDriveFile.create({ data: { organizationId: u.organizationId, folderId: body.folderId, name: body.name, mimeType, sizeBytes: BigInt(sizeBytes), currentVersion: null as any, createdById: u.id } });
        const ver = await tx.workDriveFileVersion.create({ data: { organizationId: u.organizationId, fileId: created.id, versionNo: 1, mimeType, sizeBytes: BigInt(sizeBytes), storageKey, checksum, uploadedById: u.id } });
        file = await tx.workDriveFile.update({ where: { id: created.id }, data: { currentVersion: ver.id } });
        versionNo = 1;
      }
      await tx.workDriveActivity.create({ data: { organizationId: u.organizationId, fileId: file.id, userId: u.id, action: existing ? 'VERSION' : 'UPLOAD', meta: { name: body.name, versionNo, sizeBytes, mimeType } } });
      return { file, versionNo, existing: !!existing };
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: result.existing ? 'workdrive.file.versioned' : 'workdrive.file.uploaded', entity: 'wd_files', entityId: result.file.id, metadata: { name: body.name, versionNo: result.versionNo } });
    return { ...result.file, sizeBytes: Number(result.file.sizeBytes), versionNo: result.versionNo };
  }

  async updateFile(u: AuthUser, id: string, rawBody: d.FilePatchDto) {
    const body: any = Object.fromEntries(Object.entries(rawBody).filter(([, v]) => v !== undefined));
    const a = await this.access(u);
    const cur = await this.fileFor(u, id, EDIT, a);
    if (body.folderId && body.folderId !== cur.folderId) {
      assertLevel(cur.access, MANAGE, 'File');
      this.destination(a, body.folderId, 'folderId');
    }
    const folderId = body.folderId ?? cur.folderId, name = body.name ?? cur.name;
    if (folderId !== cur.folderId || name !== cur.name) {
      const dup = await this.prisma.workDriveFile.findFirst({ where: { organizationId: u.organizationId, folderId, name } });
      if (dup) throw new ConflictException('A file with this name already exists');
    }
    const row = await this.prisma.workDriveFile.update({ where: { id }, data: body });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'workdrive.file.updated', entity: 'wd_files', entityId: id, metadata: { fields: Object.keys(body) } });
    return { ...row, sizeBytes: Number(row.sizeBytes) };
  }

  async deleteFile(u: AuthUser, id: string) {
    const f = await this.fileFor(u, id, MANAGE);
    const rule = await this.prisma.workDriveRetention.findUnique({ where: { organizationId: u.organizationId } });
    if (rule?.keepDays && Date.now() - f.createdAt.getTime() < rule.keepDays * 86_400_000) throw new ConflictException(`Files are kept for at least ${rule.keepDays} days and cannot be deleted yet`);
    await this.prisma.workDriveFile.delete({ where: { id } });
    await releaseObjects(this.prisma, this.storage, u.organizationId, f.versions.map((v) => v.storageKey));
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'workdrive.file.deleted', entity: 'wd_files', entityId: id });
    return { deleted: true };
  }

  async download(u: AuthUser, id: string, versionId?: string) {
    const f = await this.fileFor(u, id, VIEW);
    const v = versionId ? f.versions.find((x) => x.id === versionId) : f.versions[0];
    if (!v) throw new NotFoundException('Version not found');
    const content = await this.storage.get(u.organizationId, v.storageKey);
    await this.prisma.workDriveActivity.create({ data: { organizationId: u.organizationId, fileId: f.id, userId: u.id, action: 'DOWNLOAD', meta: { name: f.name, versionNo: v.versionNo } } });
    return attachment(content, f.name, v.mimeType);
  }

  /** Roles and departments something can be shared with. */
  async groups(u: AuthUser) {
    const [roles, departments] = await Promise.all([
      this.prisma.role.findMany({ where: { OR: [{ organizationId: u.organizationId }, { organizationId: null }] }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.hrDepartment.findMany({ where: { organizationId: u.organizationId }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    return { roles, departments };
  }

  /** Active members of the organization, for the share picker. */
  async people(u: AuthUser) {
    const rows = await this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE' }, include: { user: { select: { id: true, fullName: true, email: true } } } });
    return rows.map((r) => r.user);
  }

  // ───────── shares ─────────

  private async assertManages(u: AuthUser, target: { fileId?: string | null; folderId?: string | null }) {
    if (target.fileId) await this.fileFor(u, target.fileId, MANAGE);
    else await this.folderFor(u, target.folderId!, MANAGE);
  }

  /** Who an item is shared with is visible to the people who can manage it. */
  async listShares(u: AuthUser, q: d.ListQuery) {
    if (!q.fileId === !q.folderId) throw new BadRequestException('Give either fileId or folderId');
    await this.assertManages(u, q);
    return this.prisma.workDriveShare.findMany({ where: { organizationId: u.organizationId, fileId: q.fileId, folderId: q.folderId }, orderBy: { createdAt: 'desc' } });
  }

  async createShare(u: AuthUser, body: d.ShareDto) {
    if (!body.fileId && !body.folderId) throw new BadRequestException('fileId or folderId required');
    if (body.fileId && body.folderId) throw new BadRequestException('share either a file or a folder, not both');
    await this.assertManages(u, body);
    if ([body.sharedWithId, body.roleId, body.departmentId].filter(Boolean).length !== 1) throw new BadRequestException('Share with one person, one role or one department');
    const org = u.organizationId;
    if (body.sharedWithId && !(await this.prisma.organizationUser.findFirst({ where: { organizationId: org, userId: body.sharedWithId, status: 'ACTIVE' } })))
      throw new BadRequestException('That user is not a member of this organization');
    if (body.roleId && !(await this.prisma.role.findFirst({ where: { id: body.roleId, OR: [{ organizationId: org }, { organizationId: null }] } }))) throw new BadRequestException('Role not found');
    if (body.departmentId && !(await this.prisma.hrDepartment.findFirst({ where: { id: body.departmentId, organizationId: org } }))) throw new BadRequestException('Department not found');
    const exists = await this.prisma.workDriveShare.findFirst({ where: { organizationId: u.organizationId, fileId: body.fileId ?? null, folderId: body.folderId ?? null, sharedWithId: body.sharedWithId ?? null, roleId: body.roleId ?? null, departmentId: body.departmentId ?? null } });
    if (exists) throw new ConflictException('Already shared with them');
    const row = await this.prisma.workDriveShare.create({ data: { organizationId: u.organizationId, ...body, sharedById: u.id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'workdrive.share.created', entity: 'wd_shares', entityId: row.id });
    if (body.sharedWithId) await this.notices.notify(u.organizationId, [body.sharedWithId], { title: `A ${body.fileId ? 'file' : 'folder'} was shared with you`, link: body.fileId ? `/workdrive/files/${body.fileId}` : `/workdrive?folderId=${body.folderId}` }, u.id);
    return row;
  }

  private async managedShare(u: AuthUser, id: string) {
    const cur = await this.prisma.workDriveShare.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Share not found');
    await this.assertManages(u, cur);
    return cur;
  }

  async updateShare(u: AuthUser, id: string, rawBody: d.SharePatchDto) {
    const body: any = Object.fromEntries(Object.entries(rawBody).filter(([, v]) => v !== undefined));
    await this.managedShare(u, id);
    const row = await this.prisma.workDriveShare.update({ where: { id }, data: body });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'workdrive.share.updated', entity: 'wd_shares', entityId: id, metadata: { role: row.role } });
    return row;
  }

  async deleteShare(u: AuthUser, id: string) {
    await this.managedShare(u, id);
    await this.prisma.workDriveShare.delete({ where: { id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'workdrive.share.deleted', entity: 'wd_shares', entityId: id });
    return { deleted: true };
  }

  // ───────── activity ─────────

  async listActivity(u: AuthUser, q: d.ActivityQuery) {
    const page = Number(q.page ?? 1), pageSize = Number(q.pageSize ?? 50);
    const a = await this.access(u);
    const where: any = { organizationId: u.organizationId };
    if (q.fileId) { await this.fileFor(u, q.fileId, VIEW, a); where.fileId = q.fileId; }
    else if (!u.permissions.has('workdrive.admin')) where.file = { OR: [{ folderId: { in: a.folderIds() } }, { id: { in: a.sharedFileIds() } }] };
    if (q.action) where.action = q.action;
    if (q.q) where.action = { contains: q.q, mode: 'insensitive' };
    const [total, items] = await Promise.all([
      this.prisma.workDriveActivity.count({ where }),
      this.prisma.workDriveActivity.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { total, page, pageSize, items };
  }

  // ───────── search ─────────

  async search(u: AuthUser, q: string) {
    const a = await this.access(u);
    const name = { contains: q, mode: 'insensitive' as const };
    const [folders, files] = await Promise.all([
      this.prisma.workDriveFolder.findMany({ where: { organizationId: u.organizationId, id: { in: a.folderIds() }, name }, take: 10 }),
      this.prisma.workDriveFile.findMany({
        where: {
          organizationId: u.organizationId,
          AND: [
            { OR: [{ folderId: { in: a.folderIds() } }, { id: { in: a.sharedFileIds() } }] },
            // Content of the newest version only is compared below, so old text does not match.
            { OR: [{ name }, { versions: { some: { searchText: name } } }] },
          ],
        },
        include: { versions: { orderBy: { versionNo: 'desc' }, take: 1, select: { searchText: true } } }, take: 30,
      }),
    ]);
    return { folders: folders.map((f) => ({ ...f, type: 'folder' })), files: files
      .filter((f) => [f.name, f.versions[0]?.searchText ?? ''].some((t) => t.toLowerCase().includes(q.toLowerCase())))
      .slice(0, 10).map(({ versions, ...f }) => ({ ...f, type: 'file', sizeBytes: Number(f.sizeBytes) })) };
  }
}
