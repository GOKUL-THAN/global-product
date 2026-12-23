import * as net from 'net';
import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);

describe('Mail (e2e)', () => {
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
  // A minimal SMTP server, so the real SMTP client is exercised. Addresses starting "reject" are refused.
  const wire: { rcpt: string[]; data: string }[] = []; let server: net.Server; let refuse = true;
  beforeAll(async () => {
    server = net.createServer((s) => {
      let buf = "", data: string | null = null, rcpt: string[] = [];
      s.write("220 test\r\n");
      s.on("data", (d) => {
        buf += d;
        let i: number;
        while ((i = buf.indexOf("\r\n")) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (data !== null) { if (line === ".") { wire.push({ rcpt, data }); data = null; rcpt = []; s.write("250 ok\r\n"); } else data += line + "\n"; continue; }
          if (/^RCPT/i.test(line)) { if (refuse && /<reject/i.test(line)) s.write("550 no such user\r\n"); else { rcpt.push(line.slice(line.indexOf("<") + 1, line.indexOf(">"))); s.write("250 ok\r\n"); } }
          else if (/^DATA/i.test(line)) { data = ""; s.write("354 go\r\n"); }
          else if (/^QUIT/i.test(line)) s.end("221 bye\r\n");
          else s.write("250 ok\r\n");
        }
      });
    });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  });
  afterAll(() => { server.close(); });
  const smtpOn = () => Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: String((server.address() as net.AddressInfo).port), MAIL_FROM: "no-reply@gmt.test" });
  const smtpOff = () => { delete process.env.SMTP_HOST; delete process.env.MAIL_FROM; };
  afterEach(smtpOff);

  const del = (c: C, url: string, code = 200) => http().delete(url).set(bearer(c.token)).expect(code).then((r) => r.body);
  const email = async (c: C) => (await raw.user.findUniqueOrThrow({ where: { id: c.id } })).email;
  async function setup() {
    const o = await org();
    o.id = (await o.get("/auth/me")).user.id;
    const emp = await member(o, "EMPLOYEE", ["mail"]);
    const third = await member(o, "EMPLOYEE", ["mail"]);
    return { o, emp, third, to: await email(emp), cc: await email(third) };
  }
  const inbox = async (c: C) => (await c.get("/mail/messages?folder=INBOX")).items;

  it("delivers inside the organization, keeps Bcc private and each mailbox to its owner", async () => {
    const { o, emp, third, to, cc } = await setup();
    const sent = await o.post("/mail/send", { to: [to.toUpperCase()], bcc: [cc], subject: "Plan", body: "See you Monday" });
    expect(sent).toMatchObject({ delivered: 2, external: 0, failed: [] });
    const [got] = await inbox(emp);
    expect(got).toMatchObject({ subject: "Plan", isRead: false });
    const open = await emp.get(`/mail/messages/${got.id}`);
    expect(open.body).toBe("See you Monday");
    expect(JSON.stringify(open)).not.toContain(cc);
    expect(open.bcc).toBeUndefined();
    expect((await inbox(emp))[0].isRead).toBe(true);
    expect(await inbox(third)).toHaveLength(1);
    expect((await o.get(`/mail/messages/${sent.id}`)).bcc).toEqual([cc]);
    // not even an administrator can open someone else's copy
    await http().get(`/mail/messages/${got.id}`).set(bearer(o.token)).expect(404);
    const other = await org();
    await http().get(`/mail/messages/${got.id}`).set(bearer(other.token)).expect(404);
    // another organization's user is "outside", never delivered internally
    await other.post("/mail/send", { to: [to], subject: "x", body: "y" }, 400);
    expect(await inbox(emp)).toHaveLength(1);

    await emp.post("/mail/send", { to: [await email(o)], subject: "Re: Plan", body: "OK", replyToId: got.id });
    const threads = await raw.mailMessage.findMany({ where: { organizationId: o.orgId }, select: { threadId: true } });
    expect(new Set(threads.map((x) => x.threadId)).size).toBe(1);

    // trash, then delete; the sender keeps their copy
    expect(await del(emp, `/mail/messages/${got.id}`)).toEqual({ deleted: false });
    expect(await inbox(emp)).toHaveLength(0);
    expect(await del(emp, `/mail/messages/${got.id}`)).toEqual({ deleted: true });
    expect((await o.get(`/mail/messages/${sent.id}`)).subject).toBe("Plan");
  });

  it("keeps drafts editable until sent, and sends nothing when an address cannot be reached", async () => {
    const { o, emp, to } = await setup();
    const draft = await o.post("/mail/drafts", { subject: "Later", body: "" });
    await http().put(`/mail/drafts/${draft.id}`).set(bearer(o.token)).send({ to: [to, "client@elsewhere.test"], subject: "Later", body: "Now" }).expect(200);
    await o.post(`/mail/drafts/${draft.id}/send`, { to: [to, "client@elsewhere.test"], subject: "Later", body: "Now" }, 400);
    expect(await inbox(emp)).toHaveLength(0);
    expect((await o.get("/mail/messages?folder=DRAFTS")).total).toBe(1);
    const send = () => http().post(`/mail/drafts/${draft.id}/send`).set(bearer(o.token)).send({ to: [to], subject: "Later", body: "Now" });
    const both = await Promise.all([send(), send()]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await inbox(emp)).toHaveLength(1);
    await http().put(`/mail/drafts/${draft.id}`).set(bearer(o.token)).send({ subject: "changed", body: "x" }).expect(409);
    for (const bad of [{ subject: "x", body: "y" }, { to: ["not-an-address"], subject: "x", body: "y" }, { to: [to], subject: "", body: "" }]) await o.post("/mail/send", bad, 400);
  });

  it("sends outside over SMTP, records refusals, and retries only those", async () => {
    const { o } = await setup();
    smtpOn();
    const msg = { to: ["client@elsewhere.test", "reject@elsewhere.test"], bcc: ["quiet@elsewhere.test"], subject: "Quote", body: "Attached below" };
    await o.post("/mail/send", msg, 400); // sender's address is not verified yet
    await raw.user.update({ where: { id: o.id }, data: { emailVerifiedAt: new Date() } });
    const sent = await o.post("/mail/send", msg);
    expect(sent).toMatchObject({ external: 2, failed: ["reject@elsewhere.test"] });
    expect(wire.map((w) => w.rcpt.join())).toEqual(["client@elsewhere.test", "quiet@elsewhere.test"]);
    expect(wire[0].data).toContain("Reply-To: " + (await email(o)));
    expect(wire[0].data).toContain("<no-reply@gmt.test>");
    expect(wire[0].data).not.toContain("quiet@");
    const view = await o.get(`/mail/messages/${sent.id}`);
    expect(view.deliveries.map((d: any) => d.status).sort()).toEqual(["FAILED", "SENT", "SENT"]);
    refuse = false;
    expect(await o.post(`/mail/messages/${sent.id}/retry`, {}, 200)).toEqual({ external: 1, failed: [] });
    expect(wire).toHaveLength(3);
  });
});
