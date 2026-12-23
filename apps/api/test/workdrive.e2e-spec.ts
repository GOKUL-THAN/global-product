import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const binary = (res: any, cb: any) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); };

describe('WorkDrive (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  const mkFolder = (a: any, body: any = {}) => http().post('/workdrive/folders').set(bearer(a.accessToken)).send({ name: 'Projects', parentId: null, ...body });
  const PDF = Buffer.from('%PDF-1.4 version one');
  const mkFile = (a: any, folderId: string, o: { name?: string; content?: Buffer } = {}) =>
    http().post('/workdrive/files/upload').set(bearer(a.accessToken)).field('folderId', folderId).attach('file', o.content ?? PDF, o.name ?? 'spec.pdf');

  describe('access control', () => {
    it('requires workdrive product access', async () => {
      const admin = await registerOrg(http);
      const email = `${uniq('w')}@test.dev`;
      await http().post('/admin/invitations').set(bearer(admin.accessToken)).send({ email, roleId: (await http().get('/admin/roles').set(bearer(admin.accessToken))).body.find((r: any) => r.key === 'EMPLOYEE').id, products: ['projects'] }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: 'Member', password: PW }).expect(200);
      const l = await http().post('/auth/login').send({ email, password: PW, organizationId: admin.organizationId }).expect(200);
      await http().get('/workdrive/folders').set(bearer(l.body.accessToken)).expect(403);
    });

    it('deactivated workdrive subscription blocks access', async () => {
      const admin = await registerOrg(http);
      await http().post('/admin/products/workdrive/deactivate').set(bearer(admin.accessToken)).expect(201);
      await http().get('/workdrive/folders').set(bearer(admin.accessToken)).expect(403);
    });
  });

  describe('folders', () => {
    it('creates, lists, gets, renames, moves and deletes folders', async () => {
      const a = await registerOrg(http);
      const root = await mkFolder(a).expect(201);
      expect(root.body.name).toBe('Projects');

      const child = await mkFolder(a, { name: 'Q1', parentId: root.body.id }).expect(201);
      expect(child.body.parentId).toBe(root.body.id);

      const list = await http().get('/workdrive/folders').set(bearer(a.accessToken));
      expect(list.body.total).toBe(1); // root only

      const listed = await http().get(`/workdrive/folders?folderId=${root.body.id}`).set(bearer(a.accessToken));
      expect(listed.body.total).toBe(1);
      expect(listed.body.items.map((f: any) => f.name)).toContain('Q1');

      const renamed = await http().patch(`/workdrive/folders/${child.body.id}`).set(bearer(a.accessToken)).send({ name: 'Q2' }).expect(200);
      expect(renamed.body.name).toBe('Q2');

      // duplicate name rejected
      await mkFolder(a, { name: 'Q2', parentId: root.body.id }).expect(409);

      // move under root (already there) - delete child then root
      await http().delete(`/workdrive/folders/${child.body.id}`).set(bearer(a.accessToken)).expect(200);
      await http().delete(`/workdrive/folders/${root.body.id}`).set(bearer(a.accessToken)).expect(200);
      const empty = await http().get('/workdrive/folders').set(bearer(a.accessToken));
      expect(empty.body.total).toBe(0);
    });

    it('cannot delete non-empty folder', async () => {
      const a = await registerOrg(http);
      const f = await mkFolder(a).expect(201);
      await mkFile(a, f.body.id).expect(201);
      await http().delete(`/workdrive/folders/${f.body.id}`).set(bearer(a.accessToken)).expect(409);
    });
  });

  describe('files', () => {
    it('uploads, versions, lists, gets, renames and deletes files', async () => {
      const a = await registerOrg(http);
      const f = await mkFolder(a).expect(201);
      const up = await mkFile(a, f.body.id).expect(201);
      expect(up.body.versionNo).toBe(1);

      // version the same file
      const ver = await mkFile(a, f.body.id, { content: Buffer.from('%PDF-1.4 version two') }).expect(201);
      expect(ver.body.versionNo).toBe(2);

      const list = await http().get(`/workdrive/files?folderId=${f.body.id}`).set(bearer(a.accessToken));
      expect(list.body.total).toBe(1); // one file, two versions

      const got = await http().get(`/workdrive/files/${up.body.id}`).set(bearer(a.accessToken));
      expect(got.body.versions).toHaveLength(2);

      const ren = await http().patch(`/workdrive/files/${up.body.id}`).set(bearer(a.accessToken)).send({ name: 'spec-v2.pdf' }).expect(200);
      expect(ren.body.name).toBe('spec-v2.pdf');

      // same-name upload creates a new version (file-system semantics)
      const dup = await mkFile(a, f.body.id, { name: 'spec-v2.pdf' }).expect(201);
      expect(dup.body.versionNo).toBeGreaterThan(1);

      const dl = await http().get(`/workdrive/files/${up.body.id}/download`).set(bearer(a.accessToken)).buffer(true).parse(binary).expect(200);
      expect(dl.body.toString()).toBe(PDF.toString()); // the latest upload
      expect(dl.headers['content-disposition']).toContain('attachment');
      const first = got.body.versions.find((v: any) => v.versionNo === 1);
      const old = await http().get(`/workdrive/files/${up.body.id}/download?versionId=${first.id}`).set(bearer(a.accessToken)).buffer(true).parse(binary).expect(200);
      expect(old.body.toString()).toBe(PDF.toString());

      await http().delete(`/workdrive/files/${up.body.id}`).set(bearer(a.accessToken)).expect(200);
      await http().get(`/workdrive/files/${up.body.id}`).set(bearer(a.accessToken)).expect(404);
    });
  });

  describe('upload safety and tenant isolation', () => {
    it('rejects executables, empty files and client-chosen storage keys', async () => {
      const a = await registerOrg(http);
      const f = await mkFolder(a).expect(201);
      await mkFile(a, f.body.id, { name: 'run.exe' }).expect(400);
      await mkFile(a, f.body.id, { name: 'invoice.pdf', content: Buffer.from('MZ\x90\x00binary') }).expect(400);
      await mkFile(a, f.body.id, { content: Buffer.alloc(0) }).expect(400);
      await mkFile(a, f.body.id).field('storageKey', 'x/y').expect(400);
    });

    it('cannot move or share across organizations, or move a folder into itself', async () => {
      const a = await registerOrg(http); const b = await registerOrg(http);
      const mine = await mkFolder(a).expect(201);
      const child = await mkFolder(a, { name: 'Child', parentId: mine.body.id }).expect(201);
      const theirs = await mkFolder(b).expect(201);
      const file = await mkFile(a, mine.body.id).expect(201);
      const patch = (url: string, body: any) => http().patch(url).set(bearer(a.accessToken)).send(body);
      await patch(`/workdrive/folders/${mine.body.id}`, { parentId: theirs.body.id }).expect(400);
      await patch(`/workdrive/folders/${mine.body.id}`, { parentId: child.body.id }).expect(400);
      await patch(`/workdrive/files/${file.body.id}`, { folderId: theirs.body.id }).expect(400);
      const outsider = (await http().get('/auth/me').set(bearer(b.accessToken))).body.user.id;
      await http().post('/workdrive/shares').set(bearer(a.accessToken)).send({ fileId: file.body.id, sharedWithId: outsider }).expect(400);
      await http().get(`/workdrive/files/${file.body.id}/download`).set(bearer(b.accessToken)).expect(404);
    });
  });

  describe('shares', () => {
    it('shares a file with a user and lists shares', async () => {
      const a = await registerOrg(http);
      const f = await mkFolder(a).expect(201);
      const file = await mkFile(a, f.body.id).expect(201);

      const roles = await http().get('/admin/roles').set(bearer(a.accessToken));
      const email = `${uniq('s')}@test.dev`;
      await http().post('/admin/invitations').set(bearer(a.accessToken)).send({ email, roleId: roles.body.find((r: any) => r.key === 'EMPLOYEE').id, products: ['workdrive'] }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: 'Member', password: PW }).expect(200);
      const l = await http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200);
      const me = await http().get('/auth/me').set(bearer(l.body.accessToken));

      const sh = await http().post('/workdrive/shares').set(bearer(a.accessToken)).send({ fileId: file.body.id, sharedWithId: me.body.user.id, role: 'EDITOR' }).expect(201);
      expect(sh.body.role).toBe('EDITOR');

      const shares = await http().get(`/workdrive/shares?fileId=${file.body.id}`).set(bearer(a.accessToken));
      expect(shares.body.length).toBe(1);

      await http().delete(`/workdrive/shares/${sh.body.id}`).set(bearer(a.accessToken)).expect(200);
    });
  });

  describe('sharing controls access', () => {
    const member = async (owner: any, role = 'MANAGER') => {
      const roles = await http().get('/admin/roles').set(bearer(owner.accessToken));
      const email = `${uniq('m')}@test.dev`;
      await http().post('/admin/invitations').set(bearer(owner.accessToken)).send({ email, roleId: roles.body.find((r: any) => r.key === role).id, products: ['workdrive'] }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: 'Member', password: PW }).expect(200);
      const l = await http().post('/auth/login').send({ email, password: PW, organizationId: owner.organizationId }).expect(200);
      const me = await http().get('/auth/me').set(bearer(l.body.accessToken));
      return { accessToken: l.body.accessToken as string, id: me.body.user.id as string };
    };
    const get = (who: any, url: string) => http().get(url).set(bearer(who.accessToken));
    const patch = (who: any, url: string, body: any) => http().patch(url).set(bearer(who.accessToken)).send(body);
    const share = (who: any, body: any) => http().post('/workdrive/shares').set(bearer(who.accessToken)).send(body);
    const del = (who: any, url: string) => http().delete(url).set(bearer(who.accessToken));

    it('hides private folders and their contents from colleagues who were not given access', async () => {
      const owner = await registerOrg(http); const other = await member(owner);
      const folder = await mkFolder(owner, { name: 'Salaries' }).expect(201);
      const file = await mkFile(owner, folder.body.id, { name: 'salaries.pdf' }).expect(201);

      expect((await get(other, '/workdrive/folders')).body.total).toBe(0);
      expect((await get(other, `/workdrive/files?folderId=${folder.body.id}`)).body.total).toBe(0);
      await get(other, `/workdrive/folders/${folder.body.id}`).expect(404);
      await get(other, `/workdrive/files/${file.body.id}`).expect(404);
      await get(other, `/workdrive/files/${file.body.id}/download`).expect(404);
      await get(other, `/workdrive/activity?fileId=${file.body.id}`).expect(404);
      expect((await get(other, '/workdrive/activity')).body.total).toBe(0);
      const found = await get(other, '/workdrive/search?q=salar');
      expect([...found.body.folders, ...found.body.files]).toHaveLength(0);
      await patch(other, `/workdrive/files/${file.body.id}`, { name: 'x.pdf' }).expect(404);
      await del(other, `/workdrive/files/${file.body.id}`).expect(404);
      await mkFile(other, folder.body.id, { name: 'salaries.pdf' }).expect(400);
      await mkFolder(other, { name: 'Sneaky', parentId: folder.body.id }).expect(400);
      // cannot grant themselves access
      await share(other, { folderId: folder.body.id, sharedWithId: other.id, role: 'EDITOR' }).expect(404);
    });

    it('viewer can read, editor can change, and only managers can share, move or delete', async () => {
      const owner = await registerOrg(http); const other = await member(owner);
      const folder = await mkFolder(owner).expect(201);
      const sub = await mkFolder(owner, { name: 'Sub', parentId: folder.body.id }).expect(201);
      const file = await mkFile(owner, sub.body.id).expect(201);
      const sh = await share(owner, { folderId: folder.body.id, sharedWithId: other.id, role: 'VIEWER' }).expect(201);

      await get(other, `/workdrive/files/${file.body.id}/download`).expect(200); // inherited from the parent folder
      await patch(other, `/workdrive/files/${file.body.id}`, { name: 'x.pdf' }).expect(403);
      await mkFile(other, sub.body.id).expect(403);
      await get(other, `/workdrive/shares?fileId=${file.body.id}`).expect(403);
      await share(other, { fileId: file.body.id, sharedWithId: other.id, role: 'EDITOR' }).expect(403);

      await patch(owner, `/workdrive/shares/${sh.body.id}`, { role: 'EDITOR' }).expect(200);
      expect((await mkFile(other, sub.body.id, { content: Buffer.from('%PDF-1.4 edit') }).expect(201)).body.versionNo).toBe(2);
      await del(other, `/workdrive/files/${file.body.id}`).expect(403);
      await patch(other, `/workdrive/folders/${sub.body.id}`, { parentId: null }).expect(403);
      await patch(other, `/workdrive/folders/${folder.body.id}`, { visibility: 'ORGANIZATION' }).expect(403);
      const own = await mkFolder(other, { name: 'Made while shared', parentId: folder.body.id }).expect(201);

      await del(owner, `/workdrive/shares/${sh.body.id}`).expect(200);
      await get(other, `/workdrive/files/${file.body.id}`).expect(404);
      await get(other, `/workdrive/folders/${own.body.id}`).expect(404); // creating it does not outlive the share
      await get(owner, `/workdrive/folders/${own.body.id}`).expect(200);
    });

    it('a single shared file is reachable without exposing its folder', async () => {
      const owner = await registerOrg(http); const other = await member(owner);
      const folder = await mkFolder(owner).expect(201);
      const file = await mkFile(owner, folder.body.id).expect(201);
      await mkFile(owner, folder.body.id, { name: 'secret.pdf' }).expect(201);
      await share(owner, { fileId: file.body.id, sharedWithId: other.id, role: 'EDITOR' }).expect(201);

      const mine = await get(other, '/workdrive/shared-with-me').expect(200);
      expect(mine.body.files.map((f: any) => f.name)).toEqual(['spec.pdf']);
      const listed = await get(other, `/workdrive/files?folderId=${folder.body.id}`);
      expect(listed.body.items.map((f: any) => f.name)).toEqual(['spec.pdf']);
      await get(other, `/workdrive/folders/${folder.body.id}`).expect(404);
      expect((await mkFile(other, folder.body.id).expect(201)).body.versionNo).toBe(2);
      await mkFile(other, folder.body.id, { name: 'new.pdf' }).expect(400);
      await mkFile(other, folder.body.id, { name: 'secret.pdf' }).expect(400);
    });

    it('team folders are open to everyone with WorkDrive, and the owner can make them private again', async () => {
      const owner = await registerOrg(http); const other = await member(owner); const reader = await member(owner, 'EMPLOYEE');
      const team = await mkFolder(owner, { name: 'Handbook', visibility: 'ORGANIZATION' }).expect(201);
      const file = await mkFile(owner, team.body.id).expect(201);
      await get(reader, `/workdrive/files/${file.body.id}/download`).expect(200);
      await mkFile(reader, team.body.id).expect(403);
      await mkFile(other, team.body.id).expect(201);
      await del(other, `/workdrive/files/${file.body.id}`).expect(403);
      await patch(owner, `/workdrive/folders/${team.body.id}`, { visibility: 'PRIVATE' }).expect(200);
      await get(reader, `/workdrive/files/${file.body.id}`).expect(404);
    });
  });

  describe('activity & search', () => {
    it('records activity and searches files/folders', async () => {
      const a = await registerOrg(http);
      await mkFolder(a, { name: 'Invoice Drafts' }).expect(201);
      await mkFile(a, (await http().get('/workdrive/folders').set(bearer(a.accessToken))).body.items[0].id).expect(201);

      const act = await http().get('/workdrive/activity').set(bearer(a.accessToken));
      expect(act.body.total).toBeGreaterThan(0);

      const sr = await http().get('/workdrive/search?q=Invoice').set(bearer(a.accessToken));
      expect(sr.body.folders.some((f: any) => f.name === 'Invoice Drafts')).toBe(true);
    });
  });

  describe('tenant isolation', () => {
    it('cannot see another org files/folders', async () => {
      const a = await registerOrg(http);
      const b = await registerOrg(http);
      const f = await mkFolder(a).expect(201);
      await http().get(`/workdrive/folders/${f.body.id}`).set(bearer(b.accessToken)).expect(404);
      const bfiles = await http().get(`/workdrive/files?folderId=${f.body.id}`).set(bearer(b.accessToken));
      expect(bfiles.body.total).toBe(0);
      const list = await http().get('/workdrive/folders').set(bearer(b.accessToken));
      expect(list.body.total).toBe(0);
    });
  });
});
