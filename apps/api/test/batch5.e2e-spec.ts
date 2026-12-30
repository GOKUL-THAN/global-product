import { randomUUID } from 'crypto';
import { NotificationService } from '../src/common/notification.service';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, registerOrg, uniq } from './helpers';

describe('Gap features: merging duplicates, notification preferences, product reviews (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  const client = (token: string) => {
    const call = (method: 'post' | 'get' | 'patch' | 'put', ok: number) => async (url: string, body?: object, code = ok) =>
      (await ctx.http()[method](url).set(bearer(token)).send(body).expect(code)).body;
    return { post: call('post', 201), get: call('get', 200), patch: call('patch', 200), put: call('put', 200) };
  };
  const org = async () => {
    const a = await registerOrg(() => ctx.http()); const c = client(a.accessToken);
    return { ...a, ...c, userId: (await c.get('/auth/me')).user.id as string };
  };

  it('merges a duplicate contact, keeping its deals and its opt-out', async () => {
    const o = await org();
    const keep = await o.post('/crm/contacts', { firstName: 'Asha', lastName: 'Rao', email: 'asha@m.test' });
    const gone = await o.post('/crm/contacts', { firstName: 'A', lastName: 'Rao', email: 'asha@m.test', phone: '9876543210' });
    await ctx.prisma.crmContact.update({ where: { id: gone.id }, data: { marketingOptOut: true } });
    const deal = await o.post('/crm/deals', { name: 'D', contactId: gone.id });
    await (await org()).post('/crm/contacts/merge', { keepId: keep.id, mergeId: gone.id }, 404);
    const merged = await o.post('/crm/contacts/merge', { keepId: keep.id, mergeId: gone.id });
    expect(merged).toMatchObject({ phone: '9876543210', marketingOptOut: true });
    expect((await o.get(`/crm/deals/${deal.id}`)).contactId).toBe(keep.id);
    await o.get(`/crm/contacts/${gone.id}`, undefined, 404);
    await o.post('/crm/contacts/merge', { keepId: keep.id, mergeId: keep.id }, 400);
  });

  it('stops notices from a muted module only', async () => {
    const o = await org();
    await o.put('/notifications/preferences', { muted: ['desk'] });
    await o.put('/notifications/preferences', { muted: ['nonsense'] }, 400);
    const notices = ctx.app.get(NotificationService);
    await notices.notify(o.organizationId, [o.userId], { title: 'desk one', link: '/desk/tickets/1' });
    await notices.notify(o.organizationId, [o.userId], { title: 'crm one', link: '/crm/leads' });
    await notices.notify(o.organizationId, [o.userId], { title: 'no link' });
    const titles = (await o.get('/notifications')).items.map((n: any) => n.title);
    expect(titles).toEqual(expect.arrayContaining(['crm one', 'no link']));
    expect(titles).not.toContain('desk one');
  });

  it('shows a review only after shipping and approval', async () => {
    const o = await org();
    await o.patch('/admin/organization', { gstin: '27AAPFU0939F1ZV' });
    const wh = await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' });
    const mug = await o.post('/inventory/products', { sku: 'MUG', name: 'Mug', sellPaise: 20000, gstRate: 12 });
    await o.post('/inventory/receipts', { warehouseId: wh.id, lines: [{ productId: mug.id, qty: 5, unitCostPaise: 100 }] });
    const slug = uniq('shop');
    await o.put('/commerce/store', { slug, name: 'Shop', warehouseId: wh.id, isOpen: true });
    const listing = await o.post('/commerce/listings', { productId: mug.id });
    const placed = (await ctx.http().post(`/public/shop/${slug}/orders`).send({ requestId: randomUUID(), customerName: 'Ravi Kumar', email: 'ravi@shop.test', phone: '9876543210', address: '12 MG Road, Bengaluru', stateCode: '29', lines: [{ listingId: listing.id, quantity: 1 }] }).expect(200)).body;
    const review = (body: object, code: number) => ctx.http().post(`/public/orders/${placed.token}/reviews`).send({ listingId: listing.id, rating: 4, comment: 'Good', ...body }).expect(code);
    await review({}, 409);
    const [order] = await o.get('/commerce/orders');
    const accepted = await o.post(`/commerce/orders/${order.id}/decision`, { action: 'accept' }, 200);
    await o.post(`/inventory/sales-orders/${accepted.salesOrderId}/fulfil`, { lines: (await o.get(`/inventory/sales-orders/${accepted.salesOrderId}`)).lines.map((l: any) => ({ lineId: l.id, qty: l.qty })) });
    await ctx.app.get(OutboxService).processAll();
    await review({ rating: 6 }, 400);
    await review({ listingId: randomUUID() }, 400);
    await review({}, 200);
    await review({}, 409);
    const shop = async () => (await ctx.http().get(`/public/shop/${slug}`).expect(200)).body.items[0];
    expect((await shop()).reviewCount).toBe(0);
    const [waiting] = await o.get('/commerce/reviews');
    await (await org()).post(`/commerce/reviews/${waiting.id}/decision`, { status: 'APPROVED' }, 404);
    await o.post(`/commerce/reviews/${waiting.id}/decision`, { status: 'APPROVED' }, 200);
    expect(await shop()).toMatchObject({ rating: 4, reviewCount: 1, reviews: [{ author: 'Ravi', comment: 'Good' }] });
  });
});
