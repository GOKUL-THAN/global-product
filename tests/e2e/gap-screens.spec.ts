import { readFileSync } from 'fs';
import { expect, Page, test } from '@playwright/test';
import { alert, API, mailbox, PW, register, status, uniq } from './helpers';

/** Sets up records through the API as the signed-in person; the screens under test are then clicked. */
async function client(page: Page) {
  const token = await page.evaluate(() => sessionStorage.getItem('gm_access'));
  return async (method: 'post' | 'get' | 'patch' | 'put', url: string, data?: object) => {
    const r = await page.request[method](`${API}${url}`, { headers: { Authorization: `Bearer ${token}` }, data });
    expect(r.ok(), `${method} ${url} → ${r.status()} ${await r.text()}`).toBeTruthy();
    return r.json();
  };
}
const row = (page: Page, text: string | RegExp) => page.getByRole('row').filter({ hasText: text });
const save = (page: Page, label = 'Save') => page.getByRole('dialog').getByRole('button', { name: label, exact: true }).click();

test('CRM: find and merge duplicates, competitor on a deal', async ({ page }) => {
  await register(page); const api = await client(page);
  await api('post', '/crm/leads', { firstName: 'Asha', lastName: 'Rao', email: 'asha@dup.test' });
  await api('post', '/crm/leads', { firstName: 'Ashu', lastName: 'Rao', email: 'asha@dup.test', phone: '9876543210' });
  await api('post', '/crm/contacts', { firstName: 'Kim', lastName: 'Lee', email: 'kim@dup.test' });
  await api('post', '/crm/contacts', { firstName: 'Kimmy', lastName: 'Lee', email: 'kim@dup.test' });
  page.on('dialog', (d) => d.accept());
  for (const [path, name, gone] of [['/crm/leads', 'Asha Rao', 'Ashu Rao'], ['/crm/contacts', 'Kim Lee', 'Kimmy Lee']]) {
    await page.goto(path);
    await expect(row(page, gone)).toBeVisible();
    await page.getByRole('button', { name: 'Find duplicates' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('listitem').filter({ hasText: name }).last().getByRole('button', { name: 'Keep this one' }).click();
    await expect(dlg).toContainText('share an email or phone');
    await page.reload();
    await expect(row(page, name)).toBeVisible();
    await expect(row(page, gone)).toHaveCount(0);
  }
  const deal = await api('post', '/crm/deals', { name: 'Big deal' });
  await page.goto(`/crm/deals/${deal.id}`);
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('dialog').getByLabel('Competitor').fill('Rival Ltd');
  await save(page);
  await expect(page.getByText('Rival Ltd')).toBeVisible();
});

test('Inventory auto reorder, holidays by location, own details, monthly leave', async ({ page }) => {
  const email = await register(page); const api = await client(page);
  await api('post', '/inventory/warehouses', { code: 'MAIN', name: 'Main' });
  await page.goto('/inventory/warehouses');
  const box = page.getByLabel('Auto reorder into MAIN');
  await box.click();
  await expect(box).toBeChecked();
  await page.reload();
  await expect(box).toBeChecked();

  await page.goto('/people/holidays');
  await page.getByRole('button', { name: 'Add holiday' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/^Date/).fill(`${new Date().getFullYear()}-03-04`);
  await dlg.getByLabel(/^Name/).fill('Local day');
  await dlg.getByLabel(/^Work location/).fill('Pune');
  await save(page);
  await expect(row(page, 'Local day')).toContainText('pune');

  const me = await api('get', '/auth/me');
  await api('post', '/people/employees', { fullName: 'Priya Admin', email, userId: me.user.id, joinDate: '2024-01-01' });
  await page.goto('/people/dashboard');
  const card = page.locator('section').filter({ hasText: 'My contact details' });
  await card.getByRole('button', { name: 'Edit' }).click();
  await dlg.getByLabel(/^Personal phone/).fill('900000001');
  await dlg.getByLabel(/^Address/).fill('1 Test Road');
  await save(page);
  await expect(card).toContainText('900000001');
  await expect(card).toContainText('1 Test Road');

  await page.goto('/people/leave');
  await page.getByRole('button', { name: 'New leave type' }).click();
  await dlg.getByLabel(/^Code/).fill('EL'); await dlg.getByLabel(/^Name/).fill('Earned');
  await dlg.getByLabel(/^Earned/).selectOption('MONTHLY');
  await save(page);
  await expect(dlg).toHaveCount(0);
  expect((await api('get', '/people/leave/types')).find((t: any) => t.code === 'EL').accrual).toBe('MONTHLY');
});

test('Projects: repeating task and member cost', async ({ page }) => {
  await register(page); const api = await client(page);
  const p = await api('post', '/projects', { name: 'Ops' });
  await page.goto(`/projects/${p.id}`);
  await page.getByRole('tab', { name: 'Tasks' }).click();
  await page.getByRole('button', { name: 'New task' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/^Title/).fill('Month end');
  await dlg.getByLabel(/^Due date/).fill('2026-01-31');
  await dlg.getByLabel(/^Repeats/).selectOption('MONTHLY');
  await save(page);
  await page.getByLabel('Status of task 1').selectOption('DONE');
  await expect(page.getByRole('button', { name: '#2 Month end' })).toBeVisible();
  await page.getByRole('button', { name: '#2 Month end' }).click();
  await expect(dlg).toContainText('repeats monthly');
  await dlg.getByRole('button', { name: 'Close' }).click();

  page.once('dialog', (d) => d.accept('500'));
  await page.getByRole('tab', { name: 'Team' }).click();
  await page.getByRole('button', { name: 'Set', exact: true }).click();
  await expect(page.getByRole('button', { name: /500.*\/h/ })).toBeVisible();
});

test('Billing price change, opening balances, candidate tags', async ({ page }) => {
  await register(page); const api = await client(page);
  await api('post', '/billing/plans', { code: 'PRO', name: 'Pro plan', amountPaise: 100000, gstRate: 18, interval: 'MONTHLY' });
  await page.goto('/billing/plans');
  await row(page, 'Pro plan').getByRole('button', { name: 'Change price' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/^Price before GST/).fill('1200');
  await dlg.getByLabel(/^Current subscribers/).selectOption('yes');
  await save(page);
  await expect(row(page, 'Pro plan')).toContainText('1,200');

  const accounts = await api('get', '/books/accounts');
  const list = accounts.items ?? accounts;
  const code = (type: string) => list.find((a: any) => a.type === type).code;
  await page.goto('/books/journal');
  await page.getByRole('button', { name: 'Opening balances' }).click();
  await dlg.getByLabel(/^As at/).fill('2026-04-01');
  await dlg.getByLabel(/^Paste the rows/).fill(`code,debit,credit\n${code('ASSET')},500,\n${code('EQUITY')},,400`);
  await save(page);
  await expect(dlg.getByRole('alert')).toContainText('unbalanced');
  await dlg.getByLabel(/^Paste the rows/).fill(`code,debit,credit\n${code('ASSET')},500,\n${code('EQUITY')},,500`);
  await save(page);
  await expect(page.getByRole('article').filter({ hasText: 'Opening balances' })).toBeVisible();

  await api('post', '/recruit/candidates', { fullName: 'Pool Person', email: 'pool@test.dev' });
  await api('post', '/recruit/candidates', { fullName: 'Other Person', email: 'other@test.dev' });
  await page.goto('/recruit/candidates');
  await row(page, 'Pool Person').getByRole('button', { name: 'Edit' }).click();
  await dlg.getByLabel(/^Tags/).fill('Java, talent-pool');
  await dlg.getByLabel('Referred by').fill('Meera');
  await save(page);
  await expect(row(page, 'Pool Person')).toContainText('java, talent-pool');
  await page.getByLabel('Filter by tag').fill('java');
  await expect(row(page, 'Other Person')).toHaveCount(0);
  await expect(row(page, 'Pool Person')).toContainText('referred by Meera');
});

test('Desk split and duplicate receipt warning', async ({ page }) => {
  const email = await register(page); const api = await client(page);
  const t = await api('post', '/desk/tickets', { subject: 'Two problems', description: 'Printer and login', requesterName: 'Kim', requesterEmail: 'kim@split.test' });
  page.once('dialog', (d) => d.accept('Login problem'));
  await page.goto(`/desk/tickets/${t.id}`);
  await page.getByRole('button', { name: 'Split to new ticket' }).click();
  await expect(page.getByText(/Split into .*Login problem/)).toBeVisible();

  const me = await api('get', '/auth/me');
  await api('post', '/people/employees', { fullName: 'Priya Admin', email, userId: me.user.id, joinDate: '2024-01-01' });
  const claim = await api('post', '/expense/claims', { title: 'Trip' });
  for (const description of ['Taxi', 'Taxi again']) await api('post', `/expense/claims/${claim.id}/lines`, { date: '2026-01-05', category: 'TRAVEL', description, amountPaise: 10000 });
  await page.goto(`/expense/claims/${claim.id}`);
  const png = { name: 'r.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex') };
  const dlg = page.getByRole('dialog');
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Attach', exact: true }).first().click();
    await dlg.locator('input[type=file]').setInputFiles(png);
    await dlg.getByRole('button', { name: /upload|save|attach/i }).click();
    await expect(dlg).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Attach', exact: true })).toHaveCount(1 - i);
  }
  await expect(page.getByText('Same receipt file used on another line')).toHaveCount(2);
});

test('Notification settings', async ({ page }) => {
  await register(page);
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const desk = page.getByRole('checkbox', { name: 'desk', exact: true });
  await expect(desk).toBeChecked();
  await desk.click();
  await expect(desk).not.toBeChecked();
  await page.reload();
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(desk).not.toBeChecked();
  await page.setViewportSize({ width: 390, height: 800 });
  const box = (await page.getByRole('menu').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
});

test('Shop: review after shipping, approval, password reset, account deletion', async ({ page, browser }) => {
  await register(page); const api = await client(page);
  await api('patch', '/admin/organization', { gstin: '27AAPFU0939F1ZV' });
  const wh = await api('post', '/inventory/warehouses', { code: 'MAIN', name: 'Main' });
  const mug = await api('post', '/inventory/products', { sku: 'MUG', name: 'Mug', sellPaise: 20000, gstRate: 12 });
  await api('post', '/inventory/receipts', { warehouseId: wh.id, lines: [{ productId: mug.id, qty: 5, unitCostPaise: 100 }] });
  const slug = uniq('shop').toLowerCase();
  await api('put', '/commerce/store', { slug, name: 'Mug Shop', warehouseId: wh.id, isOpen: true });
  const listing = await api('post', '/commerce/listings', { productId: mug.id });
  const placed = await api('post', `/public/shop/${slug}/orders`, { requestId: crypto.randomUUID(), customerName: 'Ravi Kumar', email: 'ravi@shop.test', phone: '9876543210', address: '12 MG Road, Bengaluru', stateCode: '29', lines: [{ listingId: listing.id, quantity: 1 }] });
  const [order] = await api('get', '/commerce/orders');
  const accepted = await api('post', `/commerce/orders/${order.id}/decision`, { action: 'accept' });
  const so = await api('get', `/inventory/sales-orders/${accepted.salesOrderId}`);
  await api('post', `/inventory/sales-orders/${so.id}/fulfil`, { lines: so.lines.map((l: any) => ({ lineId: l.id, qty: l.qty })) });

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/order/${placed.token}`);
  await expect(guest.getByRole('status')).toContainText('Shipped');
  await guest.getByLabel('Rate Mug').selectOption('4');
  await guest.getByLabel('Your review of Mug (optional)').fill('Holds tea well');
  await guest.getByRole('button', { name: 'Send review' }).click();
  await expect(guest.getByText('Thank you. The shop will check')).toBeVisible();

  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Product reviews' }).click();
  await row(page, 'Holds tea well').getByRole('button', { name: 'Approve' }).click();
  await expect(row(page, 'Holds tea well')).toContainText('APPROVED');

  await guest.goto(`/shop/${slug}`);
  await guest.getByText('4 of 5 (1)').click();
  await expect(guest.getByText('Holds tea well')).toBeVisible();

  const email = `${uniq('buyer')}@example.test`;
  await guest.getByText('Sign in or create a shop account').click();
  await guest.getByLabel('Account email').fill(email);
  await guest.getByLabel('Account password').fill(PW);
  await guest.getByRole('button', { name: 'Create account' }).click();
  await guest.getByRole('button', { name: 'Sign out' }).click();
  // Signing out shows the sign-in panel folded again.
  await guest.getByText('Sign in or create a shop account').click();
  await guest.getByLabel('Account email').fill(email);
  await guest.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(status(guest)).toContainText('reset link is on its way');
  const link = (await mailbox(email, 'Reset your shop password')).text.match(/reset=([\w-]+)/)![1];
  await guest.goto(`/shop/${slug}?reset=${link}`);
  const next = `${PW}-new`;
  await guest.getByLabel('New password').fill(next);
  await guest.getByRole('button', { name: 'Set new password' }).click();
  await expect(status(guest)).toContainText('Password changed');
  if (!(await guest.getByLabel('Account email').isVisible())) await guest.getByText('Sign in or create a shop account').click();
  await guest.getByLabel('Account email').fill(email);
  await guest.getByLabel('Account password').fill(next);
  await guest.getByRole('button', { name: 'Sign in', exact: true }).click();
  guest.once('dialog', (d) => d.accept());
  await guest.getByRole('button', { name: 'Delete my account' }).click();
  await expect(guest.getByText('Sign in or create a shop account')).toBeVisible();
  await expect(alert(guest)).toHaveCount(0);
});

test('Workspace: rename the app and change the menu', async ({ page }) => {
  await register(page);
  await page.goto('/admin/workspace');
  const panel = page.locator('section').filter({ hasText: 'App name and menu' });
  await panel.getByLabel('App name').fill('Acme OS');
  await panel.locator('summary').filter({ hasText: 'CRM' }).click();
  await panel.getByLabel('Name for CRM', { exact: true }).fill('Sales');
  await panel.getByLabel('Name for Leads').fill('Enquiries');
  await panel.getByRole('checkbox', { name: 'Quotes' }).uncheck();
  await panel.locator('summary').filter({ hasText: 'Books' }).click();
  await panel.getByRole('button', { name: 'Move Books up' }).click();
  await panel.getByRole('button', { name: 'Save menu' }).click();

  const nav = page.locator('aside nav').first();
  await expect(page.locator('aside').first()).toContainText('Acme OS');
  await expect(nav.getByRole('link', { name: 'Enquiries' })).toHaveAttribute('href', '/crm/leads');
  await expect(nav.getByRole('link', { name: 'Quotes', exact: true })).toHaveCount(0);
  await expect(nav.locator('p').first()).toHaveText('Books');
  await expect(nav.locator('p').nth(1)).toHaveText('Sales');
  // Hidden from the menu is not the same as forbidden.
  await page.goto('/crm/quotes');
  await expect(page.getByRole('heading', { name: 'Quotes' })).toBeVisible();

  await page.goto('/admin/workspace');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Reset to default' }).click();
  await expect(nav.getByRole('link', { name: 'Leads' })).toBeVisible();
  await expect(page.locator('aside').first()).toContainText('GMT Business Suite');
});

test('Custom fields on product, ticket, invoice and employee pages', async ({ page }) => {
  await register(page); const api = await client(page);
  await api('patch', '/admin/organization', { gstin: '27AAPFU0939F1ZV' });
  const product = await api('post', '/inventory/products', { sku: 'P1', name: 'Pump' });
  const ticket = await api('post', '/desk/tickets', { subject: 'Broken pump', requesterName: 'Kim', requesterEmail: 'kim@cf.test' });
  const customer = await api('post', '/books/parties', { kind: 'CUSTOMER', name: 'Acme', stateCode: '27' });
  const invoice = await api('post', '/books/invoices', { customerId: customer.id, issueDate: '2026-04-01', dueDate: '2026-04-30', placeOfSupply: '27', lines: [{ description: 'Service', quantity: 1, ratePaise: 10000, gstRate: 18 }] });
  const employee = await api('post', '/people/employees', { fullName: 'Asha Rao', email: 'asha@cf.test', joinDate: '2025-01-01' });
  const panel = page.getByRole('region', { name: 'Custom fields' });
  const dlg = page.getByRole('dialog');
  for (const url of [`/inventory/products/${product.id}`, `/desk/tickets/${ticket.id}`, `/books/invoices/${invoice.id}`, `/people/employees/${employee.id}`]) {
    await page.goto(url);
    await panel.getByRole('button', { name: 'Add field' }).click();
    await dlg.getByLabel(/^Label/).fill('Site code');
    await dlg.getByLabel(/^Key/).fill('site_code');
    await dlg.getByLabel(/^Type/).selectOption('TEXT');
    await save(page);
    await panel.getByRole('button', { name: 'Edit fields' }).click();
    await dlg.getByLabel(/^Site code/).fill('MUM-01');
    await save(page);
    await expect(panel).toContainText('MUM-01');
    await page.reload();
    await expect(panel).toContainText('MUM-01');
  }
  for (const [list, file] of [["/inventory/products", "products.csv"], ["/desk/tickets", "tickets.csv"], ["/books/invoices", "invoices.csv"], ["/people/employees", "employees.csv"]]) {
    await page.goto(list);
    await expect(page.getByRole("columnheader", { name: "Site code" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "MUM-01" })).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
    expect(download.suggestedFilename()).toBe(file);
    expect(readFileSync(await download.path(), "utf8")).toContain("MUM-01");
  }
  await page.goto(`/people/employees/${employee.id}`);
  page.once('dialog', (d) => d.accept());
  await panel.getByRole('button', { name: 'Delete field Site code' }).click();
  await expect(panel).toContainText('No custom fields yet');
});
