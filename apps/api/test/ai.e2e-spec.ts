import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';
import { MailService } from '../src/common/mail.service';
import { AiModel } from '../src/ai/model';
import type { Params, Reply } from '../src/ai/model';
import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);

// Stands in for Claude only: tools, permissions, confirmation and storage are all real.
class Scripted {
  configured = true; calls: Params[] = []; script: ((p: Params) => Reply)[] = [];
  async create(p: Params) { this.calls.push(structuredClone(p)); const next = this.script.shift(); if (!next) throw new Error("script is empty"); return next(p); }
}
const say = (text: string) => () => ({ stop_reason: "end_turn", content: [{ type: "text", text }] }) as unknown as Reply;
let n = 0;
const use = (...calls: [string, object][]) => () => ({ stop_reason: "tool_use", content: calls.map(([name, input]) => ({ type: "tool_use", id: "toolu_" + ++n, name, input })) }) as unknown as Reply;
const results = (p: Params) => (p.messages.at(-1)!.content as any[]).map((r) => ({ error: !!r.is_error, text: r.content as string }));

describe('AI assistant (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  const model = new Scripted();
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AiModel).useValue(model).compile();
    const app = mod.createNestApplication(); configureApp(app); await app.init();
    ctx = { app, mail: app.get(MailService), http: () => require("supertest")(app.getHttpServer()) } as any; outbox = app.get(OutboxService);
  });
  beforeEach(() => { model.calls = []; model.script = []; });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

  const client = (token: string, orgId: string, id?: string) => ({
    token, orgId, id: id!,
    post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(token)).send(body).expect(code)).body,
    patch: async (url: string, body: any, code = 200) => (await http().patch(url).set(bearer(token)).send(body).expect(code)).body,
    get: async (url: string, code = 200) => (await http().get(url).set(bearer(token)).expect(code)).body,
  });
  type C = ReturnType<typeof client>;
  async function org() {
    const a = await registerOrg(http);
    const me = (await http().get('/auth/me').set(bearer(a.accessToken))).body;
    return client(a.accessToken, a.organizationId, me.user.id);
  }
  async function member(owner: C, role: string, products: string[]) {
    const roles = await owner.get('/admin/roles');
    const email = `${uniq('p')}@test.dev`;
    await owner.post('/admin/invitations', { email, roleId: roles.find((r: any) => r.key === role).id, products });
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: `${role} user`, password: PW }).expect(200);
    const l = await http().post('/auth/login').send({ email, password: PW, organizationId: owner.orgId }).expect(200);
    const me = (await http().get('/auth/me').set(bearer(l.body.accessToken))).body;
    return client(l.body.accessToken, owner.orgId, me.user.id);
  }
  const ask = (c: C, text: string, code = 201) => c.post("/ai/conversations", { text }, code);
  const leads = (o: C) => raw.crmLead.count({ where: { organizationId: o.orgId } });

  it("offers each user only their own tools and refuses the rest even if the model asks", async () => {
    const o = await org();
    await o.post("/crm/leads", { firstName: "Asha", lastName: "Rao" });
    await o.post("/books/customers", { name: "Secret Client" }).catch(() => {});
    const emp = await member(o, "EMPLOYEE", ["ai", "projects"]);
    model.script = [use(["list_leads", {}], ["create_lead", { firstName: "X", lastName: "Y" }]), say("I cannot see that.")];
    const conv = await ask(emp, "Show me the leads");
    expect(model.calls[0].tools!.map((t: any) => t.name).sort()).toEqual(["list_projects", "my_tasks"]);
    expect(conv.pending).toEqual([]);
    const got = results(model.calls[1]);
    expect(got.every((r) => r.error && /not available/.test(r.text))).toBe(true);
    expect(JSON.stringify(model.calls)).not.toContain("Asha");
    expect(await leads(o)).toBe(1);
  });

  it("answers from real data and keeps history append-only", async () => {
    const o = await org(); const other = await org();
    await o.post("/crm/leads", { firstName: "Asha", lastName: "Rao" });
    await other.post("/crm/leads", { firstName: "Other", lastName: "Tenant" });
    model.script = [use(["list_leads", {}], ["list_deals", { pageSize: 999, organizationId: other.orgId }]), say("One lead: Asha Rao.")];
    const conv = await ask(o, "Who are my leads?");
    const [found] = results(model.calls[1]);
    expect(found.text).toContain("Asha"); expect(found.text).not.toContain("Tenant");
    expect(conv.entries.map((e: any) => e.role)).toEqual(["user", "tool", "tool", "assistant"]);
    model.script = [say("Yes.")];
    await o.post(`/ai/conversations/${conv.id}/messages`, { text: "Sure?" }, 200);
    const [first, , last] = model.calls;
    expect(last.system).toBe(first.system); expect(last.tools).toEqual(first.tools);
    expect(last.messages.slice(0, first.messages.length)).toEqual(first.messages);
    expect(first).toMatchObject({ model: "claude-opus-5-6", fallbacks: "default" });
  });

  it("changes nothing until confirmed, runs a confirmed action once, and validates its input", async () => {
    const o = await org();
    model.script = [use(["create_lead", { firstName: "Ravi", lastName: "K", email: "ravi@x.test" }])];
    const conv = await ask(o, "Add Ravi K as a lead");
    expect(conv.pending[0]).toMatchObject({ summary: "Create a CRM lead for Ravi K", input: { email: "ravi@x.test" } });
    expect(await leads(o)).toBe(0);
    await o.post(`/ai/conversations/${conv.id}/messages`, { text: "hello" }, 409);
    await o.post(`/ai/conversations/${conv.id}/confirm`, { actionId: "toolu_wrong", approve: true }, 409);
    model.script = [say("Done."), say("Done.")];
    const answer = () => http().post(`/ai/conversations/${conv.id}/confirm`).set(bearer(o.token)).send({ actionId: conv.pending[0].id, approve: true });
    const both = await Promise.all([answer(), answer()]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await leads(o)).toBe(1);

    model.script = [use(["create_lead", { firstName: "No", lastName: "Thanks" }])];
    const second = await ask(o, "Add another");
    model.script = [say("Cancelled.")];
    await o.post(`/ai/conversations/${second.id}/confirm`, { actionId: second.pending[0].id, approve: false }, 200);
    model.script = [use(["create_lead", { firstName: "Bad", lastName: "Input", ownerId: "not-a-uuid" }])];
    const third = await ask(o, "Add a bad one");
    model.script = [say("That failed.")];
    await o.post(`/ai/conversations/${third.id}/confirm`, { actionId: third.pending[0].id, approve: true }, 200);
    expect(results(model.calls.at(-1)!)[0].error).toBe(true);
    expect(await leads(o)).toBe(1);
  });

  it("keeps conversations private and closes them when access changes", async () => {
    const o = await org();
    const manager = await member(o, "MANAGER", ["ai", "crm"]);
    model.script = [say("Hi.")];
    const conv = await ask(manager, "Hello");
    await http().get(`/ai/conversations/${conv.id}`).set(bearer(o.token)).expect(404);
    expect(await o.get("/ai/conversations")).toEqual([]);
    const crm = await raw.product.findUniqueOrThrow({ where: { key: "crm" } });
    await raw.productAccess.deleteMany({ where: { userId: manager.id, organizationId: o.orgId, productId: crm.id } });
    await http().get(`/ai/conversations/${conv.id}`).set(bearer(manager.token)).expect(409);
    await manager.post(`/ai/conversations/${conv.id}/messages`, { text: "again" }, 409);
    expect(model.calls).toHaveLength(1);
  });

  it("is off without credentials, and saves nothing when the model fails", async () => {
    const o = await org();
    model.configured = false;
    expect((await o.get("/ai/status")).configured).toBe(false);
    await ask(o, "Hello", 503);
    model.configured = true;
    model.script = [() => ({ stop_reason: "refusal", content: [] }) as unknown as Reply];
    await ask(o, "Hello", 400);
    await ask(o, "Hello", 502);
    expect(await o.get("/ai/conversations")).toEqual([]);
  });
});
