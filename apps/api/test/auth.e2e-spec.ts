import { authenticator } from 'otplib';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

describe('Auth (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  it('GET /health reports DB up', async () => {
    const r = await http().get('/health').expect(200);
    expect(r.body).toMatchObject({ status: 'ok', db: 'up' });
  });

  describe('registration', () => {
    it('creates user + org with ORG_ADMIN role and all 14 products', async () => {
      const a = await registerOrg(http);
      const me = await http().get('/auth/me').set(bearer(a.accessToken)).expect(200);
      expect(me.body.roles.map((r: any) => r.key)).toEqual(['ORG_ADMIN']);
      expect(me.body.products).toHaveLength(22); // includes Expense, Recruit, Billing, Commerce, AI, Bookings, Chat and Surveys
      expect(me.body.permissions).toContain('admin.users.manage');
    });
    it('stores an Argon2id hash, never the password', async () => {
      const a = await registerOrg(http);
      const u = await ctx.prisma.user.findUniqueOrThrow({ where: { email: a.email } });
      expect(u.passwordHash).toMatch(/^\$argon2id\$/);
    });
    it('rejects duplicate email (409)', async () => {
      const a = await registerOrg(http);
      await http().post('/auth/register').send({ fullName: 'X Y', email: a.email, password: PW, organizationName: 'Dup Org' }).expect(409);
    });
    it('rejects weak passwords and unknown fields (400)', async () => {
      await http().post('/auth/register').send({ fullName: 'X Y', email: 'weak@test.dev', password: 'short', organizationName: 'Org' }).expect(400);
      await http().post('/auth/register').send({ fullName: 'X Y', email: 'x@test.dev', password: PW, organizationName: 'Org', isSuperAdmin: true }).expect(400);
    });
    it('verifies email with the mailed token, once only', async () => {
      const a = await registerOrg(http);
      const mail = ctx.mail.sent.filter((m) => m.to === a.email).pop()!;
      const token = mail.text.split(': ')[1];
      await http().post('/auth/verify-email').send({ token }).expect(200);
      await http().post('/auth/verify-email').send({ token }).expect(400);
      const me = await http().get('/auth/me').set(bearer(a.accessToken));
      expect(me.body.user.emailVerified).toBe(true);
    });
  });

  it('resends a verification email for unverified users only', async () => {
    const a = await registerOrg(http);
    await http().post('/auth/resend-verification').expect(401);
    const r = await http().post('/auth/resend-verification').set(bearer(a.accessToken)).expect(200);
    expect(r.body.message).toContain('sent');
    const token = ctx.mail.sent.filter((m) => m.to === a.email).pop()!.text.split(': ')[1];
    expect(token).toBeTruthy();
    expect(ctx.mail.sent.filter((m) => m.to === a.email).pop()!.text).toContain('/verify-email?token=');
    await http().post('/auth/verify-email').send({ token }).expect(200);
    const again = await http().post('/auth/resend-verification').set(bearer(a.accessToken)).expect(200);
    expect(again.body.message).toContain('already verified');
  });

  describe('login & sessions', () => {
    it('logs in, rejects wrong password with a generic 401', async () => {
      const a = await registerOrg(http);
      await http().post('/auth/login').send({ email: a.email, password: PW }).expect(200);
      const bad = await http().post('/auth/login').send({ email: a.email, password: 'Wrong-pass-1' }).expect(401);
      const none = await http().post('/auth/login').send({ email: 'nobody@test.dev', password: 'Wrong-pass-1' }).expect(401);
      expect(bad.body.message).toBe(none.body.message);
    });
    it('locks the account after 5 failures', async () => {
      const a = await registerOrg(http);
      for (let i = 0; i < 5; i++) await http().post('/auth/login').send({ email: a.email, password: 'Wrong-pass-1' }).expect(401);
      await http().post('/auth/login').send({ email: a.email, password: PW }).expect(403);
    });
    it('requires a bearer token for protected routes', async () => {
      await http().get('/auth/me').expect(401);
      await http().get('/auth/me').set(bearer('garbage')).expect(401);
    });
    it('logout invalidates the access token immediately', async () => {
      const a = await registerOrg(http);
      await http().post('/auth/logout').set(bearer(a.accessToken)).expect(200);
      await http().get('/auth/me').set(bearer(a.accessToken)).expect(401);
      await http().post('/auth/refresh').send({ refreshToken: a.refreshToken }).expect(401);
    });
    it('rotates refresh tokens and revokes the family on reuse', async () => {
      const a = await registerOrg(http);
      const r1 = await http().post('/auth/refresh').send({ refreshToken: a.refreshToken }).expect(200);
      expect(r1.body.refreshToken).not.toBe(a.refreshToken);
      await http().get('/auth/me').set(bearer(r1.body.accessToken)).expect(200);
      await http().post('/auth/refresh').send({ refreshToken: a.refreshToken }).expect(401); // reuse
      await http().get('/auth/me').set(bearer(r1.body.accessToken)).expect(401);             // family revoked
      await http().post('/auth/refresh').send({ refreshToken: r1.body.refreshToken }).expect(401);
    });
    it('lists and revokes sessions', async () => {
      const a = await registerOrg(http);
      const l = await http().post('/auth/login').send({ email: a.email, password: PW }).expect(200);
      const list = await http().get('/auth/sessions').set(bearer(l.body.accessToken)).expect(200);
      expect(list.body.length).toBeGreaterThanOrEqual(2);
      const other = list.body.find((s: any) => s.id !== undefined);
      await http().delete(`/auth/sessions/${other.id}`).set(bearer(l.body.accessToken)).expect(200);
    });
  });

  describe('password reset', () => {
    it('does not reveal whether the email exists', async () => {
      const r1 = await http().post('/auth/forgot-password').send({ email: 'ghost@test.dev' }).expect(200);
      const a = await registerOrg(http);
      const r2 = await http().post('/auth/forgot-password').send({ email: a.email }).expect(200);
      expect(r1.body).toEqual(r2.body);
    });
    it('resets the password, revokes sessions, token is single-use', async () => {
      const a = await registerOrg(http);
      await http().post('/auth/forgot-password').send({ email: a.email }).expect(200);
      const token = ctx.mail.sent.filter((m) => m.to === a.email && m.subject.includes('Reset')).pop()!.text.split(': ')[1];
      const NEW = 'An0therStrongPw!';
      await http().post('/auth/reset-password').send({ token, password: NEW }).expect(200);
      await http().post('/auth/reset-password').send({ token, password: NEW }).expect(400);
      await http().get('/auth/me').set(bearer(a.accessToken)).expect(401);
      await http().post('/auth/login').send({ email: a.email, password: PW }).expect(401);
      await http().post('/auth/login').send({ email: a.email, password: NEW }).expect(200);
    });
  });

  describe('MFA (TOTP)', () => {
    it('enrolls, then requires a valid code at login', async () => {
      const a = await registerOrg(http);
      const setup = await http().post('/auth/mfa/setup').set(bearer(a.accessToken)).expect(200);
      await http().post('/auth/mfa/enable').set(bearer(a.accessToken)).send({ code: '000000' }).expect(400);
      await http().post('/auth/mfa/enable').set(bearer(a.accessToken)).send({ code: authenticator.generate(setup.body.secret) }).expect(200);
      const u = await ctx.prisma.user.findUniqueOrThrow({ where: { email: a.email } });
      expect(u.mfaSecret).not.toContain(setup.body.secret); // encrypted at rest
      const needs = await http().post('/auth/login').send({ email: a.email, password: PW }).expect(401);
      expect(needs.body.mfaRequired).toBe(true);
      await http().post('/auth/login').send({ email: a.email, password: PW, mfaCode: '000000' }).expect(401);
      await http().post('/auth/login').send({ email: a.email, password: PW, mfaCode: authenticator.generate(setup.body.secret) }).expect(200);
    });
  });

  describe('invitations & RBAC', () => {
    async function invite(admin: any, role: string, products: string[]) {
      const roles = await http().get('/admin/roles').set(bearer(admin.accessToken)).expect(200);
      const roleId = roles.body.find((r: any) => r.key === role).id;
      const email = `${uniq('inv')}@test.dev`;
      await http().post('/admin/invitations').set(bearer(admin.accessToken)).send({ email, roleId, products }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: 'Invited Person', password: PW }).expect(200);
      await http().post('/auth/invitations/accept').send({ token, fullName: 'Invited Person', password: PW }).expect(400);
      const login = await http().post('/auth/login').send({ email, password: PW, organizationId: admin.organizationId }).expect(200);
      return { email, ...login.body };
    }
    it('invited Sales Executive gets only granted products and no admin access', async () => {
      const admin = await registerOrg(http);
      const sales = await invite(admin, 'SALES_EXECUTIVE', ['crm']);
      const me = await http().get('/auth/me').set(bearer(sales.accessToken)).expect(200);
      expect(me.body.products.map((p: any) => p.key)).toEqual(['crm']);
      expect(me.body.permissions).toContain('crm.write');
      await http().get('/admin/users').set(bearer(sales.accessToken)).expect(403);
      await http().post('/admin/invitations').set(bearer(sales.accessToken)).send({}).expect(403);
    });
    it('role changes take effect on the next request', async () => {
      const admin = await registerOrg(http);
      const emp = await invite(admin, 'EMPLOYEE', ['projects']);
      const roles = await http().get('/admin/roles').set(bearer(admin.accessToken));
      const mgr = roles.body.find((r: any) => r.key === 'ORG_ADMIN').id;
      const users = await http().get('/admin/users').set(bearer(admin.accessToken)).expect(200);
      const id = users.body.items.find((u: any) => u.email === emp.email).id;
      await http().get('/admin/audit-logs').set(bearer(emp.accessToken)).expect(403);
      await http().put(`/admin/users/${id}/roles`).set(bearer(admin.accessToken)).send({ roleIds: [mgr] }).expect(200);
      await http().get('/admin/audit-logs').set(bearer(emp.accessToken)).expect(200);
    });
    it('cannot remove or suspend the last Organization Admin', async () => {
      const admin = await registerOrg(http);
      const users = await http().get('/admin/users').set(bearer(admin.accessToken));
      const id = users.body.items[0].id;
      await http().patch(`/admin/users/${id}/status`).set(bearer(admin.accessToken)).send({ status: 'SUSPENDED' }).expect(403);
      const roles = await http().get('/admin/roles').set(bearer(admin.accessToken));
      const emp = roles.body.find((r: any) => r.key === 'EMPLOYEE').id;
      await http().put(`/admin/users/${id}/roles`).set(bearer(admin.accessToken)).send({ roleIds: [emp] }).expect(400);
    });
    it('suspending a user revokes their sessions', async () => {
      const admin = await registerOrg(http);
      const emp = await invite(admin, 'EMPLOYEE', ['projects']);
      const users = await http().get('/admin/users').set(bearer(admin.accessToken));
      const id = users.body.items.find((u: any) => u.email === emp.email).id;
      await http().patch(`/admin/users/${id}/status`).set(bearer(admin.accessToken)).send({ status: 'SUSPENDED' }).expect(200);
      await http().get('/auth/me').set(bearer(emp.accessToken)).expect(401);
    });
    it('custom roles work, and cannot exceed the creator’s own permissions', async () => {
      const admin = await registerOrg(http);
      await http().post('/admin/roles').set(bearer(admin.accessToken)).send({ name: 'Billing Clerk', permissions: ['books.read', 'books.write'] }).expect(201);
      await http().post('/admin/roles').set(bearer(admin.accessToken)).send({ name: 'Bad', permissions: ['not.a.permission'] }).expect(400);
      const hr = await invite(admin, 'HR_MANAGER', ['people']);
      await http().post('/admin/roles').set(bearer(hr.accessToken)).send({ name: 'Escalate', permissions: ['books.admin'] }).expect(403); // lacks admin.roles.manage
    });
  });

  describe('products', () => {
    it('deactivating a product removes it from users and blocks it', async () => {
      const a = await registerOrg(http);
      await http().post('/admin/products/crm/deactivate').set(bearer(a.accessToken)).expect(201);
      const me = await http().get('/auth/me').set(bearer(a.accessToken));
      expect(me.body.products.map((p: any) => p.key)).not.toContain('crm');
      await http().post('/admin/products/crm/activate').set(bearer(a.accessToken)).expect(201);
      const me2 = await http().get('/auth/me').set(bearer(a.accessToken));
      expect(me2.body.products.map((p: any) => p.key)).toContain('crm');
    });
    it('audit log records admin actions', async () => {
      const a = await registerOrg(http);
      await http().post('/admin/products/mail/deactivate').set(bearer(a.accessToken));
      const logs = await http().get('/admin/audit-logs?q=product').set(bearer(a.accessToken)).expect(200);
      expect(logs.body.items[0].action).toBe('product.deactivated');
    });
    it('API keys are shown once and stored hashed', async () => {
      const a = await registerOrg(http);
      const k = await http().post('/admin/api-keys').set(bearer(a.accessToken)).send({ name: 'ci' }).expect(201);
      expect(k.body.key).toMatch(/^gmk_/);
      const list = await http().get('/admin/api-keys').set(bearer(a.accessToken)).expect(200);
      expect(JSON.stringify(list.body)).not.toContain(k.body.key);
      await http().delete(`/admin/api-keys/${k.body.id}`).set(bearer(a.accessToken)).expect(200);
    });
  });

  describe('tenant isolation', () => {
    it('org B cannot see or modify org A data', async () => {
      const A = await registerOrg(http, 'A');
      const B = await registerOrg(http, 'B');
      const aUsers = await http().get('/admin/users').set(bearer(A.accessToken));
      const aUserId = aUsers.body.items[0].id;
      const aRoles = await http().get('/admin/roles').set(bearer(A.accessToken));
      const bUsers = await http().get('/admin/users').set(bearer(B.accessToken));
      expect(bUsers.body.items.map((u: any) => u.email)).not.toContain(A.email);
      expect(bUsers.body.total).toBe(1);
      await http().patch(`/admin/users/${aUserId}/status`).set(bearer(B.accessToken)).send({ status: 'SUSPENDED' }).expect(404);
      await http().put(`/admin/users/${aUserId}/roles`).set(bearer(B.accessToken)).send({ roleIds: [aRoles.body[0].id] }).expect(404);
      const bSelf = bUsers.body.items[0].id;
      await http().put(`/admin/users/${bSelf}/roles`).set(bearer(B.accessToken)).send({ roleIds: [aRoles.body[0].id] }).expect(400); // foreign role
      await http().delete(`/admin/roles/${aRoles.body.find((r: any) => !r.isSystem)?.id ?? aRoles.body[0].id}`).set(bearer(B.accessToken)).expect(404);
      const bLogs = await http().get('/admin/audit-logs').set(bearer(B.accessToken));
      expect(bLogs.body.items.every((l: any) => l.user === B.email || l.user === null)).toBe(true);
    });
    it('switch-org is refused for organizations the user does not belong to', async () => {
      const A = await registerOrg(http, 'A');
      const B = await registerOrg(http, 'B');
      await http().post('/auth/switch-org').set(bearer(A.accessToken)).send({ organizationId: B.organizationId }).expect(403);
    });
    it('a forged token with another org id is rejected', async () => {
      const A = await registerOrg(http, 'A');
      const B = await registerOrg(http, 'B');
      const jwt = require('jsonwebtoken');
      const sid = jwt.decode(A.accessToken).sid;
      const forged = jwt.sign({ sub: jwt.decode(A.accessToken).sub, org: B.organizationId, sid }, process.env.JWT_ACCESS_SECRET!);
      await http().get('/auth/me').set(bearer(forged)).expect(403);
      const unsigned = jwt.sign({ sub: 'x', org: B.organizationId, sid }, 'a-completely-different-secret-value-123456');
      await http().get('/auth/me').set(bearer(unsigned)).expect(401);
    });
  });
});

describe('Refresh token transport (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  it('keeps the refresh token out of responses to the web app and accepts it from the cookie', async () => {
    const http = () => ctx.http();
    const origin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
    const email = `cookie${Date.now()}@example.test`;
    const reg = await http().post('/auth/register').set('Origin', origin).send({ email, password: PW, fullName: 'Cookie User', organizationName: 'Cookie Org' }).expect(201);
    expect(reg.body.accessToken).toBeTruthy();
    expect(reg.body.refreshToken).toBeUndefined();
    const cookie = String(reg.headers['set-cookie']);
    expect(cookie).toMatch(/gm_refresh=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    const again = await http().post('/auth/refresh').set('Origin', origin).set('Cookie', cookie.split(';')[0]).send({}).expect(200);
    expect(again.body.accessToken).toBeTruthy();
    expect(again.body.refreshToken).toBeUndefined();
  });
});
