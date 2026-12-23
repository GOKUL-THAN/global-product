import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;
const EXT: Record<string, string> = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg' };

/**
 * Sign → WorkDrive: files each completed document in the sender's private "Signed documents" folder.
 * The WorkDrive version points at the same write-once stored object that was signed, so the content is identical.
 */
@Injectable()
export class DriveIntegration {
  async onSignCompleted(tx: Tx, org: string, p: { requestId: string }) {
    if (!(await tx.subscription.count({ where: { organizationId: org, status: 'ACTIVE', product: { key: 'workdrive' } } }))) return;
    const key = `sign.completed:${p.requestId}`;
    if (await tx.integrationLink.findUnique({ where: { organizationId_key: { organizationId: org, key } } })) return;
    const req = await tx.signSignatureRequest.findFirst({ where: { id: p.requestId, organizationId: org, status: 'COMPLETED' }, include: { document: true } });
    if (!req?.createdById || !req.documentVersionId) return;
    const version = await tx.signDocumentVersion.findFirst({ where: { id: req.documentVersionId, organizationId: org } });
    if (!version) return;

    const owner = req.createdById;
    const folder = (await tx.workDriveFolder.findFirst({ where: { organizationId: org, parentId: null, name: 'Signed documents', createdById: owner } }))
      ?? (await tx.workDriveFolder.create({ data: { organizationId: org, name: 'Signed documents', createdById: owner, visibility: 'PRIVATE' } }));
    const ext = EXT[version.mimeType] ?? '';
    const base = req.document.title.replace(/[\\/\x00-\x1f]/g, '_').slice(0, 200);
    const taken = await tx.workDriveFile.findFirst({ where: { organizationId: org, folderId: folder.id, name: base + ext } });
    const name = taken ? `${base} (${p.requestId.slice(0, 8)})${ext}` : base + ext;

    const file = await tx.workDriveFile.create({ data: { organizationId: org, folderId: folder.id, name, mimeType: version.mimeType, sizeBytes: version.sizeBytes, createdById: owner } });
    const v = await tx.workDriveFileVersion.create({ data: { organizationId: org, fileId: file.id, versionNo: 1, mimeType: version.mimeType, sizeBytes: version.sizeBytes, storageKey: version.storageKey, checksum: version.checksum, uploadedById: owner } });
    await tx.workDriveFile.update({ where: { id: file.id }, data: { currentVersion: v.id } });
    await tx.workDriveActivity.create({ data: { organizationId: org, fileId: file.id, userId: owner, action: 'UPLOAD', meta: { source: 'sign', requestId: p.requestId } } });
    await tx.integrationLink.create({ data: { organizationId: org, key, entityType: 'WorkDriveFile', entityId: file.id } });
  }
}
