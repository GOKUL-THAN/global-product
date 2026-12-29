import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { MailService } from '../common/mail.service';
import { attachment, sha256, StorageService, type StoredFile, type UploadedBlob } from '../common/storage.service';
import { loadEnv } from '../common/env';
import type { AuthUser } from '../common/auth.types';
import * as d from './sign.dto';
import { releaseObjects } from '../common/storage-refs';
import { textPdf } from '../common/pdf';
import { DriveAccess, VIEW } from '../workdrive/drive-access';

const SIGNABLE = ['application/pdf', 'image/png', 'image/jpeg'];
type Client = { ip?: string; ua?: string };
type Tx = Prisma.TransactionClient;

/** EXPIRED is derived at read time, like quote expiry, so it is always current without a job. */
const effective = (r: { status: string; expiresAt: Date | null }) => (r.status === 'SENT' && r.expiresAt && r.expiresAt < new Date() ? 'EXPIRED' : r.status);
const newToken = () => { const token = randomBytes(32).toString('base64url'); return { token, hash: sha256(Buffer.from(token)) }; };
const publicSigner = (s: any) => { const { tokenHash, ...rest } = s; return rest; };

@Injectable()
export class SignService {
  private env = loadEnv();
  constructor(private prisma: PrismaService, private audit: AuditService, private mail: MailService, private storage: StorageService) {}

  // ───────── documents ─────────

  async listDocuments(u: AuthUser, q: d.ListQuery) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where: Prisma.SignDocumentWhereInput = { organizationId: u.organizationId, ...(q.status ? { status: q.status } : {}), ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}) };
    const [total, items] = await Promise.all([
      this.prisma.signDocument.count({ where }),
      this.prisma.signDocument.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, include: { _count: { select: { requests: true } } } }),
    ]);
    return { total, page, pageSize, items };
  }

  private async ownDocument(u: AuthUser, id: string) {
    const doc = await this.prisma.signDocument.findFirst({ where: { id, organizationId: u.organizationId }, include: { versions: { orderBy: { versionNo: 'desc' } }, requests: { orderBy: { createdAt: 'desc' } } } });
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }

  async getDocument(u: AuthUser, id: string) {
    const doc = await this.ownDocument(u, id);
    return {
      ...doc,
      versions: doc.versions.map(({ storageKey, sizeBytes, ...v }) => ({ ...v, sizeBytes: Number(sizeBytes) })),
      requests: doc.requests.map((r) => ({ ...r, status: effective(r) })),
    };
  }

  async documentFile(u: AuthUser, id: string) {
    const doc = await this.ownDocument(u, id);
    const v = doc.versions[0];
    if (!v) throw new NotFoundException('Document has no file');
    return attachment(await this.storage.get(u.organizationId, v.storageKey), fileName(doc.title, v.mimeType), v.mimeType);
  }

  async awaitingMe(u: AuthUser) {
    const email = u.email.trim().toLowerCase();
    const reqs = await this.prisma.signSignatureRequest.findMany({
      where: {
        organizationId: u.organizationId,
        status: 'SENT',
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        signatures: { some: { signatoryEmail: email, status: { in: ['SENT', 'VIEWED'] } } },
      },
      include: {
        document: { select: { id: true, title: true } },
        signatures: { orderBy: { order: 'asc' }, select: { id: true, signatoryEmail: true, status: true, order: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return reqs
      .map((r) => ({
        requestId: r.id,
        documentId: r.document.id,
        documentTitle: r.document.title,
        subject: r.title,
        expiresAt: r.expiresAt,
        createdAt: r.createdAt,
      }));
  }

  /** Signing from the inbox: a fresh link for the signed-in person's own turn. The emailed one stops working. */
  async openMine(u: AuthUser, requestId: string) {
    const mine = await this.prisma.signSignature.findFirst({
      where: { requestId, organizationId: u.organizationId, signatoryEmail: u.email.trim().toLowerCase(), status: { in: ['SENT', 'VIEWED'] } },
      include: { request: true },
    });
    if (!mine || effective(mine.request) !== 'SENT') throw new NotFoundException('There is nothing for you to sign on this request');
    const { token, hash } = newToken();
    await this.prisma.signSignature.update({ where: { id: mine.id }, data: { tokenHash: hash } });
    return { token };
  }

  async createDocument(u: AuthUser, body: d.DocumentDto, blob?: UploadedBlob) {
    let file: Omit<StoredFile, 'name'>;
    if (body.templateId) {
      if (blob) throw new BadRequestException('Send either a file or a template, not both');
      const t = await this.prisma.signTemplate.findFirst({ where: { id: body.templateId, organizationId: u.organizationId } });
      if (!t) throw new BadRequestException('templateId not found');
      // Stored objects are immutable, so the document can point at the template's object.
      const content = await this.storage.get(u.organizationId, t.storageKey);
      file = { storageKey: t.storageKey, mimeType: t.mimeType, sizeBytes: Number(t.sizeBytes), checksum: sha256(content) };
    } else if (body.workdriveFileId) {
      if (blob) throw new BadRequestException('Send either a file or a WorkDrive file, not both');
      file = await this.storage.put(u.organizationId, await this.fromDrive(u, body.workdriveFileId), { allow: SIGNABLE });
    } else file = await this.storage.put(u.organizationId, blob, { allow: SIGNABLE });
    const doc = await this.prisma.$transaction(async (tx) => {
      const row = await tx.signDocument.create({ data: { organizationId: u.organizationId, title: body.title, description: body.description, templateId: body.templateId, createdById: u.id } });
      const v = await tx.signDocumentVersion.create({ data: versionData(u, row.id, 1, file) });
      return tx.signDocument.update({ where: { id: row.id }, data: { currentVersion: v.id } });
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'sign.document.created', entity: 'sign_documents', entityId: doc.id });
    return doc;
  }

  private async fromDrive(u: AuthUser, fileId: string): Promise<UploadedBlob> {
    const f = await this.prisma.workDriveFile.findFirst({ where: { id: fileId, organizationId: u.organizationId }, include: { versions: { orderBy: { versionNo: 'desc' }, take: 1 } } });
    if (!u.permissions.has('workdrive.read') || !f || !f.versions[0] || (await DriveAccess.load(this.prisma, u)).file(f) < VIEW) throw new BadRequestException('workdriveFileId not found');
    const buffer = await this.storage.get(u.organizationId, f.versions[0].storageKey);
    // put() expects multer's latin1 file names.
    return { buffer, size: buffer.length, mimetype: f.mimeType, originalname: Buffer.from(f.name, 'utf8').toString('latin1') };
  }

  /** A record of who signed what and when. The signed file itself is not altered. */
  async certificate(u: AuthUser, id: string) {
    const doc = await this.ownDocument(u, id);
    if (doc.status !== 'SIGNED') throw new ConflictException('The certificate is available once everyone has signed');
    const req = await this.prisma.signSignatureRequest.findFirst({ where: { documentId: id, organizationId: u.organizationId, status: 'SIGNED' }, orderBy: { createdAt: 'desc' }, include: { signatures: { orderBy: { order: 'asc' } } } });
    if (!req) throw new NotFoundException('No completed signature request');
    return textPdf('Certificate of completion', [
      `Document: ${doc.title}`, `Document ID: ${doc.id}`, `SHA-256 of the signed file: ${req.documentSha256}`, `Completed: ${doc.completedAt?.toISOString() ?? ''}`, '',
      ...req.signatures.flatMap((s) => [`${s.signatoryName ?? s.signatoryEmail} <${s.signatoryEmail}> (${s.role})`, `  ${s.status} ${s.signedAt?.toISOString() ?? ''}  from ${s.ipAddress ?? 'unknown address'}`, ...(s.signatureType === 'TYPED' && s.signatureData ? [`  Typed signature: ${s.signatureData}`] : [`  Signature type: ${s.signatureType}`]), '']),
    ]);
  }

  async addVersion(u: AuthUser, id: string, blob?: UploadedBlob) {
    const doc = await this.ownDocument(u, id);
    if (doc.status === 'SIGNED') throw new ConflictException('A signed document cannot be changed');
    if (doc.requests.some((r) => effective(r) === 'SENT')) throw new ConflictException('Cancel the open signature request before replacing the file');
    const file = await this.storage.put(u.organizationId, blob, { allow: SIGNABLE });
    const versionNo = (doc.versions[0]?.versionNo ?? 0) + 1;
    await this.prisma.$transaction(async (tx) => {
      const v = await tx.signDocumentVersion.create({ data: versionData(u, id, versionNo, file) });
      await tx.signDocument.update({ where: { id }, data: { currentVersion: v.id, status: 'DRAFT' } });
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'sign.document.versioned', entity: 'sign_documents', entityId: id, metadata: { versionNo } });
    return { versionNo };
  }

  /** Does this file match, byte for byte, what was signed (or the current version if nothing was signed yet)? */
  async verify(u: AuthUser, id: string, blob?: UploadedBlob) {
    if (!blob?.buffer?.length) throw new BadRequestException('A non-empty file is required');
    const doc = await this.ownDocument(u, id);
    const completed = doc.requests.find((r) => r.status === 'COMPLETED');
    const expected = completed?.documentSha256 ?? doc.versions[0]?.checksum ?? null;
    const actual = sha256(blob.buffer);
    return { matches: actual === expected, sha256: actual, expectedSha256: expected, signed: !!completed, signedAt: completed?.completedAt ?? null };
  }

  async deleteDocument(u: AuthUser, id: string) {
    const doc = await this.ownDocument(u, id);
    if (doc.requests.length) throw new ConflictException('A document that was sent for signature is kept for the audit trail');
    await this.prisma.signDocument.delete({ where: { id } });
    await releaseObjects(this.prisma, this.storage, u.organizationId, doc.versions.map((v) => v.storageKey));
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'sign.document.deleted', entity: 'sign_documents', entityId: id });
    return { deleted: true };
  }

  // ───────── templates ─────────

  async listTemplates(u: AuthUser, q: d.ListQuery) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 50;
    const where: Prisma.SignTemplateWhereInput = { organizationId: u.organizationId, ...(q.q ? { name: { contains: q.q, mode: 'insensitive' } } : {}) };
    const [total, items] = await Promise.all([
      this.prisma.signTemplate.count({ where }),
      this.prisma.signTemplate.findMany({ where, orderBy: { name: 'asc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { total, page, pageSize, items: items.map(({ storageKey, sizeBytes, ...t }) => ({ ...t, sizeBytes: Number(sizeBytes) })) };
  }

  async createTemplate(u: AuthUser, body: d.TemplateDto, blob?: UploadedBlob) {
    if (await this.prisma.signTemplate.findFirst({ where: { organizationId: u.organizationId, name: body.name } })) throw new ConflictException('A template with this name already exists');
    const f = await this.storage.put(u.organizationId, blob, { allow: SIGNABLE });
    const row = await this.prisma.signTemplate.create({ data: { organizationId: u.organizationId, name: body.name, mimeType: f.mimeType, sizeBytes: BigInt(f.sizeBytes), storageKey: f.storageKey, createdById: u.id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'sign.template.created', entity: 'sign_templates', entityId: row.id });
    return { id: row.id, name: row.name };
  }

  async deleteTemplate(u: AuthUser, id: string) {
    const t = await this.prisma.signTemplate.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!t) throw new NotFoundException('Template not found');
    if (await this.prisma.signDocument.findFirst({ where: { templateId: id } })) throw new ConflictException('Template is used by a document and cannot be deleted');
    await this.prisma.signTemplate.delete({ where: { id } });
    await releaseObjects(this.prisma, this.storage, u.organizationId, [t.storageKey]);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'sign.template.deleted', entity: 'sign_templates', entityId: id });
    return { deleted: true };
  }

  // ───────── signature requests (sender side) ─────────

  async listRequests(u: AuthUser, q: d.ListQuery) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where: Prisma.SignSignatureRequestWhereInput = { organizationId: u.organizationId, ...(q.status ? { status: q.status } : {}), ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}) };
    const [total, items] = await Promise.all([
      this.prisma.signSignatureRequest.count({ where }),
      this.prisma.signSignatureRequest.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, include: { signatures: { select: { status: true } } } }),
    ]);
    return { total, page, pageSize, items: items.map(({ signatures, ...r }) => ({ ...r, status: effective(r), signed: signatures.filter((s) => s.status === 'SIGNED').length, signers: signatures.length })) };
  }

  private async ownRequest(u: AuthUser, id: string) {
    const r = await this.prisma.signSignatureRequest.findFirst({ where: { id, organizationId: u.organizationId }, include: { document: true, signatures: { orderBy: { order: 'asc' } }, events: { orderBy: { createdAt: 'asc' } } } });
    if (!r) throw new NotFoundException('Signature request not found');
    return r;
  }

  async getRequest(u: AuthUser, id: string) {
    const r = await this.ownRequest(u, id);
    return { ...r, status: effective(r), signatures: r.signatures.map(publicSigner) };
  }

  async createRequest(u: AuthUser, body: d.RequestDto) {
    const doc = await this.ownDocument(u, body.documentId);
    const version = doc.versions[0];
    if (!version?.checksum) throw new BadRequestException('Document has no file');
    if (doc.status === 'SIGNED') throw new ConflictException('This document is already signed');
    if (doc.requests.some((r) => effective(r) === 'SENT')) throw new ConflictException('This document already has an open signature request');
    const signers = body.signers.map((s) => ({ email: s.email.trim().toLowerCase(), name: s.name }));
    if (new Set(signers.map((s) => s.email)).size !== signers.length) throw new BadRequestException('Each signer email may appear only once');
    const tokens = signers.map(() => newToken());
    let request;
    try {
      request = await this.prisma.$transaction(async (tx) => {
        // An expired request still holds the one-open-per-document slot; close it first.
        await tx.signSignatureRequest.updateMany({ where: { documentId: doc.id, status: 'SENT' }, data: { status: 'CANCELLED', completedAt: new Date() } });
        const r = await tx.signSignatureRequest.create({ data: { organizationId: u.organizationId, documentId: doc.id, title: body.title, message: body.message, status: 'SENT', createdById: u.id, parallel: !!body.parallel, documentVersionId: version.id, documentSha256: version.checksum, expiresAt: new Date(Date.now() + (body.expiresInDays ?? 30) * 86_400_000) } });
        await tx.signSignature.createMany({ data: signers.map((s, i) => ({ organizationId: u.organizationId, requestId: r.id, signatoryEmail: s.email, signatoryName: s.name, order: i + 1, status: body.parallel || i === 0 ? 'SENT' : 'PENDING', tokenHash: body.parallel || i === 0 ? tokens[i].hash : null })) });
        await tx.signSignatureEvent.create({ data: { organizationId: u.organizationId, requestId: r.id, action: 'SENT', meta: { to: signers[0].email, signers: signers.length } } });
        await tx.signDocument.update({ where: { id: doc.id }, data: { status: 'SENT' } });
        return r;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('This document already has an open signature request');
      throw e;
    }
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'sign.request.created', entity: 'sign_signature_requests', entityId: request.id });
    for (const [i, s] of (body.parallel ? signers : signers.slice(0, 1)).entries()) await this.invite(s.email, request.title, tokens[i].token);
    return { ...request, status: 'SENT' };
  }

  async bulkSend(u: AuthUser, templateId: string, body: d.BulkSendDto) {
    if (!(await this.prisma.signTemplate.findFirst({ where: { id: templateId, organizationId: u.organizationId } }))) throw new NotFoundException('Template not found');
    const emails = body.recipients.map((r) => r.email.trim().toLowerCase());
    if (new Set(emails).size !== emails.length) throw new BadRequestException('Each recipient may appear only once');
    const sent: { email: string; requestId: string }[] = []; const failed: { email: string; reason: string }[] = [];
    for (const [i, r] of body.recipients.entries()) {
      try {
        const doc = await this.createDocument(u, { title: `${body.title} – ${r.name ?? emails[i]}`.slice(0, 200), templateId });
        const req = await this.createRequest(u, { documentId: doc.id, title: body.title, message: body.message, signers: [r], expiresInDays: body.expiresInDays });
        sent.push({ email: emails[i], requestId: req.id });
      } catch (e) {
        failed.push({ email: emails[i], reason: (e as Error).message });
      }
    }
    return { sent, failed };
  }

  async cancelRequest(u: AuthUser, id: string) {
    const r = await this.ownRequest(u, id);
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.signSignatureRequest.updateMany({ where: { id, status: 'SENT' }, data: { status: 'CANCELLED', completedAt: new Date() } });
      if (!n.count) throw new ConflictException('Only an open request can be cancelled');
      await tx.signSignatureEvent.create({ data: { organizationId: u.organizationId, requestId: id, action: 'VOIDED' } });
      await tx.signDocument.update({ where: { id: r.documentId }, data: { status: 'VOID' } });
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'sign.request.cancelled', entity: 'sign_signature_requests', entityId: id });
    return { cancelled: true };
  }

  /** Re-sends the link to whoever's turn it is. The previous link stops working. */
  async remind(u: AuthUser, id: string) {
    const r = await this.ownRequest(u, id);
    const waiting = r.signatures.filter((s) => s.status === 'SENT' || s.status === 'VIEWED');
    if (effective(r) !== 'SENT' || !waiting.length) throw new ConflictException('There is nobody to remind on this request');
    for (const next of waiting) {
      const { token, hash } = newToken();
      await this.prisma.$transaction(async (tx) => {
        await tx.signSignature.update({ where: { id: next.id }, data: { tokenHash: hash } });
        await tx.signSignatureEvent.create({ data: { organizationId: u.organizationId, requestId: id, signatureId: next.id, action: 'REMINDER', meta: { to: next.signatoryEmail } } });
      });
      await this.invite(next.signatoryEmail, r.title, token);
    }
    return { reminded: waiting.map((s) => s.signatoryEmail).join(', ') };
  }

  async summary(u: AuthUser) {
    const rows = await this.prisma.signSignatureRequest.findMany({ where: { organizationId: u.organizationId }, select: { status: true, expiresAt: true } });
    const count = (s: string) => rows.filter((r) => effective(r) === s).length;
    return { documents: await this.prisma.signDocument.count({ where: { organizationId: u.organizationId } }), requests: rows.length, pending: count('SENT'), completed: count('COMPLETED'), declined: count('DECLINED'), expired: count('EXPIRED') };
  }

  // ───────── signer side (link token) ─────────

  private async byToken(token: string, db: Tx = this.prisma) {
    const sig = await db.signSignature.findUnique({ where: { tokenHash: sha256(Buffer.from(token)) }, include: { request: { include: { document: true } } } });
    if (!sig || sig.request.status === 'CANCELLED') throw new NotFoundException('This signing link is not valid');
    return sig;
  }

  async publicView(token: string, c: Client) {
    const sig = await this.byToken(token);
    const status = effective(sig.request);
    if (sig.status === 'SENT' && status === 'SENT') {
      const n = await this.prisma.signSignature.updateMany({ where: { id: sig.id, status: 'SENT' }, data: { status: 'VIEWED' } });
      if (n.count) await this.prisma.signSignatureEvent.create({ data: { organizationId: sig.organizationId, requestId: sig.requestId, signatureId: sig.id, action: 'VIEWED', ipAddress: c.ip, userAgent: c.ua } });
    }
    const org = await this.prisma.organization.findUnique({ where: { id: sig.organizationId }, select: { name: true } });
    return {
      from: org?.name, title: sig.request.title, message: sig.request.message, document: sig.request.document.title,
      email: sig.signatoryEmail, name: sig.signatoryName, sha256: sig.request.documentSha256, requestStatus: status,
      signatureStatus: sig.status === 'SENT' ? 'VIEWED' : sig.status,
      canSign: status === 'SENT' && (sig.status === 'SENT' || sig.status === 'VIEWED'),
    };
  }

  async publicFile(token: string) {
    const sig = await this.byToken(token);
    const v = await this.prisma.signDocumentVersion.findUnique({ where: { id: sig.request.documentVersionId! } });
    if (!v) throw new NotFoundException('Document not found');
    return attachment(await this.storage.get(sig.organizationId, v.storageKey), fileName(sig.request.document.title, v.mimeType), v.mimeType);
  }

  /** Runs `fn` with the request row locked, after re-checking that it is still this signer's turn. */
  private async act<T>(token: string, fn: (tx: Tx, sig: Awaited<ReturnType<SignService['byToken']>>) => Promise<T>) {
    const { requestId } = await this.byToken(token);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM sign_signature_requests WHERE id = ${requestId}::uuid FOR UPDATE`;
      const sig = await this.byToken(token, tx);
      if (effective(sig.request) === 'EXPIRED') throw new ConflictException('This request has expired');
      if (sig.request.status !== 'SENT' || !['SENT', 'VIEWED'].includes(sig.status)) throw new ConflictException('This request can no longer be signed or declined');
      return fn(tx, sig);
    });
  }

  async sign(token: string, body: d.SignDto, c: Client) {
    if (body.signatureType === 'DRAWN' && !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(body.signatureData)) throw new BadRequestException('Drawn signature must be a PNG image');
    const next = newToken();
    const out = await this.act(token, async (tx, sig) => {
      await tx.signSignature.update({ where: { id: sig.id }, data: { status: 'SIGNED', signedAt: new Date(), signatoryName: body.name, signatureType: body.signatureType, signatureData: body.signatureData, ipAddress: c.ip, userAgent: c.ua } });
      const base = { organizationId: sig.organizationId, requestId: sig.requestId };
      await tx.signSignatureEvent.create({ data: { ...base, signatureId: sig.id, action: 'SIGNED', meta: { email: sig.signatoryEmail, name: body.name, documentSha256: sig.request.documentSha256, consent: true }, ipAddress: c.ip, userAgent: c.ua } });
      const waiting = await tx.signSignature.findFirst({ where: { requestId: sig.requestId, status: 'PENDING' }, orderBy: { order: 'asc' } });
      // Parallel requests: others already hold their own links, and the request stays open until all have signed.
      if (!waiting && (await tx.signSignature.count({ where: { requestId: sig.requestId, status: { in: ['SENT', 'VIEWED'] } } })))
        return { sig, nextEmail: null, completed: false };
      if (waiting) {
        await tx.signSignature.update({ where: { id: waiting.id }, data: { status: 'SENT', tokenHash: next.hash } });
        await tx.signSignatureEvent.create({ data: { ...base, signatureId: waiting.id, action: 'SENT', meta: { to: waiting.signatoryEmail } } });
        return { sig, nextEmail: waiting.signatoryEmail, completed: false };
      }
      await tx.signSignatureRequest.update({ where: { id: sig.requestId }, data: { status: 'COMPLETED', completedAt: new Date() } });
      await tx.signDocument.update({ where: { id: sig.request.documentId }, data: { status: 'SIGNED', completedAt: new Date() } });
      await tx.signSignatureEvent.create({ data: { ...base, action: 'COMPLETED' } });
      // WorkDrive files the signed document from this event.
      await tx.outboxEvent.create({ data: { organizationId: sig.organizationId, type: 'sign.request.completed', payload: { requestId: sig.requestId } } });
      return { sig, nextEmail: null, completed: true };
    });
    const { sig } = out;
    await this.audit.record({ organizationId: sig.organizationId, action: 'sign.signature.signed', entity: 'sign_signatures', entityId: sig.id, ip: c.ip });
    if (out.nextEmail) await this.invite(out.nextEmail, sig.request.title, next.token);
    if (out.completed) await this.notifySender(sig.request.createdById, `Completed: ${sig.request.title}`, `Everyone has signed "${sig.request.title}".`);
    return { signed: true, completed: out.completed };
  }

  async decline(token: string, body: d.DeclineDto, c: Client) {
    const sig = await this.act(token, async (tx, s) => {
      await tx.signSignature.update({ where: { id: s.id }, data: { status: 'DECLINED', ipAddress: c.ip, userAgent: c.ua } });
      await tx.signSignatureEvent.create({ data: { organizationId: s.organizationId, requestId: s.requestId, signatureId: s.id, action: 'DECLINED', meta: { email: s.signatoryEmail, reason: body.reason ?? null }, ipAddress: c.ip, userAgent: c.ua } });
      await tx.signSignatureRequest.update({ where: { id: s.requestId }, data: { status: 'DECLINED', completedAt: new Date() } });
      await tx.signDocument.update({ where: { id: s.request.documentId }, data: { status: 'DECLINED' } });
      return s;
    });
    await this.audit.record({ organizationId: sig.organizationId, action: 'sign.signature.declined', entity: 'sign_signatures', entityId: sig.id, ip: c.ip });
    await this.notifySender(sig.request.createdById, `Declined: ${sig.request.title}`, `${sig.signatoryEmail} declined to sign.${body.reason ? ` Reason: ${body.reason}` : ''}`);
    return { declined: true };
  }

  private invite(to: string, title: string, token: string) {
    return this.mail.send({ to, subject: `Signature requested: ${title}`, text: `You have been asked to sign "${title}". Open this private link to review and sign it: ${this.env.webOrigin}/sign-document#token=${token}` });
  }

  private async notifySender(userId: string | null, subject: string, text: string) {
    const user = userId ? await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } }) : null;
    if (user) await this.mail.send({ to: user.email, subject, text });
  }
}

function versionData(u: AuthUser, documentId: string, versionNo: number, f: Omit<StoredFile, 'name'>) {
  return { organizationId: u.organizationId, documentId, versionNo, mimeType: f.mimeType, sizeBytes: BigInt(f.sizeBytes), storageKey: f.storageKey, checksum: f.checksum, uploadedById: u.id };
}
function fileName(title: string, mime: string) {
  const ext = mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : '.jpg';
  return title.toLowerCase().endsWith(ext) ? title : title + ext;
}
