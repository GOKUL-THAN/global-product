import http from 'node:http';
import { expect, test } from '@playwright/test';
import { register, status, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);

test('Expense: claim → line → submit → approve → posted to Books → reimbursed', async ({ page }) => {
  await register(page);
  await page.goto('/expense');
  await page.getByRole('button', { name: 'New claim' }).click();
  await page.getByLabel('Title *').fill('Client visit');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: /EXP-00001/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add expense' }).click();
  await page.getByLabel('Description *').fill('Train fare');
  await page.getByLabel(/^Amount \(₹\)/).fill('850.50');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Train fare' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(async () => { await page.reload(); await expect(page.getByText('Posted to Books as an amount owed')).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Record reimbursement' }).click();
  await page.getByLabel('Paid from *').selectOption({ label: '1010 Bank Account' });
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(page.getByRole('heading', { name: /REIMBURSED/ })).toBeVisible();
});

test('Recruit: job → candidate → interview → offer → hire creates the employee', async ({ page }) => {
  await register(page);
  await page.goto('/recruit');
  await page.getByRole('button', { name: 'New job' }).click();
  await page.getByLabel('Job title *').fill('Support engineer');
  await page.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('link', { name: 'Support engineer' }).click();
  await page.getByRole('button', { name: 'Add candidate' }).click();
  await page.getByLabel('Full name *').fill('Meera Nair');
  await page.getByLabel('Email *').fill(`${uniq('cand')}@example.test`);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Add to job' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('link', { name: 'Meera Nair' }).click();
  await page.getByRole('button', { name: 'Move to interview' }).click();
  await page.getByRole('button', { name: 'Move to offer' }).click();
  await page.getByLabel('Offered monthly salary (₹)').fill('45000');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Hire', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Hire' }).click();
  await expect(page.getByRole('heading', { name: /HIRED/ })).toBeVisible();
  await page.getByRole('link', { name: 'See the employee record in People' }).click();
  await expect(page.getByRole('cell', { name: 'Meera Nair' })).toBeVisible();
});

test('Forms: build → publish → visitor submits → lead appears in CRM', async ({ page, browser }) => {
  await register(page);
  await page.goto('/forms');
  await page.getByRole('button', { name: 'New form' }).click();
  await page.getByLabel('Form name *').fill('Enquiry');
  await page.getByLabel('Create a CRM lead from each submission').check();
  await page.getByRole('button', { name: 'Create form' }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  const link = await page.getByRole('link', { name: /\/f\// }).getAttribute('href');

  const guest = await (await browser.newContext()).newPage(); // no login
  await guest.goto(link!);
  await guest.getByLabel('Name *').fill('Kiran Rao');
  await guest.getByLabel('Email *').fill('kiran@example.test');
  await guest.getByRole('button', { name: 'Submit' }).click();
  await expect(status(guest)).toContainText('received');

  await expect(async () => { await page.goto('/crm/leads'); await expect(page.getByRole('link', { name: /Kiran Rao/ })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 30_000 });
});

test('Payroll components and launcher links', async ({ page }) => {
  await register(page);
  await page.goto('/people/payroll/components');
  await page.getByRole('button', { name: 'Add component' }).click();
  await page.getByLabel('Code (e.g. BASIC) *').fill('BASIC');
  await page.getByLabel('Name *').fill('Basic pay');
  await page.getByLabel(/^Value \(₹ or %/).fill('50');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('cell', { name: '50%' })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('link', { name: 'Global Recruit' })).toBeVisible();
  await expect(page.getByText('not built yet')).toHaveCount(0); // every product has a module
  await page.getByRole('link', { name: 'Global Recruit' }).click();
  await expect(page).toHaveURL(/\/recruit$/);
});

test('Flow: build a flow → create a lead → the flow runs and creates its task', async ({ page }) => {
  await register(page);
  await page.goto('/automation');
  await page.getByRole('button', { name: 'New flow' }).click();
  await page.getByLabel('Flow name *').fill('Follow up new leads');
  await page.getByLabel('When *').selectOption({ label: 'A lead is created' });
  await page.getByLabel('Action 1', { exact: true }).selectOption({ label: 'Create a CRM follow-up task' });
  await page.getByLabel('Action 1 title').fill('Call {{name}}');
  await page.getByRole('button', { name: 'Save flow' }).click();
  await expect(page.getByRole('heading', { name: /Follow up new leads/ })).toBeVisible();
  const flowUrl = page.url();

  await page.goto('/crm/leads');
  await page.getByRole('button', { name: /New lead|Create lead|Add lead/ }).click();
  await page.getByLabel('First name *').fill('Devi');
  await page.getByLabel('Last name *').fill('Menon');
  await page.getByRole('button', { name: /^(Save|Create)$/ }).click();

  await expect(async () => { await page.goto(flowUrl); await expect(page.getByRole('cell', { name: 'CRM task created' })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 30_000 });
  await page.goto('/crm/activities');
  await expect(page.getByText('Call Devi Menon')).toBeVisible();
});

test('Billing: customer → plan → subscription → run billing → issued invoice', async ({ page }) => {
  await register(page);
  await page.goto('/admin/organization');
  await page.getByLabel('GSTIN', { exact: true }).fill('27AAPFU0939F1ZV');
  await page.getByRole('button', { name: /Save/ }).click();
  await page.goto('/books/customers');
  await page.getByRole('button', { name: /New customer|Add customer/ }).click();
  await page.getByLabel('Name *').fill('Zenith Ltd');
  await page.getByRole('button', { name: /^(Save|Create|Add)$/ }).click();
  await expect(page.getByRole('cell', { name: 'Zenith Ltd' })).toBeVisible();

  await page.goto('/billing/plans');
  await page.getByRole('button', { name: 'New plan' }).click();
  await page.getByLabel('Code *').fill('PRO');
  await page.getByLabel('Name *').fill('Pro plan');
  await page.getByLabel('Price before GST (₹) *').fill('1000');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('cell', { name: 'Pro plan' })).toBeVisible();

  await page.goto('/billing');
  await page.getByRole('button', { name: 'New subscription' }).click();
  await page.getByLabel('Customer (from Books) *').selectOption({ label: 'Zenith Ltd' });
  await page.getByLabel('Plan *').selectOption({ index: 0 });
  await page.getByLabel('Invoices *').selectOption({ label: 'Issue automatically' });
  await page.getByRole('button', { name: 'Subscribe' }).click();
  await page.getByRole('button', { name: 'Run billing now' }).click();
  await expect(status(page)).toContainText('1 invoice(s) raised');
  await page.getByRole('link', { name: 'SUB-00001' }).click();
  await expect(page.getByRole('link', { name: /INV-00001 · SENT/ })).toBeVisible();
});

test('Commerce: list a product → open the shop → visitor orders → accept → sales order', async ({ page, browser }) => {
  await register(page);
  const slug = uniq('shop').toLowerCase();
  const dlg = page.getByRole('dialog');
  await page.goto('/inventory/warehouses');
  await page.getByRole('button', { name: 'New warehouse' }).click();
  await dlg.getByLabel(/^Code/).fill('MAIN'); await dlg.getByLabel(/^Name/).fill('Main');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'MAIN', exact: true })).toBeVisible();
  await page.goto('/inventory/products');
  await page.getByRole('button', { name: 'New product' }).click();
  await dlg.getByLabel(/^SKU/).fill('MUG'); await dlg.getByLabel(/^Name/).fill('Coffee mug'); await dlg.getByLabel(/^Selling price/).fill('200');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Coffee mug', exact: true })).toBeVisible();
  // The shop refuses orders beyond stock, so there has to be some.
  await page.goto('/inventory/stock');
  await page.getByRole('button', { name: 'Receive stock' }).click();
  // Required dropdowns have no blank entry, so the only choice is the first one.
  await dlg.getByLabel(/^Warehouse/).selectOption({ index: 0 });
  await dlg.getByLabel(/^Product/).selectOption({ index: 0 });
  await dlg.getByLabel(/^Quantity/).fill('10');
  await dlg.getByRole('button', { name: 'Receive' }).click();
  await expect(status(page)).toContainText('Stock received');

  await page.goto('/commerce');
  await page.getByRole('button', { name: 'Set up store' }).click();
  await dlg.getByLabel('Store name *').fill('Mug Shop');
  await dlg.getByLabel(/^Web address/).fill(slug);
  await dlg.getByLabel('Ships from *').selectOption({ label: 'Main' });
  await dlg.getByLabel('Status *').selectOption({ label: 'Open to the public' });
  await dlg.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'List a product' }).click();
  await dlg.getByLabel('Inventory product *').selectOption({ label: 'MUG Coffee mug' });
  await dlg.getByRole('button', { name: 'List' }).click();
  await expect(page.getByRole('cell', { name: 'Coffee mug', exact: true })).toBeVisible();

  const guest = await (await browser.newContext()).newPage(); // no login
  await guest.goto(`/shop/${slug}`);
  await guest.getByLabel('Quantity of Coffee mug').fill('2');
  await guest.getByLabel('Full name').fill('Ravi Kumar');
  await guest.getByLabel('Email', { exact: true }).fill('ravi@example.test');
  await guest.getByLabel('Phone').fill('9876543210');
  await guest.getByLabel('Delivery address').fill('12 MG Road, Bengaluru');
  await guest.getByLabel('State').selectOption({ label: 'Karnataka' });
  await guest.getByRole('button', { name: 'Place order' }).click();
  await expect(status(guest)).toContainText('WEB-00001');
  await guest.getByRole('link', { name: 'Track your order' }).click();
  await expect(status(guest)).toContainText('Received');

  await page.goto('/commerce/orders');
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(status(page)).toContainText('SO-00001');
  await guest.reload();
  await expect(status(guest)).toContainText('Accepted');
});

test('Creator: build an app → table with a formula → add, edit and search records', async ({ page }) => {
  await register(page);
  const dlg = page.getByRole('dialog');
  await page.goto('/creator');
  await page.getByRole('button', { name: 'New app' }).click();
  await dlg.getByLabel('Name *').fill('Office assets');
  await dlg.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('link', { name: /Office assets/ }).click();

  await page.getByRole('button', { name: 'New table' }).click();
  await dlg.getByLabel('Table name').fill('Items');
  await dlg.getByLabel('Field 1 name').fill('Item');
  for (const [n, name, type] of [[2, 'Qty', 'Number'], [3, 'Price', 'Number'], [4, 'Total', 'Formula']] as const) {
    await dlg.getByRole('button', { name: 'Add field' }).click();
    await dlg.getByLabel(`Field ${n} name`).fill(name);
    await dlg.getByLabel(`Field ${n} type`).selectOption({ label: type });
  }
  await dlg.getByLabel('Field 4 formula').fill('qty * price');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('columnheader', { name: 'Total' })).toBeVisible();

  await page.getByRole('button', { name: 'New record' }).click();
  await dlg.getByLabel('Item', { exact: true }).fill('Chair');
  await dlg.getByLabel('Qty', { exact: true }).fill('3');
  await dlg.getByLabel('Price', { exact: true }).fill('250');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: '750', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await dlg.getByLabel('Qty', { exact: true }).fill('4');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: '1000', exact: true })).toBeVisible();

  await page.getByLabel('Search records').fill('sofa');
  await expect(page.getByText('No records yet')).toBeVisible();

  await page.getByRole('button', { name: 'Share' }).click();
  await dlg.getByLabel('Everyone with Creator').selectOption({ label: 'Can view' });
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
});

test('GMT AI: propose a lead → confirm → it exists (Claude replaced by a local stand-in)', async ({ page }) => {
  // The API under test points at this server (see scripts/e2e.mjs), so the real SDK request path is exercised.
  const requests: { headers: http.IncomingHttpHeaders; body: any }[] = [];
  const replies = [
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'toolu_1', name: 'create_lead', input: { firstName: 'Meera', lastName: 'Iyer' } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Meera Iyer is now a lead.' }] },
  ];
  const fake = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      requests.push({ headers: req.headers, body: JSON.parse(raw) });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', usage: { input_tokens: 1, output_tokens: 1 }, ...replies.shift() }));
    });
  });
  await new Promise<void>((ok) => fake.listen(4199, '127.0.0.1', ok));
  try {
    await register(page);
    await page.goto('/ai');
    await page.getByLabel('Message').fill('Add Meera Iyer as a lead');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Create a CRM lead for Meera Iyer')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByText('Meera Iyer is now a lead.')).toBeVisible();
    await page.goto('/crm/leads');
    await expect(page.getByRole('cell', { name: /Meera/ }).first()).toBeVisible();
    expect(requests).toHaveLength(2);
    expect(requests[0].headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
    expect(requests[0].body).toMatchObject({ model: 'claude-opus-5-6', fallbacks: 'default', thinking: { type: 'adaptive' }, output_config: { effort: 'medium' } });
  } finally {
    fake.close();
  }
});

// In this file because it needs the same stand-in port as the test above, and tests in one file never overlap.
test('AI instructions: versions are kept, an old one can be restored, and the model receives the current one', async ({ page }) => {
  const systems: string[] = [];
  const fake = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      systems.push(JSON.stringify(JSON.parse(raw).system));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn', content: [{ type: 'text', text: 'Good morning.' }] }));
    });
  });
  await new Promise<void>((ok) => fake.listen(4199, '127.0.0.1', ok));
  try {
    await register(page);
    await page.goto('/ai/instructions');
    const box = page.getByLabel('Instructions'), save = page.getByRole('button', { name: 'Save new version' });
    await expect(save).toBeDisabled();
    for (const [i, text] of ['Always answer in short sentences', 'Mention our Pune office'].entries()) {
      await box.fill(text);
      await save.click();
      await expect(page.getByRole('row').nth(1)).toContainText(text);
      await expect(page.getByRole('cell', { name: String(i + 1), exact: true })).toBeVisible();
    }
    await page.getByRole('row').filter({ hasText: 'short sentences' }).getByRole('button', { name: 'Use again' }).click();
    await expect(page.getByRole('cell', { name: '3', exact: true })).toBeVisible();
    await expect(box).toHaveValue('Always answer in short sentences');
    await page.goto('/ai');
    await page.getByLabel('Message').fill('Hello');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('Good morning.')).toBeVisible();
    expect(systems[0]).toContain('Always answer in short sentences');
    expect(systems[0]).not.toContain('Pune office');
  } finally {
    fake.close();
  }
});

test('Mail: draft → send to yourself → read, reply, trash; outside addresses refused without a mail server', async ({ page }) => {
  await register(page);
  const dlg = page.getByRole('dialog');
  await page.goto('/mail');
  await page.getByRole('button', { name: 'Compose' }).click();
  await dlg.getByLabel(/^To \(/).fill('client@elsewhere.test');
  await dlg.getByLabel('Subject').fill('Note to self');
  await dlg.getByLabel('Body').fill('Remember the milk');
  await dlg.getByRole('button', { name: 'Send' }).click();
  await expect(dlg.getByRole('alert')).toContainText('No mail server is configured');
  await dlg.getByRole('button', { name: 'Save Draft' }).click();
  await expect(status(page)).toContainText('Draft saved');

  await page.getByRole('button', { name: 'Drafts', exact: true }).click();
  await page.getByText('Note to self').click();
  const mine = (await dlg.locator('option').nth(1).textContent())!.match(/\((.+)\)/)![1];
  await dlg.getByLabel(/^To \(/).fill(mine!);
  await dlg.getByRole('button', { name: 'Send' }).click();
  await expect(status(page)).toContainText('Message sent');

  await page.getByRole('button', { name: /^Inbox/ }).click();
  await page.getByText('Note to self', { exact: true }).first().click();
  await expect(page.getByText('Remember the milk')).toBeVisible();
  await page.getByRole('button', { name: 'Reply' }).click();
  await expect(dlg.getByLabel('Subject')).toHaveValue('Re: Note to self');
  await dlg.getByRole('button', { name: 'Send' }).click();
  await expect(status(page)).toContainText('Message sent');
  await page.getByRole('button', { name: /^Inbox/ }).click();
  await page.getByText('Re: Note to self', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Move to Trash' }).click();
  await page.getByRole('button', { name: 'Trash', exact: true }).click();
  await expect(page.getByText('Re: Note to self', { exact: true })).toBeVisible();
});

test('Platform: Ctrl K search, dark mode persists, menu on a phone screen, party edit', async ({ page }) => {
  await register(page);
  const dlg = page.getByRole('dialog');
  await page.goto('/books/customers');
  await page.getByRole('button', { name: 'New customer' }).click();
  await dlg.getByLabel('Name *').fill('Zephyr Traders');
  await dlg.getByLabel('Phone').fill('9876543210');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await dlg.getByLabel('Phone').fill('');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: '9876543210' })).toHaveCount(0);

  await page.goto('/crm/leads');
  await page.getByRole('button', { name: 'New lead' }).click();
  await dlg.getByLabel(/^First name/).fill('Quentin');
  await dlg.getByLabel(/^Last name/).fill('Search');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: /Quentin/ }).first()).toBeVisible();

  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Dark mode' })).toBeVisible(); // the shell has loaded
  await page.keyboard.press('Control+k');
  const search = page.getByRole('dialog', { name: 'Global search' });
  await search.getByRole('searchbox').fill('Quentin');
  await expect(search.getByRole('button', { name: /Quentin Search/ })).toBeVisible();
  await search.getByRole('searchbox').press('Enter'); // keyboard only
  await expect(page).toHaveURL(/\/crm\/leads\//);

  await page.getByRole('button', { name: 'Dark mode' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);

  await page.setViewportSize({ width: 390, height: 780 });
  await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('Procurement: request low stock → approve → create the purchase order', async ({ page }) => {
  await register(page);
  const dlg = page.getByRole('dialog');
  await page.goto('/inventory/warehouses');
  await page.getByRole('button', { name: 'New warehouse' }).click();
  await dlg.getByLabel(/^Code/).fill('MAIN'); await dlg.getByLabel(/^Name/).fill('Main');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'MAIN', exact: true })).toBeVisible();
  await page.goto('/inventory/products');
  await page.getByRole('button', { name: 'New product' }).click();
  await dlg.getByLabel(/^SKU/).fill('MUG'); await dlg.getByLabel(/^Name/).fill('Coffee mug');
  await dlg.getByLabel(/^Reorder level/).fill('5'); await dlg.getByLabel(/^Reorder quantity/).fill('20');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Coffee mug', exact: true })).toBeVisible();
  await page.goto('/inventory/partners');
  await page.getByRole('button', { name: 'New partner' }).click();
  await dlg.getByLabel(/^Type/).selectOption('SUPPLIER');
  await dlg.getByLabel(/^Name/).fill('Potter & Co');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toHaveCount(0);

  await page.goto('/inventory/requests');
  await page.getByRole('button', { name: 'Request low stock' }).click();
  await dlg.getByLabel(/^Deliver to/).selectOption({ label: 'MAIN – Main' });
  await dlg.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByRole('cell', { name: 'PR-00001' })).toBeVisible();
  await page.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('button', { name: 'Create order' }).click();
  await dlg.getByLabel(/^Supplier/).selectOption({ label: 'Potter & Co' });
  await dlg.getByRole('button', { name: 'Create draft order' }).click();
  await page.getByRole('link', { name: 'View order' }).click();
  await expect(page.getByRole('heading', { name: /DRAFT/ })).toBeVisible();
});
