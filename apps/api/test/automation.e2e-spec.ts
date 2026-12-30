import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);

describe('Automation flows (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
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
  describe("triggers and actions", () => {
    const make = (o: C, b: object, code = 201) => o.post("/automation/flows", { conditions: [], ...b }, code);
    const runs = (o: C, id: string) => o.get(`/automation/flows/${id}/runs`);

    it("runs matching flows once, skips the rest, and records created by flows start nothing", async () => {
      const o = await org();
      const hot = await make(o, { name: "Hot leads", trigger: "crm.lead.created", conditions: [{ field: "company", op: "contains", value: "acme" }],
        actions: [{ type: "crm_task", title: "Call {{name}}", dueInDays: 1 }, { type: "notify", title: "Lead from {{company}}" }, { type: "desk_ticket", title: "Welcome {{name}}", priority: "HIGH" }] });
      const loop = await make(o, { name: "On ticket", trigger: "desk.ticket.created", actions: [{ type: "desk_ticket", title: "again" }] }, 400); // tickets carry no contact
      expect(loop.message).toMatch(/contact/);
      const onTicket = await make(o, { name: "On ticket", trigger: "desk.ticket.created", actions: [{ type: "notify", title: "New {{code}}" }] });

      const lead = await o.post("/crm/leads", { firstName: "Asha", lastName: "Rao", company: "ACME Ltd", email: "asha@acme.test" });
      await o.post("/crm/leads", { firstName: "No", lastName: "Match", company: "Other" });
      await outbox.processAll(); await outbox.processAll();

      const history = await runs(o, hot.id);
      expect(history.map((r: any) => r.status).sort()).toEqual(["SKIPPED", "SUCCESS"]);
      const detail = await o.get(`/crm/leads/${lead.id}`);
      expect(detail.activities.map((a: any) => a.subject)).toEqual(["Call Asha Rao"]);
      const tickets = await o.get("/desk/tickets?view=all");
      expect(tickets.items.map((t: any) => [t.subject, t.priority, t.requesterEmail])).toEqual([["Welcome Asha Rao", "HIGH", "asha@acme.test"]]);
      expect((await o.get("/notifications")).items.map((n: any) => n.title)).toContain("Lead from ACME Ltd");
      expect(await runs(o, onTicket.id)).toHaveLength(0); // the flow-made ticket raised no event
      expect((await o.get("/automation/flows")).find((f: any) => f.id === hot.id)).toMatchObject({ succeeded: 1, failed: 0 });
    });

    it("starts from forms, leave, hiring and won deals, and creates project tasks", async () => {
      const o = await org();
      const project = await o.post("/projects", { name: "Onboarding" });
      const task = (name: string, trigger: string, title: string) => make(o, { name, trigger, actions: [{ type: "project_task", title, projectId: project.id }] });
      const hired = await task("hire", "recruit.application.hired", "Laptop for {{candidate}}");
      const form = await task("form", "forms.submitted", "Reply to {{name}}");
      const deal = await make(o, { name: "big deal", trigger: "crm.deal.won", conditions: [{ field: "amount", op: "greater_than", value: "5000" }], actions: [{ type: "project_task", title: "Deliver {{name}} ({{amount}})", projectId: project.id }] });

      const job = await o.post("/recruit/jobs", { title: "Engineer" });
      const cand = await o.post("/recruit/candidates", { fullName: "Meera", email: `${uniq("m")}@test.dev` });
      const app = await o.post("/recruit/applications", { jobId: job.id, candidateId: cand.id });
      await o.post(`/recruit/applications/${app.id}/stage`, { stage: "INTERVIEW" }, 200);
      await o.post(`/recruit/applications/${app.id}/stage`, { stage: "OFFER" }, 200);
      await o.post(`/recruit/applications/${app.id}/hire`, { joinDate: today }, 200);
      const f = await o.post("/forms", { name: "Contact", fields: [{ key: "name", label: "Name", type: "text", required: true }] });
      await o.patch(`/forms/${f.id}/status`, { status: "PUBLISHED" });
      await http().post(`/public/forms/${f.publicToken}`).send({ data: { name: "Visitor" } }).expect(200);
      const d = await o.post("/crm/deals", { name: "Rollout", amountPaise: 900000, stage: "PROPOSAL" });
      await o.post(`/crm/deals/${d.id}/stage`, { stage: "WON" });
      await outbox.processAll();

      const titles = (await raw.projTask.findMany({ where: { projectId: project.id } })).map((t) => t.title).sort();
      expect(titles).toEqual(["Deliver Rollout (9000)", "Laptop for Meera", "Reply to Visitor"]);
      for (const x of [hired, form, deal]) expect((await runs(o, x.id))[0].status).toBe("SUCCESS");
    });

    it("still runs when the integration for the same event fails", async () => {
      const o = await org(); // no GSTIN, so Books cannot draft the invoice
      const flow = await make(o, { name: "won", trigger: "crm.deal.won", actions: [{ type: "notify", title: "Won {{name}}" }] });
      const acc = await o.post("/crm/accounts", { name: "NoGst" });
      const d = await o.post("/crm/deals", { name: "Big", amountPaise: 100000, accountId: acc.id, stage: "PROPOSAL" });
      await o.post(`/crm/deals/${d.id}/stage`, { stage: "WON" });
      await outbox.processAll();
      const [ev] = await raw.outboxEvent.findMany({ where: { organizationId: o.orgId, type: "crm.deal.won" } });
      expect(ev.publishedAt).toBeNull();
      expect((await runs(o, flow.id))[0].status).toBe("SUCCESS");
    });

    it("validates definitions and only ever acts with the owner’s current permissions", async () => {
      const o = await org();
      const manager = await member(o, "MANAGER", ["automation", "crm"]);
      const outsider = await member(o, "EMPLOYEE", ["crm"]);
      const notify = [{ type: "notify", title: "x {{name}}" }];
      await make(o, { name: "bad", trigger: "nope", actions: notify }, 400);
      await make(o, { name: "bad", trigger: "__proto__", actions: notify }, 400);
      await make(o, { name: "bad", trigger: "crm.lead.created", actions: [] }, 400);
      await make(o, { name: "bad", trigger: "crm.lead.created", actions: [{ type: "notify", title: "{{salary}}" }] }, 400);
      await make(o, { name: "bad", trigger: "crm.lead.created", conditions: [{ field: "company", op: "greater_than", value: "1" }], actions: notify }, 400);
      await outsider.get("/automation/flows", 403);
      await make(manager, { name: "no desk", trigger: "desk.ticket.created", actions: [{ type: "notify", title: "tt" }] }, 403);
      await make(o, { name: "leak", trigger: "crm.lead.created", actions: [{ type: "notify", title: "{{name}}", userId: outsider.id }] }, 403);
      expect((await manager.get("/automation/meta")).triggers.map((t: any) => t.key)).toEqual(["crm.lead.created", "crm.deal.won", "schedule.interval"]);

      const flow = await make(manager, { name: "mine", trigger: "crm.lead.created", actions: notify });
      const body = { name: "hijack", trigger: "crm.lead.created", conditions: [], actions: notify };
      await o.patch(`/automation/flows/${flow.id}`, body, 403); // an admin cannot borrow the owner’s permissions
      await o.patch(`/automation/flows/${flow.id}/active`, { isActive: false });
      await o.patch(`/automation/flows/${flow.id}/active`, { isActive: true }, 403);
      await manager.patch(`/automation/flows/${flow.id}/active`, { isActive: true });

      // the owner loses CRM access after creating the flow
      await raw.productAccess.deleteMany({ where: { userId: manager.id, organizationId: o.orgId, product: { key: "crm" } } });
      await o.post("/crm/leads", { firstName: "Secret", lastName: "Lead" });
      await outbox.processAll();
      const [run] = await runs(o, flow.id);
      expect(run).toMatchObject({ status: "FAILED", attempts: 1 });
      expect(run.detail).toMatch(/crm.read/);
      expect(JSON.stringify(run)).not.toContain("Secret");
      expect((await manager.get("/notifications")).items.map((n: any) => n.title)).toEqual([`Flow "mine" failed`]);

      const other = await org();
      await other.get(`/automation/flows/${flow.id}/runs`, 404);
      await http().delete(`/automation/flows/${flow.id}`).set(bearer(other.token)).expect(404);
    });

    it("cron schedules run on the interval and skip when inactive", async () => {
      const o = await org();

      // meta should list schedule.interval
      // One minute interval, valid placeholders check should reject {{name}} since schedule has no fields
      // Actually schedule.interval has empty fields, so {{name}} is invalid:
      await make(o, { name: "bad placeholder", trigger: "schedule.interval", cron: "5", actions: [{ type: "notify", title: "Digest {{name}}" }] }, 400);

      // invalid cron values
      await make(o, { name: "bad", trigger: "schedule.interval", cron: "abc", actions: [{ type: "notify", title: "x" }] }, 400);
      await make(o, { name: "bad", trigger: "schedule.interval", cron: "0", actions: [{ type: "notify", title: "x" }] }, 400);
      await make(o, { name: "bad", trigger: "schedule.interval", cron: "-1", actions: [{ type: "notify", title: "x" }] }, 400);

      // meta should list schedule.interval
      const meta = await o.get("/automation/meta");
      expect(meta.triggers.map((t: any) => t.key)).toContain("schedule.interval");
      const schedTrigger = meta.triggers.find((t: any) => t.key === "schedule.interval");
      expect(schedTrigger.actions).toContain("notify");
      expect(schedTrigger.actions).toContain("webhook");

      const flow = await make(o, { name: "Hourly digest", trigger: "schedule.interval", cron: "1", actions: [{ type: "notify", title: "Hourly digest" }] });

      // Initially no runs because nextRunAt is in the future
      await outbox.processAll();
      await outbox.processAll();
      expect(await runs(o, flow.id)).toHaveLength(0);

      // Advance nextRunAt to the past manually to force execution
      await raw.flowDef.update({ where: { id: flow.id }, data: { nextRunAt: new Date(Date.now() - 60_000) } });
      await outbox.processAll(); // creates the PENDING run
      await outbox.processAll(); // executes it
      const histories = await runs(o, flow.id);
      expect(histories.length).toBeGreaterThan(0);
      expect(histories[0].status).toBe("SUCCESS");
      expect((await o.get("/notifications")).items.map((n: any) => n.title)).toContain("Hourly digest");

      // The flow rescheduled itself after running
      const updated = await raw.flowDef.findUnique({ where: { id: flow.id } });
      expect(updated!.nextRunAt!.getTime()).toBeGreaterThan(Date.now());

      // Deactivating stops future runs
      const before = await runs(o, flow.id);
      await o.patch(`/automation/flows/${flow.id}/active`, { isActive: false });
      await outbox.processAll();
      await outbox.processAll();
      const afterDeactivate = await runs(o, flow.id);
      expect(afterDeactivate.length).toBe(before.length); // no new runs after deactivation
    });

    it("scheduled flows cannot use record-only actions (crm_task, desk_ticket, project_task)", async () => {
      const o = await org();
      await make(o, { name: "cron task", trigger: "schedule.interval", cron: "5", actions: [{ type: "crm_task", title: "x" }] }, 400);
      await make(o, { name: "cron ticket", trigger: "schedule.interval", cron: "5", actions: [{ type: "desk_ticket", title: "x" }] }, 400);
      await make(o, { name: "cron project", trigger: "schedule.interval", cron: "5", actions: [{ type: "project_task", title: "x", projectId: "00000000-0000-0000-0000-000000000000" }] }, 400);
    });
  });
});
