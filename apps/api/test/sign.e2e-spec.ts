import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const PDF = Buffer.from('%PDF-1.4 agreement text');
const binary = (res: any, cb: any) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); };
const typed = { name: 'Asha Rao', signatureType: 'TYPED', signatureData: 'Asha Rao', consent: true };

describe('Sign (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  type Org = { accessToken: string; organizationId: string; email: string };
  const mkDoc = (a: Org, content = PDF) => http().post('/sign/documents').set(bearer(a.accessToken)).field('title', 'NDA').attach('file', content, 'nda.pdf');
  const send = (a: Org, documentId: string, emails: string[], extra: object = {}) =>
    http().post('/sign/requests').set(bearer(a.accessToken)).send({ documentId, title: `Sign ${uniq('')}`, signers: emails.map((email) => ({ email })), ...extra });
  const linkFor = (email: string) => {
    const m = [...ctx.mail.sent].reverse().find((x) => x.to === email && x.subject.startsWith('Signature requested'));
    return m?.text.split('token=')[1];
  };
  const email = () => `${uniq('signer')}@test.dev`;
  const view = (a: Org, id: string) => http().get(`/sign/requests/${id}`).set(bearer(a.accessToken)).expect(200);

  async function open(emails = [email()]) {
    const a = await registerOrg(http);
    const doc = await mkDoc(a).expect(201);
    const req = await send(a, doc.body.id, emails).expect(201);
    return { a, docId: doc.body.id as string, reqId: req.body.id as string, emails };
  }

  it('signs in order, completes, keeps an audit trail and verifies the document', async () => {
    const [first, second] = [email(), email()];
    const { a, docId, reqId } = await open([first, second]);
    expect(linkFor(second)).toBeUndefined(); // not their turn yet

    const t1 = linkFor(first)!;
    const seen = await http().get(`/sign/public/${t1}`).expect(200);
    expect(seen.body).toMatchObject({ document: 'NDA', email: first, canSign: true });
    const file = await http().get(`/sign/public/${t1}/file`).buffer(true).parse(binary).expect(200);
    expect(file.body.equals(PDF)).toBe(true);
    await http().post(`/sign/public/${t1}/sign`).send(typed).expect(200);

    const t2 = linkFor(second)!;
    const done = await http().post(`/sign/public/${t2}/sign`).send({ ...typed, name: 'Second' }).expect(200);
    expect(done.body.completed).toBe(true);

    const r = (await view(a, reqId)).body;
    expect(r.status).toBe('COMPLETED');
    expect(r.document.status).toBe('SIGNED');
    expect(r.signatures.map((s: any) => s.status)).toEqual(['SIGNED', 'SIGNED']);
    expect(JSON.stringify(r)).not.toContain('tokenHash');
    expect(r.events.map((e: any) => e.action)).toEqual(['SENT', 'VIEWED', 'SIGNED', 'SENT', 'SIGNED', 'COMPLETED']);

    const verify = (content: Buffer) => http().post(`/sign/documents/${docId}/verify`).set(bearer(a.accessToken)).attach('file', content, 'x.pdf').expect(200);
    expect((await verify(PDF)).body).toMatchObject({ matches: true, signed: true });
    expect((await verify(Buffer.from('%PDF-1.4 altered'))).body.matches).toBe(false);

    // a signed document is frozen
    await http().post(`/sign/documents/${docId}/version`).set(bearer(a.accessToken)).attach('file', PDF, 'n.pdf').expect(409);
    await http().delete(`/sign/documents/${docId}`).set(bearer(a.accessToken)).expect(409);
    await send(a, docId, [email()]).expect(409);
  });

  it('cannot be signed by the sender, without consent, twice, or with forged input', async () => {
    const { a, docId, reqId, emails } = await open();
    const sigId = (await view(a, reqId)).body.signatures[0].id;
    await http().post(`/sign/signatures/${sigId}/sign`).set(bearer(a.accessToken)).send({}).expect(404); // no such route: staff cannot sign for others
    await http().post('/sign/documents').set(bearer(a.accessToken)).field('title', 'x').field('status', 'SIGNED').attach('file', PDF, 'n.pdf').expect(400);
    await mkDoc(a, Buffer.from('just text')).expect(400);
    const t = linkFor(emails[0])!;
    await http().post(`/sign/public/${t}/sign`).send({ ...typed, consent: false }).expect(400);
    await http().post(`/sign/public/${t}/sign`).send({ ...typed, signatureType: 'DRAWN', signatureData: 'data:text/html,x' }).expect(400);
    await http().get(`/sign/public/${'A'.repeat(43)}`).expect(404);
    await http().post(`/sign/documents/${docId}/version`).set(bearer(a.accessToken)).attach('file', PDF, 'n.pdf').expect(409); // open request
    const both = await Promise.all([1, 2].map(() => http().post(`/sign/public/${t}/sign`).send(typed)));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('decline, cancel, remind and expiry', async () => {
    const declined = await open();
    await http().post(`/sign/public/${linkFor(declined.emails[0])}/decline`).send({ reason: 'Wrong terms' }).expect(200);
    expect((await view(declined.a, declined.reqId)).body.status).toBe('DECLINED');
    expect(ctx.mail.sent.some((m) => m.to === declined.a.email && m.text.includes('Wrong terms'))).toBe(true);

    const c = await open();
    const old = linkFor(c.emails[0])!;
    await http().post(`/sign/requests/${c.reqId}/remind`).set(bearer(c.a.accessToken)).expect(201);
    const fresh = linkFor(c.emails[0])!;
    expect(fresh).not.toBe(old);
    await http().get(`/sign/public/${old}`).expect(404);
    await http().post(`/sign/requests/${c.reqId}/cancel`).set(bearer(c.a.accessToken)).expect(201);
    await http().get(`/sign/public/${fresh}`).expect(404);
    await http().post(`/sign/public/${fresh}/sign`).send(typed).expect(404);
    await send(c.a, c.docId, [email()]).expect(201); // may be sent again

    const x = await open();
    await ctx.prisma.signSignatureRequest.update({ where: { id: x.reqId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const t = linkFor(x.emails[0])!;
    expect((await http().get(`/sign/public/${t}`).expect(200)).body).toMatchObject({ requestStatus: 'EXPIRED', canSign: false });
    await http().post(`/sign/public/${t}/sign`).send(typed).expect(409);
  });

  it('isolates tenants and enforces permissions', async () => {
    const { a, docId, reqId } = await open();
    const b = await registerOrg(http);
    await http().get(`/sign/documents/${docId}`).set(bearer(b.accessToken)).expect(404);
    await http().get(`/sign/documents/${docId}/file`).set(bearer(b.accessToken)).expect(404);
    await http().get(`/sign/requests/${reqId}`).set(bearer(b.accessToken)).expect(404);
    await send(b, docId, [email()]).expect(404);

    const member = email();
    const roles = (await http().get('/admin/roles').set(bearer(a.accessToken))).body;
    await http().post('/admin/invitations').set(bearer(a.accessToken)).send({ email: member, roleId: roles.find((r: any) => r.key === 'EMPLOYEE').id, products: ['sign'] }).expect(201);
    const token = ctx.mail.sent.filter((m) => m.to === member).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: 'Member', password: PW }).expect(200);
    const l = await http().post('/auth/login').send({ email: member, password: PW, organizationId: a.organizationId }).expect(200);
    await http().get('/sign/documents').set(bearer(l.body.accessToken)).expect(403);
  });

  it('creates documents from templates and protects used templates', async () => {
    const a = await registerOrg(http);
    const t = await http().post('/sign/templates').set(bearer(a.accessToken)).field('name', 'Offer').attach('file', PDF, 'offer.pdf').expect(201);
    const doc = await http().post('/sign/documents').set(bearer(a.accessToken)).field('title', 'Offer for Asha').field('templateId', t.body.id).expect(201);
    const got = await http().get(`/sign/documents/${doc.body.id}/file`).set(bearer(a.accessToken)).buffer(true).parse(binary).expect(200);
    expect(got.body.equals(PDF)).toBe(true);
    await http().delete(`/sign/templates/${t.body.id}`).set(bearer(a.accessToken)).expect(409);
    expect((await http().get('/sign/summary').set(bearer(a.accessToken))).body.documents).toBe(1);
  });

  it('keeps the audit trail and signatures immutable in the database', async () => {
    const { reqId, emails } = await open();
    await http().post(`/sign/public/${linkFor(emails[0])}/sign`).send(typed).expect(200);
    await expect(ctx.prisma.signSignatureEvent.deleteMany({ where: { requestId: reqId } })).rejects.toThrow(/append-only/);
    await expect(ctx.prisma.signSignature.updateMany({ where: { requestId: reqId }, data: { signatoryName: 'Forged' } })).rejects.toThrow(/cannot be changed/);
  });
});
