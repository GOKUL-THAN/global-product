import { bearer, createApp, registerOrg } from './helpers';

describe('CRM custom field rules (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  async function org() {
    const token = (await registerOrg(() => ctx.http())).accessToken;
    const send = async (method: 'get' | 'post' | 'patch' | 'delete', url: string, code: number, body?: object) => {
      const req = ctx.http()[method](url).set(bearer(token));
      return (await (body ? req.send(body) : req).expect(code)).body;
    };
    return {
      field: (b: object, code = 201) => send('post', '/crm/custom-fields', code, { entity: 'lead', ...b }),
      drop: (id: string, code = 200) => send('delete', `/crm/custom-fields/${id}`, code),
      lead: (custom: object | undefined, code = 201) => send('post', '/crm/leads', code, { firstName: 'Asha', lastName: 'Rao', custom }),
      edit: (id: string, custom: object, code = 200) => send('patch', `/crm/leads/${id}`, code, { custom }),
      get: (id: string) => send('get', `/crm/leads/${id}`, 200),
    };
  }

  it('saves choices, applies defaults and enforces conditional requirements', async () => {
    const o = await org();
    await o.field({ key: 'tier', label: 'Tier', type: 'SELECT', options: ['Gold', 'Silver'], defaultValue: 'Silver' });
    await o.field({ key: 'manager', label: 'Manager', type: 'TEXT', required: true, showWhen: { key: 'tier', equals: 'Gold' } });
    await o.field({ key: 'needs', label: 'Needs', type: 'MULTISELECT', options: ['Books', 'CRM'] });
    await o.field({ key: 'bad', label: 'Bad', type: 'SELECT' }, 400);
    await o.field({ key: 'worse', label: 'Worse', type: 'TEXT', showWhen: { key: 'missing', equals: 'x' } }, 400);

    const plain = await o.lead(undefined);
    expect((await o.get(plain.id)).custom).toEqual({ tier: 'Silver' });
    await o.lead({ tier: 'Gold' }, 400);
    await o.lead({ tier: 'Bronze' }, 400);
    const gold = await o.lead({ tier: 'Gold', manager: 'Dev', needs: ['CRM', 'Books'] });
    expect((await o.get(gold.id)).custom).toEqual({ tier: 'Gold', manager: 'Dev', needs: ['CRM', 'Books'] });
  });

  it('keeps stored values when their field is deleted, and protects fields others depend on', async () => {
    const o = await org();
    const tier = await o.field({ key: 'tier', label: 'Tier', type: 'SELECT', options: ['Gold'] });
    const note = await o.field({ key: 'note', label: 'Note', type: 'TEXT', showWhen: { key: 'tier', equals: 'Gold' } });
    const old = await o.field({ key: 'legacy', label: 'Legacy', type: 'TEXT' });
    const lead = await o.lead({ tier: 'Gold', note: 'n', legacy: 'keep me' });
    await o.drop(tier.id, 409);
    await o.drop(old.id);
    await o.edit(lead.id, { tier: 'Gold', note: 'changed' });
    expect((await o.get(lead.id)).custom).toEqual({ tier: 'Gold', note: 'changed', legacy: 'keep me' });
    await o.drop(note.id);
    await o.drop(tier.id);
  });
});
