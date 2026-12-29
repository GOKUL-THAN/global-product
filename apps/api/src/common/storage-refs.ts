import type { PrismaService } from '../prisma/prisma.service';
import type { StorageService } from './storage.service';

/** Removes stored bytes only when no record of any app still points at them. */
export async function releaseObjects(prisma: PrismaService, storage: StorageService, org: string, keys: string[]) {
  for (const storageKey of new Set(keys)) {
    const where = { organizationId: org, storageKey };
    const counts = await Promise.all([
      prisma.workDriveFileVersion.count({ where }), prisma.signDocumentVersion.count({ where }), prisma.signTemplate.count({ where }),
      prisma.deskAttachment.count({ where }), prisma.hrDocument.count({ where }), prisma.mailAttachment.count({ where }), prisma.projAttachment.count({ where }), prisma.creatorFile.count({ where }),
    ]);
    if (counts.every((c) => !c)) await storage.remove(org, storageKey);
  }
}
