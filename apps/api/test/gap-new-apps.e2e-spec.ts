import { bearer, createApp, registerOrg } from './helpers';

describe('Gap: Bookings, Chat, Surveys (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  async function setup() {
    const a = await registerOrg(() => ctx.http());
    const call = (m: 'get' | 'post' | 'patch', ok: number) => async (url: string, body?: object, code = ok) =>
      { const r = await ctx.http()[m](url).set(bearer(a.accessToken)).send(body); if (r.status !== code) throw new Error(`${url} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
    const get = call('get', 200), post = call('post', 201);
    const me = (await get('/auth/me')).user.id as string;
    return { ...a, get, post, me };
  }

  it('books a free slot once', async () => {
    const o = await setup();
    const s = await o.post('/bookings/services', { name: 'Demo', durationMinutes: 30, staffIds: [o.me], weekdays: [0, 1, 2, 3, 4, 5, 6], startMinute: 540, endMinute: 600, utcOffsetMinutes: 330 });
    const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const free = await ctx.http().get(`/public/bookings/${s.publicToken}/slots?date=${date}`).expect(200);
    expect(free.body.slots).toEqual([`${date}T03:30:00.000Z`, `${date}T04:00:00.000Z`]);
    const body = { startAt: free.body.slots[0], name: 'Meera', email: 'meera@x.test' };
    await ctx.http().post(`/public/bookings/${s.publicToken}`).send(body).expect(200);
    await ctx.http().post(`/public/bookings/${s.publicToken}`).send(body).expect(409);
    expect(await o.get('/bookings')).toHaveLength(1);
  });

  it('sends channel messages and keeps another organization out', async () => {
    const o = await setup(), other = await setup();
    const c = await o.post('/chat/channels', { name: 'general' });
    await o.post(`/chat/channels/${c.id}/messages`, { body: 'hello' });
    expect((await o.get(`/chat/channels/${c.id}/messages`)).map((m: any) => m.body)).toEqual(['hello']);
    await other.get(`/chat/channels/${c.id}/messages`, undefined, 404);
    await o.post('/chat/channels', { name: 'general' }, 409);
  });

  it('collects survey answers and scores them', async () => {
    const o = await setup();
    const s = await o.post('/surveys', { title: 'Feedback', questions: [{ key: 'score', label: 'Recommend?', type: 'nps', required: true }, { key: 'why', label: 'Why', type: 'text' }] });
    await ctx.http().get(`/public/surveys/${s.publicToken}`).expect(404);
    await o.post(`/surveys/${s.id}/status`, { status: 'OPEN' }, 200);
    for (const score of [10, 9, 3]) await ctx.http().post(`/public/surveys/${s.publicToken}`).send({ answers: { score } }).expect(200);
    await ctx.http().post(`/public/surveys/${s.publicToken}`).send({ answers: { score: 11 } }).expect(400);
    const r = await o.get(`/surveys/${s.id}/results`);
    expect(r).toMatchObject({ responses: 3, questions: [{ score: 33 }, { answered: 0 }] });
  });
});
