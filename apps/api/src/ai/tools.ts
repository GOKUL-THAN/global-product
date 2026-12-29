import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { InsightsService } from '../insights/insights';
import type { AuthUser } from '../common/auth.types';
import { AccessService } from '../common/access.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { QueryDto } from '../analytics/analytics.dto';
import { BooksService } from '../books/books.service';
import { ListQ as BooksList } from '../books/books.dto';
import { CrmService } from '../crm/crm.service';
import { LeadDto, ListQuery as CrmList } from '../crm/crm.dto';
import { DeskService } from '../desk/desk.service';
import { ListQ as DeskList, TicketDto } from '../desk/desk.dto';
import { InventoryService } from '../inventory/inventory.service';
import { ListQ as StockList } from '../inventory/inventory.dto';
import { ProjectsService } from '../projects/projects.service';
import { ListQ as ProjectList, TaskDto } from '../projects/projects.dto';
import { PeopleService } from '../people/people.service';
import { ListQ as PeopleList } from '../people/people.dto';
import { ExpenseService } from '../expense/expense.service';
import { ClaimQuery } from '../expense/expense.dto';
import { RecruitService } from '../recruit/recruit.service';

export interface Tool {
  name: string; product: string; permission: string; description: string;
  properties: Record<string, object>; required?: string[];
  /** Present on tools that change data: they only run after the user confirms. */
  summary?: (input: any) => string;
  run: (u: AuthUser, input: any) => Promise<unknown>;
}

const str = (description?: string) => ({ type: 'string', description });
const oneOf = (...values: string[]) => ({ type: 'string', enum: values });

/** The same validation the HTTP API applies: model output is untrusted input. */
async function checked<T extends object>(cls: new () => T, input: unknown): Promise<T> {
  const dto = plainToInstance(cls, input);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length) throw new BadRequestException(errors.flatMap((e) => Object.values(e.constraints ?? {})).join('; '));
  return dto;
}

/** Rupees instead of paise, and nothing that looks like a credential. */
export function forModel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(forModel);
  if (typeof value === 'bigint') return Number(value);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !/token|secret|password|hash/i.test(k))
    .map(([k, v]) => (/Paise$/.test(k) && v !== null ? [k.replace(/Paise$/, 'Inr'), Number(v) / 100] : [k, forModel(v)])));
}

/** Every tool goes through the module's own service, so its record-level rules apply as they do in the app. */
@Injectable()
export class AiTools {
  constructor(private access: AccessService, private analytics: AnalyticsService, private books: BooksService, private crm: CrmService,
    private desk: DeskService, private inventory: InventoryService, private projects: ProjectsService, private insights: InsightsService,
    private people: PeopleService, private expense: ExpenseService, private recruit: RecruitService) {}

  private all(metrics: string): Tool[] {
    return [
      { name: 'get_metric', product: 'analytics', permission: 'analytics.read', description: `Totals, trends and breakdowns of business figures. Use bucket for a trend or groupBy for a breakdown, not both. Metrics available to this user:\n${metrics}`,
        properties: { metric: str(), from: str('YYYY-MM-DD'), to: str('YYYY-MM-DD'), bucket: oneOf('day', 'week', 'month'), groupBy: str() }, required: ['metric'],
        run: async (u, i) => { const r = await this.analytics.query(u, await checked(QueryDto, i)); return r.unit === 'paise' ? { ...r, unit: 'INR', total: r.total / 100, points: r.points.map((p: any) => ({ ...p, value: p.value / 100 })) } : r; } },
      { name: 'list_leads', product: 'crm', permission: 'crm.read', description: 'Search CRM leads, newest first.', properties: { q: str('search text'), status: str() },
        run: async (u, i) => this.crm.list(u, 'lead', await checked(CrmList, { ...i, pageSize: 25 })) },
      { name: 'list_deals', product: 'crm', permission: 'crm.read', description: 'Search CRM deals, newest first.', properties: { q: str('search text'), stage: str() },
        run: async (u, i) => this.crm.list(u, 'deal', await checked(CrmList, { ...i, pageSize: 25 })) },
      { name: 'list_invoices', product: 'books', permission: 'books.read', description: 'Search sales invoices in Books.', properties: { q: str('number or customer'), status: str() },
        run: async (u, i) => this.books.listDocs(u, 'invoice', await checked(BooksList, { ...i, pageSize: 25 })) },
      { name: 'list_tickets', product: 'desk', permission: 'desk.read', description: 'Search support tickets.', properties: { q: str(), status: str(), view: oneOf('open', 'mine', 'unassigned', 'breached') },
        run: async (u, i) => this.desk.list(u, await checked(DeskList, { ...i, pageSize: 25 })) },
      { name: 'stock_levels', product: 'inventory', permission: 'inventory.read', description: 'Stock on hand by product.', properties: { q: str('product name or SKU'), lowStock: oneOf('true') },
        run: async (u, i) => this.inventory.stockSummary(u, await checked(StockList, i)) },
      { name: 'list_projects', product: 'projects', permission: 'projects.read', description: 'Projects the user can see, with their ids.', properties: { q: str() },
        run: async (u, i) => this.projects.list(u, await checked(ProjectList, { ...i, pageSize: 50 })) },
      { name: 'my_tasks', product: 'projects', permission: 'projects.read', description: 'Tasks assigned to the user.', properties: {}, run: (u) => this.projects.myTasks(u) },
      { name: 'list_employees', product: 'people', permission: 'people.read', description: 'Search active employee directory (safe public fields only).', properties: { q: str('name or designation') },
        run: async (u, i) => this.people.directory(u, await checked(PeopleList, { ...i, pageSize: 25 })) },
      { name: 'list_expenses', product: 'expense', permission: 'expense.read', description: 'List expense claims (mine or team/all depending on role).', properties: { scope: oneOf('mine', 'team', 'all'), status: str() },
        run: async (u, i) => this.expense.list(u, await checked(ClaimQuery, { ...i, pageSize: 25 })) },
      { name: 'list_jobs', product: 'recruit', permission: 'recruit.read', description: 'List job openings and application counts.', properties: {},
        run: (u) => this.recruit.jobs(u) },
      { name: 'cash_forecast', product: 'books', permission: 'books.read', description: 'Expected money in and out by week, from open invoices, bills and payroll.', properties: {}, run: (u) => this.insights.cashFlow(u, {}) },
      { name: 'payment_risk', product: 'books', permission: 'books.read', description: 'Unpaid invoices ranked by the risk of late payment, with reasons.', properties: {}, run: (u) => this.insights.latePayments(u) },
      { name: 'restock_suggestions', product: 'inventory', permission: 'inventory.read', description: 'Products likely to run out, with suggested order quantities.', properties: {}, run: (u) => this.insights.restock(u) },
      { name: 'deal_likelihood', product: 'crm', permission: 'crm.read', description: 'Open deals with an estimated likelihood of winning, with reasons.', properties: {}, run: (u) => this.insights.deals(u) },
      { name: 'create_lead', product: 'crm', permission: 'crm.write', description: 'Create a CRM lead. The user is asked to confirm before it is saved.',
        properties: { firstName: str(), lastName: str(), company: str(), email: str(), phone: str(), source: str() }, required: ['firstName', 'lastName'],
        summary: (i) => `Create a CRM lead for ${i.firstName} ${i.lastName}`, run: async (u, i) => this.crm.create(u, 'lead', await checked(LeadDto, i)) },
      { name: 'create_ticket', product: 'desk', permission: 'desk.write', description: 'Open a support ticket. The user is asked to confirm before it is saved.',
        properties: { subject: str(), description: str(), requesterName: str(), requesterEmail: str(), priority: str() }, required: ['subject', 'requesterName', 'requesterEmail'],
        summary: (i) => `Open a support ticket "${i.subject}"`, run: async (u, i) => this.desk.create(u, await checked(TicketDto, i)) },
      { name: 'create_task', product: 'projects', permission: 'projects.write', description: 'Add a task to a project (get projectId from list_projects). The user is asked to confirm before it is saved.',
        properties: { projectId: str(), title: str(), description: str(), priority: oneOf('LOW', 'MEDIUM', 'HIGH', 'URGENT'), dueDate: str('YYYY-MM-DD') }, required: ['projectId', 'title'],
        summary: (i) => `Add the task "${i.title}" to a project`, run: async (u, { projectId, ...i }) => this.projects.createTask(u, String(projectId), await checked(TaskDto, i)) },
    ];
  }

  private async allowed(u: AuthUser) {
    const products = new Set((await this.access.productsFor(u.id, u.organizationId)).map((p) => p.key));
    return (t: Tool) => products.has(t.product) && u.permissions.has(t.permission);
  }

  /** What may be offered to this user. Called once per conversation so the definitions never change under it. */
  async definitions(u: AuthUser) {
    const can = await this.allowed(u);
    const metrics = can({ product: 'analytics', permission: 'analytics.read' } as Tool) ? (await this.analytics.catalog(u)).map((m) => `${m.key} (${m.label}${m.groups.length ? `; groupBy ${m.groups.join(', ')}` : ''}${m.scope === 'own' ? '; only the user’s own records' : ''})`).join('\n') : '';
    return this.all(metrics).filter(can).map((t) => ({ name: t.name, description: t.description, input_schema: { type: 'object' as const, properties: t.properties, required: t.required ?? [], additionalProperties: false } }));
  }

  find(name: string) { return this.all('').find((t) => t.name === name); }

  /** Access is checked again at the moment of running, not only when the tool was offered. */
  async run(u: AuthUser, name: string, input: unknown) {
    const tool = this.find(name);
    if (!tool || !(await this.allowed(u))(tool)) throw new ForbiddenException('That action is not available to you');
    return tool.run(u, input ?? {});
  }
}
