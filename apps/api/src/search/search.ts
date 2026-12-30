import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../common/access.service';
import { CurrentUser } from '../common/guards';
import type { AuthUser } from '../common/auth.types';
import { WorkDriveService } from '../workdrive/workdrive.service';
import { CreatorService } from '../creator/creator';

export class SearchQueryDto {
  @IsOptional()
  @IsString()
  @Length(0, 80)
  q?: string;
}

export interface SearchHit {
  product: string;
  type: string;
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

/** Titles starting with the query first, then titles containing it, then matches on other fields. */
function rank<T extends { title: string }>(hits: T[], q: string) {
  const n = q.toLowerCase();
  const score = (h: T) => (h.title.toLowerCase().startsWith(n) ? 0 : h.title.toLowerCase().includes(n) ? 1 : 2);
  return hits.map((h) => [score(h), h] as const).sort((a, b) => a[0] - b[0]).map(([, h]) => h);
}

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService, private access: AccessService, private drive: WorkDriveService, private creator: CreatorService) {}

  async search(u: AuthUser, rawQ?: string): Promise<{ query: string; results: SearchHit[] }> {
    const q = (rawQ ?? '').trim();
    if (q.length < 2) return { query: q, results: [] };

    const prods = await this.access.productsFor(u.id, u.organizationId);
    const has = (key: string) => prods.some((p) => p.key === key) && u.permissions.has(`${key}.read`);
    const org = u.organizationId;
    const tasks: Promise<SearchHit[]>[] = [];

    if (has('crm')) {
      // With private records on, people without crm.admin only find what they own (as in CRM itself).
      const hidden = !u.permissions.has('crm.admin') && (await this.prisma.crmSettings.findUnique({ where: { organizationId: org } }))?.privateRecords;
      const mine = hidden ? { ownerId: u.id } : {};
      tasks.push(
        this.prisma.crmLead
          .findMany({
            where: {
              organizationId: org,
              deletedAt: null,
              ...mine,
              OR: [
                { firstName: { contains: q, mode: 'insensitive' } },
                { lastName: { contains: q, mode: 'insensitive' } },
                { company: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
              ],
            },
            take: 5,
            select: { id: true, firstName: true, lastName: true, company: true, status: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              product: 'CRM',
              type: 'Lead',
              id: r.id,
              title: `${r.firstName} ${r.lastName}`.trim(),
              subtitle: [r.company, r.status].filter(Boolean).join(' · '),
              href: `/crm/leads/${r.id}`,
            })),
          ),
        this.prisma.crmContact
          .findMany({
            where: {
              organizationId: org,
              deletedAt: null,
              ...mine,
              OR: [
                { firstName: { contains: q, mode: 'insensitive' } },
                { lastName: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
              ],
            },
            take: 5,
            select: { id: true, firstName: true, lastName: true, email: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              product: 'CRM',
              type: 'Contact',
              id: r.id,
              title: `${r.firstName} ${r.lastName}`.trim(),
              subtitle: r.email ?? 'Contact',
              href: `/crm/contacts/${r.id}`,
            })),
          ),
        this.prisma.crmAccount
          .findMany({
            where: {
              organizationId: org,
              deletedAt: null,
              ...mine,
              name: { contains: q, mode: 'insensitive' },
            },
            take: 5,
            select: { id: true, name: true, industry: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              product: 'CRM',
              type: 'Account',
              id: r.id,
              title: r.name,
              subtitle: r.industry ?? 'Account',
              href: `/crm/accounts/${r.id}`,
            })),
          ),
        this.prisma.crmDeal
          .findMany({
            where: {
              organizationId: org,
              deletedAt: null,
              ...mine,
              name: { contains: q, mode: 'insensitive' },
            },
            take: 5,
            select: { id: true, name: true, stage: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              product: 'CRM',
              type: 'Deal',
              id: r.id,
              title: r.name,
              subtitle: r.stage,
              href: `/crm/deals/${r.id}`,
            })),
          ),
      );
    }

    if (has('books')) {
      tasks.push(
        this.prisma.booksInvoice
          .findMany({
            where: {
              organizationId: org,
              number: { contains: q, mode: 'insensitive' },
            },
            take: 5,
            select: { id: true, number: true, status: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              product: 'Books',
              type: 'Invoice',
              id: r.id,
              title: r.number ?? 'Draft Invoice',
              subtitle: r.status,
              href: `/books/invoices`,
            })),
          ),
      );
    }

    if (has('inventory')) {
      tasks.push(
        this.prisma.invProduct
          .findMany({
            where: {
              organizationId: org,
              deletedAt: null,
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { sku: { contains: q, mode: 'insensitive' } },
                { barcode: { contains: q, mode: 'insensitive' } },
              ],
            },
            take: 5,
            select: { id: true, name: true, sku: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              product: 'Inventory',
              type: 'Product',
              id: r.id,
              title: r.name,
              subtitle: `SKU: ${r.sku}`,
              href: `/inventory/products`,
            })),
          ),
      );
    }

    if (has('projects')) {
      // Same rule as the Projects module: admins and writers see every project, others only their own.
      const seesAll = u.permissions.has('projects.admin') || u.permissions.has('projects.write');
      tasks.push(
        this.prisma.projProject
          .findMany({
            where: {
              organizationId: org,
              ...(seesAll ? {} : { members: { some: { userId: u.id } } }),
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { code: { contains: q, mode: 'insensitive' } },
              ],
            },
            take: 5,
            select: { id: true, code: true, name: true, status: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              product: 'Projects',
              type: 'Project',
              id: r.id,
              title: `${r.code} — ${r.name}`,
              subtitle: r.status,
              href: `/projects/${r.id}`,
            })),
          ),
      );
    }

    if (has('desk')) {
      tasks.push(
        this.prisma.deskTicket
          .findMany({
            where: {
              organizationId: org,
              OR: [
                { code: { contains: q, mode: 'insensitive' } },
                { subject: { contains: q, mode: 'insensitive' } },
              ],
            },
            take: 5,
            select: { id: true, code: true, subject: true, status: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              product: 'Desk',
              type: 'Ticket',
              id: r.id,
              title: `${r.code} — ${r.subject}`,
              subtitle: r.status,
              href: `/desk/tickets/${r.id}`,
            })),
          ),
      );
    }

    if (has('people')) {
      tasks.push(
        this.prisma.hrEmployee
          .findMany({
            where: {
              organizationId: org,
              status: 'ACTIVE',
              OR: [
                { fullName: { contains: q, mode: 'insensitive' } },
                { code: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
              ],
            },
            take: 5,
            select: { id: true, code: true, fullName: true, email: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              product: 'People',
              type: 'Employee',
              id: r.id,
              title: `${r.fullName} (${r.code})`,
              subtitle: r.email,
              href: `/people/directory`,
            })),
          ),
      );
    }

    if (has('workdrive')) {
      tasks.push(this.drive.search(u, q).then(({ folders, files }) => [
        ...folders.slice(0, 5).map((f) => ({ product: 'WorkDrive', type: 'Folder', id: f.id, title: f.name, subtitle: 'Folder', href: `/workdrive/folders/${f.id}` })),
        ...files.slice(0, 5).map((f) => ({ product: 'WorkDrive', type: 'File', id: f.id, title: f.name, subtitle: 'File', href: `/workdrive/files/${f.id}` })),
      ]));
    }

    if (has('mail')) {
      const text = { contains: q, mode: 'insensitive' as const };
      tasks.push(
        this.prisma.mailEntry
          .findMany({ where: { organizationId: org, userId: u.id, folder: { not: 'TRASH' }, message: { OR: [{ subject: text }, { body: text }] } }, include: { message: { select: { subject: true } } }, orderBy: { createdAt: 'desc' }, take: 5 })
          .then((rows) => rows.map((r) => ({ product: 'Mail', type: 'Message', id: r.id, title: r.message.subject || '(no subject)', subtitle: r.folder, href: '/mail' }))),
      );
    }

    // The remaining products show every record to anyone holding the product and its read permission.
    const text = { contains: q, mode: 'insensitive' as const };
    const add = (key: string, product: string, type: string, rows: () => PromiseLike<{ id: string; title: string; subtitle: string; href: string }[]>) => {
      if (has(key)) tasks.push(Promise.resolve(rows()).then((list) => list.map((r) => ({ product, type, ...r }))));
    };
    const take = 5;
    add('sign', 'Sign', 'Request', async () => (await this.prisma.signSignatureRequest.findMany({ where: { organizationId: org, title: text }, take })).map((r) => ({ id: r.id, title: r.title, subtitle: r.status, href: `/sign/requests/${r.id}` })));
    add('forms', 'Forms', 'Form', async () => (await this.prisma.formDef.findMany({ where: { organizationId: org, name: text }, take })).map((r) => ({ id: r.id, title: r.name, subtitle: 'Form', href: `/forms/${r.id}` })));
    add('campaigns', 'Campaigns', 'Campaign', async () => (await this.prisma.campaignCampaign.findMany({ where: { organizationId: org, OR: [{ name: text }, { subject: text }] }, take })).map((r) => ({ id: r.id, title: r.name, subtitle: r.subject, href: `/campaigns/${r.id}` })));
    add('recruit', 'Recruit', 'Candidate', async () => (await this.prisma.recCandidate.findMany({ where: { organizationId: org, OR: [{ fullName: text }, { email: text }] }, take })).map((r) => ({ id: r.id, title: r.fullName, subtitle: r.email, href: '/recruit/candidates' })));
    add('recruit', 'Recruit', 'Job', async () => (await this.prisma.recJob.findMany({ where: { organizationId: org, OR: [{ title: text }, { code: text }] }, take })).map((r) => ({ id: r.id, title: r.title, subtitle: r.code, href: '/recruit' })));
    add('expense', 'Expense', 'Claim', async () => (await this.prisma.expClaim.findMany({ where: { organizationId: org, ...(u.permissions.has('expense.admin') ? {} : { userId: u.id }), OR: [{ title: text }, { code: text }] }, take })).map((r) => ({ id: r.id, title: `${r.code} — ${r.title}`, subtitle: r.status, href: `/expense/claims/${r.id}` })));
    add('billing', 'Billing', 'Subscription', async () => (await this.prisma.billSubscription.findMany({ where: { organizationId: org, code: text }, include: { plan: true }, take })).map((r) => ({ id: r.id, title: r.code, subtitle: r.plan.name, href: `/billing/${r.id}` })));
    add('commerce', 'Commerce', 'Order', async () => (await this.prisma.comOrder.findMany({ where: { organizationId: org, OR: [{ code: text }, { customerName: text }, { email: text }] }, take })).map((r) => ({ id: r.id, title: `${r.code} — ${r.customerName}`, subtitle: r.email, href: '/commerce/orders' })));
    add('automation', 'Flow', 'Flow', async () => (await this.prisma.flowDef.findMany({ where: { organizationId: org, name: text }, take })).map((r) => ({ id: r.id, title: r.name, subtitle: 'Flow', href: `/automation/${r.id}` })));
    add('analytics', 'Analytics', 'Dashboard', async () => (await this.prisma.analyticsDashboard.findMany({ where: { organizationId: org, name: text, AND: { OR: [{ ownerId: u.id }, { shared: true }] } }, take })).map((r) => ({ id: r.id, title: r.name, subtitle: 'Dashboard', href: `/analytics/dashboards/${r.id}` })));
    add('creator', 'Creator', 'App', async () => (await this.creator.apps(u)).filter((a) => a.name.toLowerCase().includes(q.toLowerCase())).slice(0, take).map((a) => ({ id: a.id, title: a.name, subtitle: 'App', href: `/creator/${a.id}` })));

    const grouped = await Promise.all(tasks);
    return { query: q, results: rank(grouped.flat(), q).slice(0, 40) };
  }
}

@ApiTags('search')
@ApiBearerAuth()
@Controller('search')
export class SearchController {
  constructor(private s: SearchService) {}

  @Get()
  search(@CurrentUser() u: AuthUser, @Query() q: SearchQueryDto) {
    return this.s.search(u, q.q);
  }
}
