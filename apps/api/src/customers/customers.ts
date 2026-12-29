import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import type { AuthUser } from '../common/auth.types';
import { toCsv } from '../crm/csv';

/*
 * One customer across CRM, Books, Inventory, Desk and Commerce.
 * A customer is only a set of links to product records; product records are never edited, so a merge can be undone.
 * Names and contact details are always read from records the viewer may see, never stored here.
 */

export const LINK_TYPES = ['CRM_ACCOUNT', 'CRM_CONTACT', 'CRM_LEAD', 'BOOKS_PARTY', 'INV_PARTNER', 'COM_SHOPPER', 'EMAIL'] as const;
type LinkType = (typeof LINK_TYPES)[number];
const PRODUCTS = ['crm', 'books', 'inventory', 'desk', 'commerce'] as const;
type ProductKey = (typeof PRODUCTS)[number];

export class CustomerListQuery {
  @IsOptional() @IsString() @Length(0, 80) q?: string;
  @IsOptional() @IsIn(['name', 'createdAt']) sort?: string;
  @IsOptional() @IsIn(['asc', 'desc']) dir?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
export class ByRecordQuery {
  // Tickets and orders are not links, but their screens also offer "Open customer".
  @IsIn([...LINK_TYPES, 'DESK_TICKET', 'COM_ORDER']) type: string;
  @IsString() @Length(1, 200) id: string;
}
export class PairDto {
  @IsUUID() survivorId: string;
  @IsUUID() mergedId: string;
}
export class RecordDto {
  @IsIn(LINK_TYPES) type: LinkType;
  @IsString() @Length(1, 200) key: string;
}

/** What one request may read: the permitted products, and the owner filter when CRM records are private. */
interface View { products: string[]; mine: string | null }
const EVERYTHING: View = { products: [...PRODUCTS], mine: null };

interface Row { cid: string; type: string; product: ProductKey; key: string; name: string; email: string | null; phone: string | null; gstin: string | null }

/**
 * `vis` = every record of every customer that the view allows.
 * Contacts without a link of their own belong to their account's customer. Desk tickets and guest orders are
 * matched by the email addresses of the customer's records.
 */
function cte(org: string, v: View, only?: string[]) {
  const o = Prisma.sql`${org}::uuid`;
  const scope = only ? Prisma.sql`AND cid = ANY(${only}::uuid[])` : Prisma.empty;
  return Prisma.sql`
  WITH l AS (SELECT "customerId" AS cid, "sourceType" AS type, "sourceKey" AS key FROM customer_links WHERE "organizationId" = ${o}),
  rec AS (
    SELECT l.cid, l.type, 'crm' AS product, l.key, a.name, NULL::text AS email, a.phone, a.gstin, a."ownerId" AS owner, a."createdAt" AS at, 1 AS rank
      FROM l JOIN crm_accounts a ON l.type = 'CRM_ACCOUNT' AND a.id::text = l.key AND a."organizationId" = ${o} AND a."deletedAt" IS NULL
    UNION ALL
    SELECT coalesce(own.cid, acc.cid), 'CRM_CONTACT', 'crm', c.id::text, trim(c."firstName" || ' ' || c."lastName"), c.email, c.phone, NULL, c."ownerId", c."createdAt", 4
      FROM crm_contacts c LEFT JOIN l own ON own.type = 'CRM_CONTACT' AND own.key = c.id::text LEFT JOIN l acc ON acc.type = 'CRM_ACCOUNT' AND acc.key = c."accountId"::text
      WHERE c."organizationId" = ${o} AND c."deletedAt" IS NULL AND coalesce(own.cid, acc.cid) IS NOT NULL
    UNION ALL
    SELECT l.cid, l.type, 'crm', l.key, trim(d."firstName" || ' ' || d."lastName"), d.email, d.phone, NULL, d."ownerId", d."createdAt", 5
      FROM l JOIN crm_leads d ON l.type = 'CRM_LEAD' AND d.id::text = l.key AND d."organizationId" = ${o} AND d."deletedAt" IS NULL
    UNION ALL
    SELECT l.cid, l.type, 'books', l.key, p.name, p.email, p.phone, p.gstin, NULL, p."createdAt", 2
      FROM l JOIN books_parties p ON l.type = 'BOOKS_PARTY' AND p.id::text = l.key AND p."organizationId" = ${o} AND p."deletedAt" IS NULL AND p.kind = 'CUSTOMER'
    UNION ALL
    SELECT l.cid, l.type, 'inventory', l.key, p.name, p.email, p.phone, NULL, NULL, p."createdAt", 3
      FROM l JOIN inv_partners p ON l.type = 'INV_PARTNER' AND p.id::text = l.key AND p."organizationId" = ${o} AND p."deletedAt" IS NULL AND p.kind = 'CUSTOMER'
    UNION ALL
    SELECT l.cid, l.type, 'commerce', l.key, s.name, s.email, NULL, NULL, NULL, s."createdAt", 6
      FROM l JOIN com_shoppers s ON l.type = 'COM_SHOPPER' AND s.id::text = l.key AND s."organizationId" = ${o}
  ),
  emails AS (
    SELECT cid, lower(trim(email)) AS email FROM rec WHERE trim(coalesce(email, '')) <> ''
    UNION SELECT cid, key FROM l WHERE type = 'EMAIL'
  ),
  vis AS (
    SELECT * FROM (
      SELECT * FROM rec WHERE product = ANY(${v.products}::text[]) AND (product <> 'crm' OR ${v.mine}::uuid IS NULL OR owner = ${v.mine}::uuid)
      UNION ALL
      SELECT e.cid, 'DESK_TICKET', 'desk', t.id::text, t."requesterName", t."requesterEmail", NULL, NULL, NULL, t."createdAt", 7
        FROM emails e JOIN desk_tickets t ON t."organizationId" = ${o} AND lower(t."requesterEmail") = e.email AND t."mergedIntoId" IS NULL
        WHERE 'desk' = ANY(${v.products}::text[])
      UNION ALL
      SELECT x.cid, 'COM_ORDER', 'commerce', c.id::text, c."customerName", c.email, c.phone, NULL, NULL, c."createdAt", 8
        FROM (
          SELECT e.cid, c.id FROM emails e JOIN com_orders c ON c."organizationId" = ${o} AND c."shopperId" IS NULL AND lower(c.email) = e.email
          UNION
          SELECT r.cid, c.id FROM rec r JOIN com_orders c ON r.type = 'COM_SHOPPER' AND c."organizationId" = ${o} AND c."shopperId"::text = r.key
        ) x JOIN com_orders c ON c.id = x.id
        WHERE 'commerce' = ANY(${v.products}::text[])
    ) u WHERE true ${scope}
  )`;
}

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService, private access: AccessService, private audit: AuditService) {}

  // ───────── who may see what ─────────
  private async who(u: AuthUser) {
    const prods = new Set((await this.access.productsFor(u.id, u.organizationId)).map((p) => p.key));
    const read = PRODUCTS.filter((p) => prods.has(p) && u.permissions.has(`${p}.read`));
    if (!read.length) throw new ForbiddenException('You need read access to CRM, Books, Inventory, Desk or Commerce to see customers');
    const hidden = !u.permissions.has('crm.admin') && (await this.prisma.crmSettings.findUnique({ where: { organizationId: u.organizationId } }))?.privateRecords;
    const view: View = { products: read, mine: hidden ? u.id : null };
    const write = new Set<string>(PRODUCTS.filter((p) => prods.has(p) && u.permissions.has(`${p}.write`)));
    return { view, write };
  }

  private rows(org: string, view: View, ids: string[]) {
    return this.prisma.$queryRaw<Row[]>`${cte(org, view, ids)} SELECT cid, type, product, key, name, email, phone, gstin FROM vis ORDER BY rank, at, key`;
  }

  // ───────── linking records that have no customer yet ─────────
  /** Every record type that can start or join a customer, in the order that lets later ones find their anchor. */
  private unlinked(org: string) {
    const o = Prisma.sql`${org}::uuid`;
    const none = (type: string, id: Prisma.Sql) => Prisma.sql`NOT EXISTS (SELECT 1 FROM customer_links x WHERE x."organizationId" = ${o} AND x."sourceType" = ${type} AND x."sourceKey" = ${id})`;
    type Found = { key: string; anchorType: string | null; anchorKey: string | null };
    const q = (sql: Prisma.Sql) => (db: Prisma.TransactionClient) => db.$queryRaw<Found[]>(sql);
    const plain = (type: LinkType, table: string, where: string) => q(Prisma.sql`SELECT t.id::text AS key, NULL::text AS "anchorType", NULL::text AS "anchorKey" FROM ${Prisma.raw(table)} t
      WHERE t."organizationId" = ${o} ${Prisma.raw(where)} AND ${none(type, Prisma.sql`t.id::text`)} LIMIT 2000`);
    return [
      ['CRM_ACCOUNT', plain('CRM_ACCOUNT', 'crm_accounts', 'AND t."deletedAt" IS NULL')],
      ['CRM_CONTACT', plain('CRM_CONTACT', 'crm_contacts', 'AND t."deletedAt" IS NULL AND t."accountId" IS NULL')],
      ['CRM_LEAD', plain('CRM_LEAD', 'crm_leads', 'AND t."deletedAt" IS NULL')],
      ['INV_PARTNER', plain('INV_PARTNER', 'inv_partners', `AND t."deletedAt" IS NULL AND t.kind = 'CUSTOMER'`)],
      // A Books customer the integration created mirrors one particular record: that is certain, so it joins it.
      ['BOOKS_PARTY', q(Prisma.sql`SELECT p.id::text AS key, a.type AS "anchorType", a.key AS "anchorKey" FROM books_parties p
        LEFT JOIN LATERAL (
          SELECT CASE split_part(i.key, ':', 1) WHEN 'crm.account' THEN 'CRM_ACCOUNT' WHEN 'crm.contact' THEN 'CRM_CONTACT' ELSE 'INV_PARTNER' END AS type, split_part(i.key, ':', 2) AS key
          FROM integration_links i WHERE i."organizationId" = ${o} AND i."entityType" = 'BooksParty' AND i."entityId" = p.id AND split_part(i.key, ':', 1) IN ('crm.account', 'crm.contact', 'inv.partner')
          ORDER BY i.key LIMIT 1
        ) a ON true
        WHERE p."organizationId" = ${o} AND p."deletedAt" IS NULL AND p.kind = 'CUSTOMER' AND ${none('BOOKS_PARTY', Prisma.sql`p.id::text`)} LIMIT 2000`)],
      ['COM_SHOPPER', plain('COM_SHOPPER', 'com_shoppers', '')],
      // People known only from a ticket or a guest order.
      ['EMAIL', q(Prisma.sql`${cte(org, EVERYTHING)}
        SELECT s.email AS key, NULL::text AS "anchorType", NULL::text AS "anchorKey" FROM (
          SELECT lower(trim("requesterEmail")) AS email FROM desk_tickets WHERE "organizationId" = ${o}
          UNION SELECT lower(trim(email)) FROM com_orders WHERE "organizationId" = ${o} AND "shopperId" IS NULL
        ) s WHERE s.email <> '' AND NOT EXISTS (SELECT 1 FROM emails e WHERE e.email = s.email) AND ${none('EMAIL', Prisma.sql`s.email`)} LIMIT 2000`)],
    ] as const;
  }

  private lock(tx: Prisma.TransactionClient, org: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'customers:' + org}))`;
  }

  /** Idempotent: gives every record a customer. Cheap when there is nothing new. */
  async sync(org: string) {
    let pending = false;
    for (const [, find] of this.unlinked(org)) if ((await find(this.prisma)).length) { pending = true; break; }
    if (!pending) return;
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, org);
      for (const [type, find] of this.unlinked(org)) {
        for (let found = await find(tx); found.length; found = await find(tx)) {
          const anchored = found.filter((f) => f.anchorKey);
          const anchors = anchored.length
            ? await tx.customerLink.findMany({ where: { organizationId: org, OR: anchored.map((f) => ({ sourceType: f.anchorType!, sourceKey: f.anchorKey! })) } })
            : [];
          const at = new Map(anchors.map((a) => [`${a.sourceType}:${a.sourceKey}`, a.customerId]));
          const customers: { id: string; organizationId: string }[] = [];
          const links = found.map((f) => {
            let customerId = f.anchorKey ? at.get(`${f.anchorType}:${f.anchorKey}`) : undefined;
            const method = customerId ? 'integration' : 'record';
            if (!customerId) { customerId = randomUUID(); customers.push({ id: customerId, organizationId: org }); }
            return { organizationId: org, customerId, sourceType: type, sourceKey: f.key, method };
          });
          await tx.customer.createMany({ data: customers });
          await tx.customerLink.createMany({ data: links });
          if (found.length < 2000) break;
        }
      }
      // A contact that has since been given an account follows the account again, unless someone linked or merged it.
      await tx.$executeRaw`DELETE FROM customers c WHERE c."organizationId" = ${org}::uuid AND c.id IN (
        SELECT l."customerId" FROM customer_links l JOIN crm_contacts k ON k.id::text = l."sourceKey" AND k."accountId" IS NOT NULL
        WHERE l."organizationId" = ${org}::uuid AND l."sourceType" = 'CRM_CONTACT' AND l.method = 'record'
          AND (SELECT count(*) FROM customer_links z WHERE z."customerId" = l."customerId") = 1
          AND NOT EXISTS (SELECT 1 FROM customer_merges m WHERE m."organizationId" = ${org}::uuid AND (m."survivorId" = l."customerId" OR m."mergedId" = l."customerId")))`;
    }, { timeout: 60000 });
  }

  // ───────── list ─────────
  async list(u: AuthUser, q: CustomerListQuery, all = false) {
    const { view } = await this.who(u);
    await this.sync(u.organizationId);
    const page = q.page ?? 1, pageSize = all ? 10000 : q.pageSize ?? 20;
    const term = (q.q ?? '').trim();
    const like = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
    const dir = Prisma.raw((q.dir ?? (q.sort === 'createdAt' ? 'desc' : 'asc')) === 'desc' ? 'DESC' : 'ASC');
    const order = Prisma.raw(q.sort === 'createdAt' ? 'created' : 'lower(name)');
    const items = await this.prisma.$queryRaw<{ id: string; name: string; email: string | null; phone: string | null; products: string[]; records: number; created: Date; total: number }[]>`
      ${cte(u.organizationId, view)}, g AS (
        SELECT v.cid AS id,
          coalesce((array_agg(v.name ORDER BY v.rank, v.at, v.key) FILTER (WHERE v.name <> ''))[1], '') AS name,
          (array_agg(v.email ORDER BY v.rank, v.at, v.key) FILTER (WHERE v.email <> ''))[1] AS email,
          (array_agg(v.phone ORDER BY v.rank, v.at, v.key) FILTER (WHERE v.phone <> ''))[1] AS phone,
          array_agg(DISTINCT v.product) AS products, count(*)::int AS records, min(c."createdAt") AS created
        FROM vis v JOIN customers c ON c.id = v.cid
        GROUP BY v.cid
        ${term ? Prisma.sql`HAVING bool_or(v.name ILIKE ${like} OR v.email ILIKE ${like} OR v.phone ILIKE ${like})` : Prisma.empty}
      )
      SELECT g.*, (count(*) OVER ())::int AS total FROM g ORDER BY ${order} ${dir}, id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
    let total = items[0]?.total ?? 0;
    // A page past the end has no rows to carry the count.
    if (!items.length && page > 1) total = (await this.list(u, { ...q, page: 1, pageSize: 1 })).total;
    return { total, page, pageSize, items: items.map(({ total: _t, created, ...r }) => ({ ...r, createdAt: created })) };
  }

  async csv(u: AuthUser, q: CustomerListQuery) {
    const { items } = await this.list(u, { q: q.q, sort: q.sort, dir: q.dir }, true);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'customers.export', metadata: { rows: items.length } });
    return toCsv(['name', 'email', 'phone', 'products', 'records'], items.map((r) => [r.name, r.email, r.phone, r.products.join(' '), r.records]));
  }

  // ───────── one customer ─────────
  /** Follows merges to the surviving customer. */
  private async resolve(org: string, id: string) {
    for (let i = 0; i < 50; i++) {
      const c = await this.prisma.customer.findFirst({ where: { id, organizationId: org } });
      if (!c) break;
      if (!c.mergedIntoId) return c;
      id = c.mergedIntoId;
    }
    throw new NotFoundException('Customer not found');
  }

  private async visible(org: string, view: View, id: string) {
    const rows = await this.rows(org, view, [id]);
    if (!rows.length) throw new NotFoundException('Customer not found');
    return rows;
  }

  async byRecord(u: AuthUser, q: ByRecordQuery) {
    const { view } = await this.who(u);
    await this.sync(u.organizationId);
    const key = q.type === 'EMAIL' ? q.id.trim().toLowerCase() : q.id.toLowerCase();
    const found = await this.prisma.$queryRaw<{ cid: string }[]>`${cte(u.organizationId, view)} SELECT cid FROM vis WHERE type = ${q.type} AND key = ${key} LIMIT 1`;
    if (!found.length) throw new NotFoundException('No customer for this record');
    return { id: found[0].cid };
  }

  async get(u: AuthUser, rawId: string) {
    const { view, write } = await this.who(u);
    const org = u.organizationId;
    await this.sync(org);
    const { id, createdAt } = await this.resolve(org, rawId);
    const rows = await this.visible(org, view, id);
    const of = (type: string) => rows.filter((r) => r.type === type).map((r) => r.key);
    const records = (product: ProductKey) => rows.filter((r) => r.product === product && r.type !== 'DESK_TICKET' && r.type !== 'COM_ORDER')
      .map((r) => ({ type: r.type, key: r.key, name: r.name, email: r.email, phone: r.phone, gstin: r.gstin }));
    const has = (p: ProductKey) => rows.some((r) => r.product === p);
    const take = 20;
    const money = (v: bigint | null | undefined) => String(v ?? 0n);
    const sections: Record<string, unknown> = {};

    if (has('crm')) {
      const where: Prisma.CrmDealWhereInput = { organizationId: org, deletedAt: null, ...(view.mine ? { ownerId: view.mine } : {}), OR: [{ accountId: { in: of('CRM_ACCOUNT') } }, { contactId: { in: of('CRM_CONTACT') } }] };
      const [total, items] = await Promise.all([this.prisma.crmDeal.count({ where }), this.prisma.crmDeal.findMany({ where, take, orderBy: { createdAt: 'desc' } })]);
      sections.crm = { records: records('crm'), total, items: items.map((d) => ({ id: d.id, title: d.name, status: d.stage, amountPaise: money(d.amountPaise), date: d.createdAt })) };
    }
    if (has('books')) {
      const where = { organizationId: org, customerId: { in: of('BOOKS_PARTY') } };
      const [total, items, open] = await Promise.all([
        this.prisma.booksInvoice.count({ where }),
        this.prisma.booksInvoice.findMany({ where, take, orderBy: { issueDate: 'desc' } }),
        this.prisma.booksInvoice.aggregate({ where: { ...where, status: { in: ['SENT', 'PARTIAL'] } }, _sum: { totalPaise: true, paidPaise: true, creditedPaise: true } }),
      ]);
      sections.books = {
        records: records('books'), total,
        outstandingPaise: String((open._sum.totalPaise ?? 0n) - (open._sum.paidPaise ?? 0n) - (open._sum.creditedPaise ?? 0n)),
        items: items.map((i) => ({ id: i.id, title: i.number ?? 'Draft invoice', status: i.status, amountPaise: money(i.totalPaise), date: i.issueDate })),
      };
    }
    if (has('inventory')) {
      const where = { organizationId: org, customerId: { in: of('INV_PARTNER') } };
      const [total, items] = await Promise.all([this.prisma.invSalesOrder.count({ where }), this.prisma.invSalesOrder.findMany({ where, take, orderBy: { createdAt: 'desc' } })]);
      sections.inventory = { records: records('inventory'), total, items: items.map((o) => ({ id: o.id, title: o.number ?? 'Draft sales order', status: o.status, date: o.createdAt })) };
    }
    if (has('desk')) {
      const where = { organizationId: org, id: { in: of('DESK_TICKET') } };
      const items = await this.prisma.deskTicket.findMany({ where, take, orderBy: { createdAt: 'desc' } });
      sections.desk = { records: [], total: of('DESK_TICKET').length, items: items.map((t) => ({ id: t.id, title: `${t.code} ${t.subject}`, status: t.status, date: t.createdAt })) };
    }
    if (has('commerce')) {
      const where = { organizationId: org, id: { in: of('COM_ORDER') } };
      const items = await this.prisma.comOrder.findMany({ where, take, orderBy: { createdAt: 'desc' } });
      sections.commerce = { records: records('commerce'), total: of('COM_ORDER').length, items: items.map((o) => ({ id: o.id, title: o.code, status: o.status, amountPaise: money(o.totalPaise), date: o.createdAt })) };
    }

    const canManage = await this.mayManage(org, view, write, [id]);
    // Addresses that also belong to another customer the viewer can see: tickets may appear under both.
    const emails = [...new Set(rows.map((r) => r.email?.trim().toLowerCase()).filter((e): e is string => !!e))];
    const shared = emails.length
      ? (await this.prisma.$queryRaw<{ email: string }[]>`${cte(org, view)} SELECT DISTINCT lower(trim(email)) AS email FROM vis WHERE cid <> ${id}::uuid AND lower(trim(email)) = ANY(${emails}::text[])`).map((r) => r.email)
      : [];
    const merges = canManage
      ? await this.prisma.customerMerge.findMany({ where: { organizationId: org, survivorId: id }, orderBy: { createdAt: 'desc' }, take })
      : [];
    const people = merges.length ? await this.prisma.user.findMany({ where: { id: { in: merges.map((m) => m.createdById) } }, select: { id: true, fullName: true } }) : [];
    const latest = merges.find((m) => !m.undoneAt)?.id;
    const first = (f: 'name' | 'email' | 'phone') => rows.find((r) => r[f])?.[f] ?? null;
    return {
      id, createdAt, name: first('name') ?? '', email: first('email'), phone: first('phone'), canManage, sharedEmails: shared, sections,
      merges: merges.map((m) => ({ id: m.id, createdAt: m.createdAt, undoneAt: m.undoneAt, by: people.find((p) => p.id === m.createdById)?.fullName ?? 'Former member', canUndo: m.id === latest })),
    };
  }

  // ───────── suggestions ─────────
  async suggestions(u: AuthUser, q: CustomerListQuery) {
    const { view } = await this.who(u);
    await this.sync(u.organizationId);
    const org = u.organizationId, page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const found = await this.prisma.$queryRaw<{ a: string; b: string; reasons: string[]; total: number }[]>`
      ${cte(org, view)},
      keys AS (
        SELECT DISTINCT cid, 'GSTIN' AS kind, upper(trim(gstin)) AS value, 1 AS strength FROM vis WHERE trim(coalesce(gstin, '')) <> ''
        UNION SELECT cid, 'EMAIL', lower(trim(email)), 2 FROM vis WHERE trim(coalesce(email, '')) <> ''
        UNION SELECT cid, 'PHONE', right(regexp_replace(phone, '[^0-9]', '', 'g'), 10), 3 FROM vis WHERE length(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g')) >= 10
        UNION SELECT cid, 'NAME', regexp_replace(lower(name), '[^[:alnum:]]', '', 'g'), 4 FROM vis WHERE length(regexp_replace(lower(name), '[^[:alnum:]]', '', 'g')) >= 4
      ),
      common AS (SELECT kind, value FROM keys GROUP BY kind, value HAVING count(*) BETWEEN 2 AND 10),
      pairs AS (
        SELECT x.cid AS a, y.cid AS b, array_agg(DISTINCT x.kind) AS reasons, min(x.strength) AS strength
        FROM keys x JOIN common c ON c.kind = x.kind AND c.value = x.value JOIN keys y ON y.kind = x.kind AND y.value = x.value AND x.cid < y.cid
        GROUP BY x.cid, y.cid
      )
      SELECT p.a, p.b, p.reasons, (count(*) OVER ())::int AS total FROM pairs p
      WHERE NOT EXISTS (SELECT 1 FROM customer_dismissals d WHERE d."organizationId" = ${org}::uuid AND d."customerA" = p.a AND d."customerB" = p.b)
      ORDER BY p.strength, cardinality(p.reasons) DESC, p.a, p.b LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`;
    const rows = found.length ? await this.rows(org, view, found.flatMap((f) => [f.a, f.b])) : [];
    const side = (id: string) => {
      const mine = rows.filter((r) => r.cid === id);
      const first = (f: 'name' | 'email' | 'phone') => mine.find((r) => r[f])?.[f] ?? null;
      return { id, name: first('name') ?? '', email: first('email'), phone: first('phone'), products: [...new Set(mine.map((r) => r.product))] };
    };
    return { total: found[0]?.total ?? 0, page, pageSize, items: found.map((f) => ({ reasons: f.reasons, a: side(f.a), b: side(f.b) })) };
  }

  // ───────── changes ─────────
  /** Changing a customer needs write access to every product it has records in, and sight of all of them. */
  private async mayManage(org: string, view: View, write: Set<string>, ids: string[]) {
    const [all, seen] = await Promise.all([this.rows(org, EVERYTHING, ids), this.rows(org, view, ids)]);
    const key = (r: Row) => `${r.cid}|${r.type}|${r.key}`;
    const mine = new Set(seen.map(key));
    return all.every((r) => write.has(r.product) && mine.has(key(r)));
  }

  private async manage(u: AuthUser, ids: string[]) {
    const { view, write } = await this.who(u);
    const org = u.organizationId;
    await this.sync(org);
    for (const id of ids) {
      const c = await this.prisma.customer.findFirst({ where: { id, organizationId: org, mergedIntoId: null } });
      if (!c) throw new NotFoundException('Customer not found');
      await this.visible(org, view, id);
    }
    if (!(await this.mayManage(org, view, write, ids))) throw new ForbiddenException('You need write access to every product that holds records of these customers');
    return { view, write };
  }

  async merge(u: AuthUser, b: PairDto) {
    if (b.survivorId === b.mergedId) throw new BadRequestException('Choose two different customers');
    const org = u.organizationId;
    await this.manage(u, [b.survivorId, b.mergedId]);
    const merge = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, org);
      const both = await tx.customer.count({ where: { id: { in: [b.survivorId, b.mergedId] }, organizationId: org, mergedIntoId: null } });
      if (both !== 2) throw new BadRequestException('One of these customers was merged by someone else. Reload and try again.');
      const moved = await tx.customerLink.findMany({ where: { organizationId: org, customerId: b.mergedId }, select: { id: true } });
      await tx.customerLink.updateMany({ where: { organizationId: org, customerId: b.mergedId }, data: { customerId: b.survivorId } });
      await tx.customer.updateMany({ where: { id: b.mergedId, organizationId: org }, data: { mergedIntoId: b.survivorId } });
      return tx.customerMerge.create({ data: { organizationId: org, survivorId: b.survivorId, mergedId: b.mergedId, movedLinkIds: moved.map((m) => m.id), createdById: u.id } });
    });
    await this.audit.record({ organizationId: org, userId: u.id, action: 'customers.merge', entity: 'customer', entityId: b.survivorId, metadata: { mergeId: merge.id, mergedId: b.mergedId } });
    return { id: b.survivorId, mergeId: merge.id };
  }

  async undo(u: AuthUser, mergeId: string) {
    const org = u.organizationId;
    const m = await this.prisma.customerMerge.findFirst({ where: { id: mergeId, organizationId: org } });
    if (!m) throw new NotFoundException('Merge not found');
    if (m.undoneAt) throw new BadRequestException('This merge was already undone');
    const later = () => ({ organizationId: org, undoneAt: null, createdAt: { gt: m.createdAt }, OR: [{ survivorId: m.survivorId }, { mergedId: m.survivorId }] });
    if (await this.prisma.customerMerge.count({ where: later() })) throw new BadRequestException('Undo the newer merges of this customer first');
    await this.manage(u, [m.survivorId]);
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, org);
      if (await tx.customerMerge.count({ where: later() })) throw new BadRequestException('Undo the newer merges of this customer first');
      const claimed = await tx.customerMerge.updateMany({ where: { id: m.id, organizationId: org, undoneAt: null }, data: { undoneAt: new Date(), undoneById: u.id } });
      if (!claimed.count) throw new BadRequestException('This merge was already undone');
      await tx.customer.updateMany({ where: { id: m.mergedId, organizationId: org }, data: { mergedIntoId: null } });
      // Only links that are still here go back; ones moved elsewhere since stay where someone put them.
      await tx.customerLink.updateMany({ where: { organizationId: org, customerId: m.survivorId, id: { in: m.movedLinkIds } }, data: { customerId: m.mergedId } });
    });
    await this.audit.record({ organizationId: org, userId: u.id, action: 'customers.merge_undo', entity: 'customer', entityId: m.survivorId, metadata: { mergeId: m.id, restoredId: m.mergedId } });
    return { id: m.survivorId, restoredId: m.mergedId };
  }

  async dismiss(u: AuthUser, b: PairDto) {
    if (b.survivorId === b.mergedId) throw new BadRequestException('Choose two different customers');
    const org = u.organizationId;
    await this.manage(u, [b.survivorId, b.mergedId]);
    const [customerA, customerB] = [b.survivorId.toLowerCase(), b.mergedId.toLowerCase()].sort();
    await this.prisma.customerDismissal.createMany({ data: [{ organizationId: org, customerA, customerB, createdById: u.id }], skipDuplicates: true });
    await this.audit.record({ organizationId: org, userId: u.id, action: 'customers.suggestion_dismiss', entity: 'customer', entityId: customerA, metadata: { otherId: customerB } });
    return { dismissed: true };
  }

  /** The record as it stands, or 404 when the viewer may not see it. */
  private async record(u: AuthUser, view: View, b: RecordDto) {
    const found = await this.prisma.$queryRaw<{ cid: string }[]>`${cte(u.organizationId, view)} SELECT cid FROM vis WHERE type = ${b.type} AND key = ${b.key} LIMIT 1`;
    if (b.type === 'EMAIL') {
      const link = await this.prisma.customerLink.findFirst({ where: { organizationId: u.organizationId, sourceType: 'EMAIL', sourceKey: b.key } });
      if (link) { await this.visible(u.organizationId, view, link.customerId); return link.customerId; }
    }
    if (!found.length) throw new NotFoundException('Record not found');
    return found[0].cid;
  }

  private async move(tx: Prisma.TransactionClient, u: AuthUser, b: RecordDto, customerId: string) {
    await tx.customerLink.upsert({
      where: { organizationId_sourceType_sourceKey: { organizationId: u.organizationId, sourceType: b.type, sourceKey: b.key } },
      create: { organizationId: u.organizationId, customerId, sourceType: b.type, sourceKey: b.key, method: 'manual', createdById: u.id },
      update: { customerId, method: 'manual', createdById: u.id },
    });
  }

  /** Puts one record under this customer, taking it from wherever it is now. */
  async link(u: AuthUser, id: string, b: RecordDto) {
    const org = u.organizationId;
    const { view } = await this.manage(u, [id]);
    const from = await this.record(u, view, b);
    if (from === id) throw new BadRequestException('This record already belongs to this customer');
    await this.manage(u, [from]);
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, org);
      if (!(await tx.customer.count({ where: { id, organizationId: org, mergedIntoId: null } }))) throw new BadRequestException('This customer was merged. Reload and try again.');
      await this.move(tx, u, b, id);
    });
    await this.audit.record({ organizationId: org, userId: u.id, action: 'customers.link', entity: 'customer', entityId: id, metadata: { type: b.type, key: b.key, from } });
    return { id };
  }

  /** Splits one record off into a customer of its own. */
  async unlink(u: AuthUser, id: string, b: RecordDto) {
    const org = u.organizationId;
    await this.manage(u, [id]);
    const records = (await this.rows(org, EVERYTHING, [id])).filter((r) => r.type !== 'DESK_TICKET' && r.type !== 'COM_ORDER');
    const emailLink = b.type === 'EMAIL' ? await this.prisma.customerLink.count({ where: { organizationId: org, customerId: id, sourceType: 'EMAIL', sourceKey: b.key } }) : 0;
    if (!emailLink && !records.some((r) => r.type === b.type && r.key === b.key)) throw new NotFoundException('This customer has no such record');
    const emailLinks = await this.prisma.customerLink.count({ where: { organizationId: org, customerId: id, sourceType: 'EMAIL' } });
    if (records.length + emailLinks < 2) throw new BadRequestException('This is the only record of the customer');
    const newId = await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, org);
      const c = await tx.customer.create({ data: { organizationId: org } });
      await this.move(tx, u, b, c.id);
      return c.id;
    });
    await this.audit.record({ organizationId: org, userId: u.id, action: 'customers.unlink', entity: 'customer', entityId: id, metadata: { type: b.type, key: b.key, newId } });
    return { id: newId };
  }
}

// No @RequireProduct: the service checks each product itself, which also keeps API keys out.
@ApiTags('customers')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private s: CustomersService) {}

  @Get() list(@CurrentUser() u: AuthUser, @Query() q: CustomerListQuery) { return this.s.list(u, q); }
  @Get('export') @Header('Content-Type', 'text/csv; charset=utf-8') async export(@CurrentUser() u: AuthUser, @Query() q: CustomerListQuery) { return new StreamableFile(Buffer.from(await this.s.csv(u, q))); }
  @Get('suggestions') suggestions(@CurrentUser() u: AuthUser, @Query() q: CustomerListQuery) { return this.s.suggestions(u, q); }
  @Get('by-record') byRecord(@CurrentUser() u: AuthUser, @Query() q: ByRecordQuery) { return this.s.byRecord(u, q); }
  @Post('suggestions/dismiss') @HttpCode(200) dismiss(@CurrentUser() u: AuthUser, @Body() b: PairDto) { return this.s.dismiss(u, b); }
  @Post('merge') merge(@CurrentUser() u: AuthUser, @Body() b: PairDto) { return this.s.merge(u, b); }
  @Post('merges/:id/undo') @HttpCode(200) undo(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.undo(u, id); }
  @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.get(u, id); }
  @Post(':id/links') @HttpCode(200) link(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: RecordDto) { return this.s.link(u, id, b); }
  @Post(':id/unlink') @HttpCode(200) unlink(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: RecordDto) { return this.s.unlink(u, id, b); }
}
