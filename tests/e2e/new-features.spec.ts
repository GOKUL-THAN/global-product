import { expect, test } from '@playwright/test';
import { API, register, status, uniq } from './helpers';

test('Every new screen loads without a client error', async ({ page }) => {
  await register(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const pages = [
    '/books/recurring', '/books/assets', '/billing/plans', '/inventory/tools', '/people/shifts', '/people/reviews', '/expense/setup',
    '/crm/settings/territories', '/campaigns', '/desk/settings', '/recruit', '/forms', '/automation', '/mail', '/workdrive', '/sign',
    '/analytics/metrics', '/analytics/dashboards', '/creator', '/ai', '/insights', '/admin/workspace',
  ];
  for (const url of pages) {
    await page.goto(url);
    await expect(page.locator('h1').first(), url).toBeVisible();
    // The live-notification stream stays open, so the network never goes idle; give late errors a moment instead.
    await page.waitForTimeout(700);
    expect(errors, url).toEqual([]);
  }
});

test('A two-page form with a condition and spam protection, and the website chat window', async ({ page, browser }) => {
  await register(page);
  const dlg = (name: string) => page.getByRole('dialog', { name });

  await page.goto('/forms');
  await page.getByRole('button', { name: 'New form' }).click();
  const form = dlg('New form');
  await form.getByLabel(/^Form name/).fill('Visit');
  await form.getByLabel(/Spam protection/).check();
  await form.getByLabel('Field 2 page').fill('2');
  await form.getByRole('button', { name: 'Create form' }).click();
  await expect(page).toHaveURL(/\/forms\/.+/);
  await page.getByRole('button', { name: 'Publish' }).click();
  const link = await page.getByRole('link', { name: /\/f\// }).getAttribute('href');

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(link!);
  await visitor.getByLabel(/^Name/).fill('Asha');
  await visitor.getByRole('button', { name: 'Next' }).click();
  await visitor.getByLabel(/^Email/).fill('asha@example.test');
  await visitor.getByRole('button', { name: 'Submit' }).click();
  await expect(status(visitor)).toContainText('received');

  await page.goto('/desk/settings');
  await page.getByRole('button', { name: 'Turn on' }).click();
  const snippet = await page.locator('pre').filter({ hasText: '/chat/' }).textContent();
  await visitor.goto(snippet!.match(/src="([^"]+)"/)![1]);
  await visitor.getByLabel('Your name').fill('Asha');
  await visitor.getByLabel('Email').fill('asha@example.test');
  await visitor.getByLabel('How can we help?').fill('My order is late');
  await visitor.getByRole('button', { name: 'Start chat' }).click();
  await expect(visitor.getByText('My order is late')).toBeVisible();
});

test('Mail with a signature, formatting and an attachment', async ({ page }) => {
  const email = await register(page);
  const loaded = page.waitForResponse((r) => r.url().endsWith('/mail/status'));
  await page.goto('/mail');
  await loaded;
  page.once('dialog', (d) => d.accept('Regards, Priya'));
  const saved = page.waitForResponse((r) => r.url().endsWith('/mail/status'));
  await page.getByRole('button', { name: 'Signature' }).click();
  await saved;
  await page.getByRole('button', { name: 'Compose' }).click();
  const box = page.getByRole('dialog', { name: 'Compose Mail' });
  await expect(box.getByLabel('Body')).toHaveValue(/Regards, Priya/);
  await box.getByLabel(/^To/).fill(email);
  await box.getByLabel('Subject').fill('Quarterly notes');
  await box.getByLabel('Body').fill('This is **important**');
  await box.getByLabel('Attach a file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  // Attaching saves the message as a draft first, which renames the dialog.
  const draft = page.getByRole('dialog', { name: 'Edit Draft' });
  await expect(draft.getByText('notes.txt')).toBeVisible();
  await draft.getByRole('button', { name: 'Send' }).click();
  await page.getByText('Quarterly notes').first().click();
  await expect(page.locator('b', { hasText: 'important' })).toBeVisible();
  await expect(page.getByRole('button', { name: /notes\.txt/ })).toBeVisible();
});

test('Brand colour, installable app files and a shopper account', async ({ page, browser }) => {
  await register(page);
  await page.goto('/admin/workspace');
  await page.getByLabel('Brand colour').fill('#0f766e');
  await page.getByRole('button', { name: 'Save colour' }).click();
  await expect(status(page)).toContainText('Saved');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim())).toBe('#0f766e');
  for (const file of ['/manifest.webmanifest', '/sw.js', '/icon-192.png', '/offline.html']) expect((await page.request.get(file)).status(), file).toBe(200);

  const slug = uniq('shop').toLowerCase();
  await page.evaluate(async ([api, s]) => {
    const call = async (method: string, url: string, body: unknown) => {
      const r = await fetch(api + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('gm_access')}` }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(`${url} ${r.status}`);
      return r.json();
    };
    const wh = await call('POST', '/inventory/warehouses', { code: 'MAIN', name: 'Main' });
    await call('PUT', '/commerce/store', { slug: s, name: 'Mugs', warehouseId: wh.id, isOpen: true });
  }, [API, slug]);

  const shopper = await (await browser.newContext()).newPage();
  await shopper.goto(`/shop/${slug}`);
  await shopper.getByText('Sign in or create a shop account').click();
  await shopper.getByLabel('Account email').fill('ravi@shop.test');
  await shopper.getByLabel('Account password').fill('mug-lover-123');
  await shopper.getByRole('button', { name: 'Create account' }).click();
  await expect(shopper.getByText('Your orders (ravi@shop.test)')).toBeVisible();
});
