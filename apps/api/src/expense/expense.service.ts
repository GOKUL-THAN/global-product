import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { inrText, orgDate } from '../common/time';
import { AuditService } from '../common/audit.service';
import { NotificationService } from '../common/notification.service';
import { attachment, StorageService, type UploadedBlob } from '../common/storage.service';
import { LedgerService } from '../books/ledger.service';
import { nextCode } from '../common/sequence';
import type { AuthUser } from '../common/auth.types';
import * as d from './expense.dto';
import { primaryEntity } from '../books/tax/entity';

type Tx = Prisma.TransactionClient;
const EDITABLE = ['DRAFT', 'REJECTED'];
const NONE = '00000000-0000-0000-0000-000000000000';
const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
type Claim = Prisma.ExpClaimGetPayload<object>;

@Injectable()
export class ExpenseService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notices: NotificationService,
    private storage: StorageService, private ledger: LedgerService) {}

  private isAdmin(u: AuthUser) { return u.permissions.has('expense.admin'); }
  private log(u: AuthUser, action: string, entityId: string, metadata?: any) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `expense.${action}`, entity: 'exp_claims', entityId, metadata });
  }

  /** Projects the user manages, and employees who report to them: the two ways to be an approver without expense.admin. */
  private async approverScope(u: AuthUser) {
    const [managed, me] = await Promise.all([
      this.prisma.projMember.findMany({ where: { userId: u.id, role: 'MANAGER', project: { organizationId: u.organizationId } }, select: { projectId: true } }),
      this.prisma.hrEmployee.findFirst({ where: { organizationId: u.organizationId, userId: u.id } }),
    ]);
    const reports = me ? await this.prisma.hrEmployee.findMany({ where: { organizationId: u.organizationId, managerId: me.id, userId: { not: null } }, select: { userId: true } }) : [];
    return { projectIds: managed.map((m) => m.projectId), reportIds: reports.map((r) => r.userId!) };
  }
  private async canDecide(u: AuthUser, c: Claim) {
    if (this.isAdmin(u)) return true;
    if (c.userId === u.id) return false;
    const s = await this.approverScope(u);
    return (!!c.projectId && s.projectIds.includes(c.projectId)) || s.reportIds.includes(c.userId);
  }

  private async load(u: AuthUser, id: string) {
    const c = await this.prisma.expClaim.findFirst({ where: { id, organizationId: u.organizationId }, include: { lines: { orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] } } });
    // Someone else's claim is only visible to people who may decide or pay it.
    if (!c || (c.userId !== u.id && !u.permissions.has('books.admin') && !(await this.canDecide(u, c)))) throw new NotFoundException('Claim not found');
    return c;
  }

  private async view(u: AuthUser, id: string) {
    const c = await this.load(u, id);
    const [claimant, project, posted] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: c.userId }, select: { fullName: true } }),
      c.projectId ? this.prisma.projProject.findFirst({ where: { id: c.projectId }, select: { id: true, code: true, name: true } }) : null,
      this.prisma.integrationLink.findUnique({ where: { organizationId_key: { organizationId: u.organizationId, key: `exp.claim:${c.id}` } } }),
    ]);
    // A warning for the claimant and approver, not a block: only "seen elsewhere" is revealed, never whose claim.
    const hashes = c.lines.flatMap((l) => (l.receiptHash ? [l.receiptHash] : []));
    const same = hashes.length ? await this.prisma.expLine.findMany({ where: { organizationId: u.organizationId, receiptHash: { in: hashes }, claim: { status: { not: 'REJECTED' } } }, select: { id: true, receiptHash: true } }) : [];
    return {
      ...c, lines: c.lines.map(({ receiptKey, receiptHash, ...l }) => ({ ...l, hasReceipt: !!receiptKey, duplicateReceipt: same.some((x) => x.receiptHash === receiptHash && x.id !== l.id) })),
      claimant: claimant?.fullName, project, journalPosted: !!posted,
      canDecide: c.status === 'SUBMITTED' && (await this.canDecide(u, c)), isMine: c.userId === u.id,
    };
  }
  get(u: AuthUser, id: string) { return this.view(u, id); }

  async list(u: AuthUser, q: d.ClaimQuery) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where: Prisma.ExpClaimWhereInput = { organizationId: u.organizationId };
    const scope = q.scope ?? 'mine';
    if (scope === 'mine') where.userId = u.id;
    else if (scope === 'all') { if (!this.isAdmin(u)) throw new ForbiddenException('Expense admin access required'); }
    else {
      where.status = 'SUBMITTED';
      if (!this.isAdmin(u)) {
        const s = await this.approverScope(u);
        where.userId = { not: u.id };
        where.OR = [{ projectId: { in: s.projectIds.length ? s.projectIds : [NONE] } }, { userId: { in: s.reportIds } }];
      }
    }
    if (q.status && scope !== 'approvals') where.status = q.status;
    const [total, items] = await Promise.all([
      this.prisma.expClaim.count({ where }),
      this.prisma.expClaim.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    const users = await this.prisma.user.findMany({ where: { id: { in: items.map((i) => i.userId) } }, select: { id: true, fullName: true } });
    return { total, page, pageSize, items: items.map((i) => ({ ...i, claimant: users.find((x) => x.id === i.userId)?.fullName })) };
  }

  /** Active projects the claimant belongs to. */
  projects(u: AuthUser) {
    return this.prisma.projProject.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE', members: { some: { userId: u.id } } }, select: { id: true, code: true, name: true }, orderBy: { code: 'asc' } });
  }
  private async assertProject(u: AuthUser, projectId?: string | null) {
    if (projectId && !(await this.projects(u)).some((p) => p.id === projectId)) throw new BadRequestException('You can only claim against an active project you belong to');
  }

  async create(u: AuthUser, b: d.ClaimDto) {
    await this.assertProject(u, b.projectId);
    const c = await this.prisma.$transaction(async (tx) => tx.expClaim.create({
      data: { organizationId: u.organizationId, code: await nextCode(tx, u.organizationId, 'EXP'), userId: u.id, title: b.title, projectId: b.projectId },
    }));
    await this.log(u, 'claim.created', c.id);
    return this.view(u, c.id);
  }

  /** Locks the claim row and re-checks that the owner may still edit it. */
  private async editable<T>(u: AuthUser, id: string, fn: (tx: Tx, c: Claim) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM exp_claims WHERE id = ${id}::uuid FOR UPDATE`;
      const c = await tx.expClaim.findFirst({ where: { id, organizationId: u.organizationId, userId: u.id } });
      if (!c) throw new NotFoundException('Claim not found');
      if (!EDITABLE.includes(c.status)) throw new ConflictException(`A ${c.status.toLowerCase()} claim cannot be changed`);
      return fn(tx, c);
    });
  }
  private async retotal(tx: Tx, claimId: string) {
    const sum = await tx.expLine.aggregate({ where: { claimId }, _sum: { amountPaise: true } });
    await tx.expClaim.update({ where: { id: claimId }, data: { totalPaise: sum._sum.amountPaise ?? 0n } });
  }

  async patch(u: AuthUser, id: string, b: d.ClaimPatchDto) {
    await this.assertProject(u, b.projectId);
    await this.editable(u, id, (tx) => tx.expClaim.update({ where: { id }, data: { title: b.title, projectId: b.projectId } }));
    return this.view(u, id);
  }
  async remove(u: AuthUser, id: string) {
    await this.editable(u, id, async (tx) => { await tx.expClaim.delete({ where: { id } }); });
    await this.log(u, 'claim.deleted', id);
    return { deleted: true };
  }
  async addLine(u: AuthUser, id: string, b: d.ExpenseLineDto) {
    if (day(b.date) > await orgDate(this.prisma, u.organizationId)) throw new BadRequestException('An expense cannot be dated in the future');
    await this.editable(u, id, async (tx) => {
      if ((await tx.expLine.count({ where: { claimId: id } })) >= 100) throw new BadRequestException('A claim can have at most 100 lines');
      const policy = await tx.expPolicy.findUnique({ where: { organizationId_category: { organizationId: u.organizationId, category: b.category } } });
      let amount: bigint; const extra: { distanceKm?: number; currency?: string; foreignAmount?: bigint; fxRate?: number } = {};
      if (b.category === 'MILEAGE') {
        if (!b.distanceKm) throw new BadRequestException('Give the distance in kilometres');
        if (!policy?.ratePaisePerKm) throw new BadRequestException('No mileage rate has been set — ask an expense administrator');
        amount = BigInt(Math.round(b.distanceKm * Number(policy.ratePaisePerKm))); extra.distanceKm = b.distanceKm;
      } else if (b.currency && b.currency !== (await primaryEntity(tx, u.organizationId)).baseCurrency) {
        if (!b.foreignAmount || !b.fxRate) throw new BadRequestException('A foreign expense needs foreignAmount and fxRate');
        amount = BigInt(Math.round(b.foreignAmount * b.fxRate)); Object.assign(extra, { currency: b.currency, foreignAmount: BigInt(b.foreignAmount), fxRate: b.fxRate });
      } else {
        if (!b.amountPaise) throw new BadRequestException('amountPaise is required');
        amount = BigInt(b.amountPaise);
      }
      if (amount <= 0n) throw new BadRequestException('The amount must be greater than zero');
      if (policy?.maxPaise && amount > policy.maxPaise) throw new BadRequestException(`The limit for ${b.category.toLowerCase()} is ${inrText(policy.maxPaise)} per line`);
      await tx.expLine.create({ data: { organizationId: u.organizationId, claimId: id, date: day(b.date), category: b.category, description: b.description, amountPaise: amount, ...extra } });
      await this.retotal(tx, id);
    });
    return this.view(u, id);
  }
  async removeLine(u: AuthUser, id: string, lineId: string) {
    await this.editable(u, id, async (tx) => {
      const r = await tx.expLine.deleteMany({ where: { id: lineId, claimId: id } });
      if (!r.count) throw new NotFoundException('Line not found');
      await this.retotal(tx, id);
    });
    return this.view(u, id);
  }
  async attachReceipt(u: AuthUser, id: string, lineId: string, file?: UploadedBlob) {
    await this.editable(u, id, async (tx) => {
      if (!(await tx.expLine.findFirst({ where: { id: lineId, claimId: id } }))) throw new NotFoundException('Line not found');
      const stored = await this.storage.put(u.organizationId, file, { allow: ['application/pdf', 'image/png', 'image/jpeg'] });
      await tx.expLine.update({ where: { id: lineId }, data: { receiptKey: stored.storageKey, receiptName: stored.name, receiptMime: stored.mimeType, receiptHash: createHash('sha256').update(file!.buffer).digest('hex') } });
    });
    return this.view(u, id);
  }
  async receipt(u: AuthUser, id: string, lineId: string) {
    const c = await this.load(u, id);
    const l = c.lines.find((x) => x.id === lineId);
    if (!l?.receiptKey) throw new NotFoundException('No receipt on this line');
    return attachment(await this.storage.get(u.organizationId, l.receiptKey), l.receiptName!, l.receiptMime!);
  }

  async submit(u: AuthUser, id: string) {
    const c = await this.editable(u, id, async (tx, claim) => {
      if (claim.totalPaise <= 0n) throw new BadRequestException('Add at least one expense line before submitting');
      return tx.expClaim.update({ where: { id }, data: { status: 'SUBMITTED', submittedAt: new Date(), decidedById: null, decidedAt: null, decisionNote: null } });
    });
    await this.log(u, 'claim.submitted', id);
    await this.notices.notify(u.organizationId, await this.approversFor(c), { title: `Expense claim ${c.code} needs approval`, body: c.title, link: `/expense/claims/${id}` }, u.id);
    return this.view(u, id);
  }
  private async approversFor(c: Claim) {
    const ids: string[] = [];
    if (c.projectId) ids.push(...(await this.prisma.projMember.findMany({ where: { projectId: c.projectId, role: 'MANAGER' }, select: { userId: true } })).map((m) => m.userId));
    const emp = await this.prisma.hrEmployee.findFirst({ where: { organizationId: c.organizationId, userId: c.userId } });
    if (emp?.managerId) { const m = await this.prisma.hrEmployee.findUnique({ where: { id: emp.managerId } }); if (m?.userId) ids.push(m.userId); }
    return ids.filter((x) => x !== c.userId).length ? ids : this.notices.usersWithPermission(c.organizationId, 'expense.admin');
  }

  async decide(u: AuthUser, id: string, b: d.ClaimDecisionDto) {
    if (b.action === 'reject' && !b.note) throw new BadRequestException('A note is required when rejecting');
    const c = await this.load(u, id);
    if (!(await this.canDecide(u, c))) throw new ForbiddenException('You are not an approver for this claim');
    const status = b.action === 'approve' ? 'APPROVED' : 'REJECTED';
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.expClaim.updateMany({ where: { id, status: 'SUBMITTED' }, data: { status, decidedById: u.id, decidedAt: new Date(), decisionNote: b.note } });
      if (!n.count) throw new ConflictException('This claim is not awaiting a decision');
      // Books posts the expense and the amount owed to the claimant from this event.
      if (status === 'APPROVED') await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'expense.claim.approved', payload: { claimId: id } } });
    });
    await this.log(u, `claim.${b.action}d`, id);
    await this.notices.notify(u.organizationId, [c.userId], { title: `Expense claim ${c.code} was ${status.toLowerCase()}`, body: b.note, link: `/expense/claims/${id}` }, u.id);
    return this.view(u, id);
  }

  async reimburse(u: AuthUser, id: string, b: d.ReimburseDto) {
    if (!u.permissions.has('books.admin')) throw new ForbiddenException('Recording a reimbursement needs Books admin access');
    const c = await this.load(u, id);
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.expClaim.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'REIMBURSED', reimbursedAt: day(b.date), reimbursedFromId: b.paidFromId, reimburseRef: b.reference } });
      if (!n.count) throw new ConflictException('Only an approved, unpaid claim can be reimbursed');
      if (!(await tx.integrationLink.findUnique({ where: { organizationId_key: { organizationId: u.organizationId, key: `exp.claim:${id}` } } })))
        throw new ConflictException('This claim has not reached Books yet — check Admin → Integration events');
      const acct = await tx.booksAccount.findFirst({ where: { id: b.paidFromId, organizationId: u.organizationId, type: 'ASSET', systemKey: { in: ['BANK', 'CASH'] } } })
        ?? await tx.booksAccount.findFirst({ where: { id: b.paidFromId, organizationId: u.organizationId, type: 'ASSET', systemKey: null } });
      if (!acct) throw new BadRequestException('paidFromId must be a bank or cash account');
      // Outstanding advances to the claimant are used up first; only the rest is paid out.
      let left = c.totalPaise, used = 0n;
      await tx.$queryRaw`SELECT id FROM exp_advances WHERE "organizationId" = ${u.organizationId}::uuid AND "userId" = ${c.userId}::uuid FOR UPDATE`;
      for (const a of await tx.expAdvance.findMany({ where: { organizationId: u.organizationId, userId: c.userId, outstandingPaise: { gt: 0 } }, orderBy: { createdAt: 'asc' } })) {
        if (!left) break;
        const take = a.outstandingPaise < left ? a.outstandingPaise : left;
        await tx.expAdvance.update({ where: { id: a.id }, data: { outstandingPaise: a.outstandingPaise - take } });
        left -= take; used += take;
      }
      if (used) await tx.expClaim.update({ where: { id }, data: { advancePaise: used } });
      await this.ledger.post(tx, u.organizationId, { date: day(b.date), memo: `Reimbursement ${c.code}`, source: 'EXPENSE_PAYMENT', sourceId: id, userId: u.id, lines: [{ accountId: await this.ledger.sys(tx, u.organizationId, 'EMP_PAY'), debit: c.totalPaise }, ...(left ? [{ accountId: acct.id, credit: left }] : []), ...(used ? [{ accountId: await this.ledger.sys(tx, u.organizationId, 'EMP_ADVANCE'), credit: used }] : [])] });
    });
    await this.log(u, 'claim.reimbursed', id);
    await this.notices.notify(u.organizationId, [c.userId], { title: `Expense claim ${c.code} was reimbursed`, link: `/expense/claims/${id}` }, u.id);
    return this.view(u, id);
  }

  async report(u: AuthUser) {
    const where = { organizationId: u.organizationId, status: { in: ['APPROVED', 'REIMBURSED'] } };
    const [byStatus, byCategory] = await Promise.all([
      this.prisma.expClaim.groupBy({ by: ['status'], where: { organizationId: u.organizationId }, _count: true, _sum: { totalPaise: true } }),
      this.prisma.expLine.groupBy({ by: ['category'], where: { organizationId: u.organizationId, claim: where }, _sum: { amountPaise: true } }),
    ]);
    return {
      byStatus: byStatus.map((s) => ({ status: s.status, claims: s._count, totalPaise: s._sum.totalPaise ?? 0n })),
      byCategory: byCategory.map((c) => ({ category: c.category, totalPaise: c._sum.amountPaise ?? 0n })),
    };
  }
}
