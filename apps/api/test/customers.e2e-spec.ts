import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

describe('Customer identity (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();
  const NOID = '00000000-0000-4000-8000-000000000000';

  async function org() {
    const a = await registerOrg(http);
    const orgId = a.organizationId;
    const as = (t: string) => ({
      post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(t)).send(body).expect(code)).body,
      put: async (url: string, body: any = {}, code = 200) => (await http().put(url).set(bearer(t)).send(body).expect(code)).body,
      get: async (url: string, code = 200) => (await http().get(url).set(bearer(t)).expect(code)).body,
      text: async (url: string) => (await http().get(url).set(bearer(t)).expect(200)).text,
    });
    const owner = as(a.accessToken);
    const person = async (permissions: string[], products: string[]) => {
      const roleId = (await owner.post('/admin/roles', { name: uniq('Role'), permissions })).id;
      const email = `${uniq('c')}@test.dev`;
      await owner.post('/admin/invitations', { email, roleId, products });
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: uniq('P '), password: PW }).expect(200);
      const t = (await http().post('/auth/login').send({ email, password: PW, organizationId: orgId }).expect(200)).body.accessToken as string;
      const id = (await as(t).get('/auth/me')).user.id as string;
      return { ...as(t), tok: t, id };
    };
    const db = ctx.prisma;
    const account = (name: string, extra: any = {}) => db.crmAccount.create({ data: { organizationId: orgId, name, ...extra } });
    const contact = (firstName: string, extra: any = {}) => db.crmContact.create({ data: { organizationId: orgId, firstName, lastName: 'Kumar', ...extra } });
    const party = (name: string, extra: any = {}) => db.booksParty.create({ data: { organizationId: orgId, kind: 'CUSTOMER', name, ...extra } });
    const partner = (name: string, extra: any = {}) => db.invPartner.create({ data: { organizationId: orgId, kind: 'CUSTOMER', name, ...extra } });
    const invoice = (customerId: string, totalPaise: bigint) => db.booksInvoice.create({ data: { organizationId: orgId, customerId, number: uniq('INV-'), status: 'SENT', issueDate: new Date(), dueDate: new Date(), placeOfSupply: '27', totalPaise } });
    const ticket = (requesterEmail: string, subject = 'Help') => db.deskTicket.create({ data: { organizationId: orgId, code: uniq('TKT-'), subject, requesterName: 'Ravi Kumar', requesterEmail } });
    const idOf = async (type: string, id: string) => (await owner.get(`/customers/by-record?type=${type}&id=${encodeURIComponent(id)}`)).id as string;
    return { owner, orgId, person, account, contact, party, partner, invoice, ticket, idOf };
  }

  it('shows one customer across products, with contacts and integration-created records rolled together', async () => {
    const o = await org();
    const acc = await o.account('Acme Traders');
    const con = await o.contact('Ravi', { accountId: acc.id, email: 'Ravi@acme.test' });
    const party = await o.party('Acme Traders Pvt Ltd');
    await ctx.prisma.integrationLink.create({ data: { organizationId: o.orgId, key: `crm.account:${acc.id}`, entityType: 'BooksParty', entityId: party.id } });
    await o.invoice(party.id, 118000n);
    await o.ticket('ravi@acme.test', 'Printer broken');
    await o.party('A vendor only', { kind: 'VENDOR' });
    const list = await o.owner.get('/customers');
    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({ name: 'Acme Traders', email: 'Ravi@acme.test' });
    expect(list.items[0].products.sort()).toEqual(['books', 'crm', 'desk']);
    const page = await o.owner.get(`/customers/${list.items[0].id}`);
    expect(page.sections.crm.records.map((r: any) => r.key).sort()).toEqual([acc.id, con.id].sort());
    expect(page.sections.books).toMatchObject({ total: 1, outstandingPaise: '118000' });
    expect(page.sections.desk.items[0].title).toContain('Printer broken');
    expect(page.sections.inventory).toBeUndefined();
    expect(await o.idOf('CRM_CONTACT', con.id)).toBe(page.id);
    // reading again changes nothing
    expect((await o.owner.get('/customers')).total).toBe(1);
    expect(await ctx.prisma.customer.count({ where: { organizationId: o.orgId } })).toBe(1);
  });

  it('creates customers for people known only from a ticket, searches, sorts, pages and exports', async () => {
    const o = await org();
    await o.account('Zed Works'); await o.account('=Alpha'); await o.ticket('walkin@x.test');
    const list = await o.owner.get('/customers?pageSize=2');
    expect(list.total).toBe(3);
    expect(list.items.map((i: any) => i.name)).toEqual(['=Alpha', 'Ravi Kumar']);
    expect((await o.owner.get('/customers?pageSize=2&page=9')).total).toBe(3);
    expect((await o.owner.get('/customers?q=walkin')).items.map((i: any) => i.products)).toEqual([['desk']]);
    expect((await o.owner.get('/customers?q=%25')).total).toBe(0);
    const csv = await o.owner.text('/customers/export');
    expect(csv).toContain("'=Alpha"); expect(csv).toContain('walkin@x.test');
    await o.owner.get('/customers?sort=passwordHash', 400);
    await o.owner.get('/customers?page=0', 400);
    await o.owner.get('/customers/by-record?type=NOPE&id=1', 400);
    await o.owner.get('/customers/not-a-uuid', 400);
  });

  it('suggests matches, merges, and undoes the merge exactly', async () => {
    const o = await org();
    const acc = await o.account('Blue Sky', { phone: '+91 98765-43210' });
    const party = await o.party('Blue Sky Retail', { phone: '9876543210', email: 'pay@bluesky.test' });
    const partner = await o.partner('Totally different', { email: 'PAY@bluesky.test' });
    const s = await o.owner.get('/customers/suggestions');
    expect(s.total).toBe(2);
    expect(s.items.map((i: any) => i.reasons)).toEqual([['EMAIL'], ['PHONE']]);
    const a = await o.idOf('CRM_ACCOUNT', acc.id), b = await o.idOf('BOOKS_PARTY', party.id), c = await o.idOf('INV_PARTNER', partner.id);
    const links = async () => (await ctx.prisma.customerLink.findMany({ where: { organizationId: o.orgId }, orderBy: { sourceKey: 'asc' } })).map((l) => `${l.sourceKey}>${l.customerId}`);
    const before = await links();
    await o.owner.post('/customers/merge', { survivorId: a, mergedId: a }, 400);
    await o.owner.post('/customers/merge', { survivorId: a, mergedId: NOID }, 404);
    await o.owner.post('/customers/merge', { survivorId: 'x', mergedId: b }, 400);
    const first = await o.owner.post('/customers/merge', { survivorId: b, mergedId: c });
    const second = await o.owner.post('/customers/merge', { survivorId: a, mergedId: b });
    const merged = await o.owner.get(`/customers/${c}`); // an old id follows the merges
    expect(merged.id).toBe(a);
    expect(Object.keys(merged.sections).sort()).toEqual(['books', 'crm', 'inventory']);
    expect((await o.owner.get('/customers')).total).toBe(1);
    await o.owner.post('/customers/merge', { survivorId: a, mergedId: b }, 404); // already merged
    await o.owner.post(`/customers/merges/${first.mergeId}/undo`, {}, 400); // the newer merge must be undone first
    await o.owner.post(`/customers/merges/${second.mergeId}/undo`, {}, 200);
    await o.owner.post(`/customers/merges/${second.mergeId}/undo`, {}, 400);
    await o.owner.post(`/customers/merges/${first.mergeId}/undo`, {}, 200);
    expect(await links()).toEqual(before);
    expect((await o.owner.get('/customers')).total).toBe(3);
  });

  it('keeps a dismissed pair out of the suggestions', async () => {
    const o = await org();
    await o.party('Same Name Co'); await o.partner('same name co.');
    const s = await o.owner.get('/customers/suggestions');
    expect(s.items[0].reasons).toEqual(['NAME']);
    const pair = { survivorId: s.items[0].a.id, mergedId: s.items[0].b.id };
    await o.owner.post('/customers/suggestions/dismiss', pair, 200);
    await o.owner.post('/customers/suggestions/dismiss', pair, 200);
    expect((await o.owner.get('/customers/suggestions')).total).toBe(0);
  });

  it('links a record to a customer and splits it off again', async () => {
    const o = await org();
    const acc = await o.account('Delta'); const party = await o.party('Delta Books');
    const a = await o.idOf('CRM_ACCOUNT', acc.id);
    await o.owner.post(`/customers/${a}/unlink`, { type: 'CRM_ACCOUNT', key: acc.id }, 400); // its only record
    await o.owner.post(`/customers/${a}/links`, { type: 'BOOKS_PARTY', key: NOID }, 404);
    await o.owner.post(`/customers/${a}/links`, { type: 'BOOKS_PARTY', key: party.id }, 200);
    expect((await o.owner.get('/customers')).total).toBe(1);
    await o.owner.post(`/customers/${a}/links`, { type: 'BOOKS_PARTY', key: party.id }, 400);
    const split = await o.owner.post(`/customers/${a}/unlink`, { type: 'BOOKS_PARTY', key: party.id }, 200);
    expect(split.id).not.toBe(a);
    expect((await o.owner.get('/customers')).total).toBe(2);
    expect(await ctx.prisma.auditLog.count({ where: { organizationId: o.orgId, action: { in: ['customers.link', 'customers.unlink'] } } })).toBe(2);
  });

  it('shows each viewer only what their products, permissions and record ownership allow', async () => {
    const o = await org();
    const books = await o.person(['books.read', 'books.write'], ['books']);
    const sales = await o.person(['crm.read', 'crm.write'], ['crm']);
    const none = await o.person(['projects.read'], ['projects']);
    const noProduct = await o.person(['crm.read'], ['projects']);
    const acc = await o.account('Secret Name', { ownerId: sales.id });
    const hidden = await o.account('Other Owner Co');
    const party = await o.party('Public Books Name');
    await o.invoice(party.id, 5000n);
    const a = await o.idOf('CRM_ACCOUNT', acc.id), b = await o.idOf('BOOKS_PARTY', party.id);
    await o.owner.post('/customers/merge', { survivorId: a, mergedId: b });
    const h = await o.idOf('CRM_ACCOUNT', hidden.id);

    await none.get('/customers', 403); await noProduct.get('/customers', 403);
    const seen = await books.get(`/customers/${a}`);
    expect(seen.name).toBe('Public Books Name');
    expect(Object.keys(seen.sections)).toEqual(['books']);
    expect(JSON.stringify(seen)).not.toContain('Secret Name');
    expect(seen.canManage).toBe(false); expect(seen.merges).toEqual([]);
    expect((await books.get('/customers?q=Secret')).total).toBe(0);
    expect(await books.text('/customers/export')).not.toContain('Secret');
    await books.get(`/customers/${h}`, 404);
    await books.get(`/customers/by-record?type=CRM_ACCOUNT&id=${acc.id}`, 404);
    expect((await sales.get(`/customers/${a}`)).sections.books).toBeUndefined();
    // missing write access on one side
    await sales.post('/customers/merge', { survivorId: a, mergedId: h }, 403);
    await books.post('/customers/merge', { survivorId: a, mergedId: h }, 404);

    await o.owner.put('/crm/settings', { privateRecords: true });
    expect((await sales.get('/customers')).items.map((i: any) => i.name)).toEqual(['Secret Name']);
    await sales.get(`/customers/${h}`, 404);
  });

  it('never lets another organization read or change customers', async () => {
    const o = await org(); const other = await org();
    const acc = await o.account('Ours', { phone: '9000000001' }); const party = await o.party('Ours Too', { phone: '9000000001' });
    const a = await o.idOf('CRM_ACCOUNT', acc.id), b = await o.idOf('BOOKS_PARTY', party.id);
    const m = await o.owner.post('/customers/merge', { survivorId: a, mergedId: b });
    expect((await other.owner.get('/customers')).total).toBe(0);
    expect((await other.owner.get('/customers/suggestions')).total).toBe(0);
    expect(await other.owner.text('/customers/export')).not.toContain('Ours');
    await other.owner.get(`/customers/${a}`, 404);
    await other.owner.get(`/customers/by-record?type=CRM_ACCOUNT&id=${acc.id}`, 404);
    await other.owner.post('/customers/merge', { survivorId: a, mergedId: b }, 404);
    await other.owner.post('/customers/suggestions/dismiss', { survivorId: a, mergedId: b }, 404);
    await other.owner.post(`/customers/merges/${m.mergeId}/undo`, {}, 404);
    await other.owner.post(`/customers/${a}/links`, { type: 'CRM_ACCOUNT', key: acc.id }, 404);
    await other.owner.post(`/customers/${a}/unlink`, { type: 'CRM_ACCOUNT', key: acc.id }, 404);
    const theirs = await other.account('Theirs');
    const t = await other.idOf('CRM_ACCOUNT', theirs.id);
    await other.owner.post(`/customers/${t}/links`, { type: 'CRM_ACCOUNT', key: acc.id }, 404);
    await http().get('/customers').expect(401);
  });
});
