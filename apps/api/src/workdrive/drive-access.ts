import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/auth.types';

export const NONE = 0, VIEW = 1, EDIT = 2, MANAGE = 3;
export type Level = 0 | 1 | 2 | 3;

interface Node { id: string; parentId: string | null; createdById: string | null; visibility: string | null }
interface FileRef { id: string; folderId: string; createdById: string | null }

const shareLevel = (role: string): Level => (role === 'OWNER' ? MANAGE : role === 'EDITOR' ? EDIT : VIEW);
const max = (a: Level, b: Level): Level => (a > b ? a : b);

/**
 * Effective access of one user, computed from the organization's folder tree and that user's shares.
 * - workdrive.admin manages everything.
 * - Creators manage their own folders (and everything below them).
 * - A share applies to the folder or file and, for folders, everything below.
 * - An ORGANIZATION root folder ("team folder") lets every WorkDrive user view and, with workdrive.write, edit.
 */
export class DriveAccess {
  private memo = new Map<string, Level>();

  private constructor(
    private u: AuthUser,
    private nodes: Map<string, Node>,
    private folderShares: Map<string, Level>,
    private fileShares: Map<string, Level>,
  ) {}

  static async load(prisma: PrismaService, u: AuthUser) {
    const [roles, employee] = await Promise.all([
      prisma.userRole.findMany({ where: { organizationId: u.organizationId, userId: u.id }, select: { roleId: true } }),
      prisma.hrEmployee.findFirst({ where: { organizationId: u.organizationId, userId: u.id, status: 'ACTIVE' }, select: { departmentId: true } }),
    ]);
    const mine = [{ sharedWithId: u.id }, { roleId: { in: roles.map((r) => r.roleId) } }, ...(employee?.departmentId ? [{ departmentId: employee.departmentId }] : [])];
    const [folders, shares] = await Promise.all([
      prisma.workDriveFolder.findMany({ where: { organizationId: u.organizationId }, select: { id: true, parentId: true, createdById: true, visibility: true } }),
      prisma.workDriveShare.findMany({ where: { organizationId: u.organizationId, OR: mine }, select: { fileId: true, folderId: true, role: true } }),
    ]);
    const folderShares = new Map<string, Level>(), fileShares = new Map<string, Level>();
    for (const s of shares) {
      const [map, id] = s.folderId ? [folderShares, s.folderId] : [fileShares, s.fileId!];
      map.set(id, max(map.get(id) ?? NONE, shareLevel(s.role)));
    }
    return new DriveAccess(u, new Map(folders.map((f) => [f.id, f])), folderShares, fileShares);
  }

  private get isAdmin() { return this.u.permissions.has('workdrive.admin'); }
  private cap(l: Level): Level { return !this.u.permissions.has('workdrive.write') && l > VIEW ? VIEW : l; }

  folder(id: string): Level {
    const known = this.memo.get(id);
    if (known !== undefined) return known;
    const n = this.nodes.get(id);
    if (!n) return NONE;
    this.memo.set(id, NONE); // guards against a parent cycle
    const inherited = n.parentId ? this.folder(n.parentId) : n.visibility === 'ORGANIZATION' ? EDIT : NONE;
    let level = max(inherited, this.folderShares.get(id) ?? NONE);
    // Creating a subfolder does not outlive losing access to the folder it sits in.
    if (this.isAdmin || (n.createdById === this.u.id && (!n.parentId || inherited >= VIEW))) level = MANAGE;
    level = this.cap(level);
    this.memo.set(id, level);
    return level;
  }

  file(f: FileRef): Level {
    let level = this.folder(f.folderId);
    if (this.isAdmin || (f.createdById === this.u.id && level >= VIEW)) level = MANAGE;
    return this.cap(max(level, this.fileShares.get(f.id) ?? NONE));
  }

  folderIds(): string[] { return [...this.nodes.keys()].filter((id) => this.folder(id) >= VIEW); }
  /** Files shared directly, which may sit in folders the user cannot open. */
  sharedFileIds(): string[] { return [...this.fileShares.keys()]; }
  sharedFolderIds(): string[] { return [...this.folderShares.keys()]; }
}

/** Items the user cannot see are reported as missing, so their existence is not disclosed. */
export function assertLevel(have: Level, need: Level, what: 'Folder' | 'File') {
  if (have < VIEW) throw new NotFoundException(`${what} not found`);
  if (have < need) throw new ForbiddenException(`You do not have permission to change this ${what.toLowerCase()}`);
}
