import { expect, test } from '@playwright/test';
import { register, API } from './helpers';

async function api(page: any, method: string, path: string, body?: unknown) {
  const token = await page.evaluate(() => sessionStorage.getItem('gm_access'));
  const r = await page.request.fetch(API + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, data: body });
  expect(r.ok(), `${method} ${path}: ${await r.text()}`).toBeTruthy();
  return r.json();
}

test('CRM: quote with GST → send → accept wins the deal and a Books draft invoice appears', async ({ page }) => {
  await register(page);
  await api(page, 'PATCH', '/admin/organization', { gstin: '27AAPFU0939F1ZV' });
  const acc = await api(page, 'POST', '/crm/accounts', { name: 'Zenith Industries' });
  await api(page, 'POST', '/crm/deals', { name: 'Annual support', amountPaise: 100, accountId: acc.id, stage: 'PROPOSAL' });

  // start from the deals board
  await page.goto('/crm/deals');
  await page.getByRole('link', { name: 'New quote' }).click();
  await expect(page.getByRole('heading', { name: 'New quote' })).toBeVisible();
  await expect(page.getByLabel('Deal')).toHaveValue(/.+/);

  // validation: a line without a rate is refused, server rules are shown
  await page.getByLabel('Title').fill('Support 2026');
  await page.getByLabel('Line 1 description').fill('Support retainer');
  await page.getByRole('button', { name: 'Create quote' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\w/ })).toContainText(/needs a description and a rate/i);
  await page.getByLabel('Line 1 rate').fill('10000');
  await page.getByLabel('Line 1 quantity').fill('2');
  await page.getByRole('button', { name: 'Add line' }).click();
  await page.getByLabel('Line 2 description').fill('Setup');
  await page.getByLabel('Line 2 rate').fill('5000');
  await page.getByLabel('Line 2 GST').selectOption('5');
  await expect(page.getByTestId('preview')).toContainText('Subtotal ₹25,000.00');
  await expect(page.getByTestId('preview')).toContainText('GST ₹3,850.00'); // 18% of 20,000 + 5% of 5,000
  await page.getByLabel('State code').fill('9');
  await page.getByRole('button', { name: 'Create quote' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\w/ })).toContainText(/state code/i);
  await page.getByLabel('State code').fill('');
  await page.getByRole('button', { name: 'Create quote' }).click();

  // detail: totals with CGST+SGST, still a draft
  await expect(page.getByRole('heading', { name: /QT-00001 · Support 2026/ })).toBeVisible();
  await expect(page.getByTestId('quote-status')).toHaveText('DRAFT');
  await expect(page.getByTestId('quote-total')).toHaveText('₹28,850');
  await expect(page.getByText('CGST')).toBeVisible();

  // edit while draft, then send
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Title').fill('Support 2026 (revised)');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: /Support 2026 \(revised\)/ })).toBeVisible();
  await page.getByRole('button', { name: 'Mark as sent' }).click();
  await expect(page.getByRole('status')).toContainText('SMTP is not configured');
  await expect(page.getByTestId('quote-status')).toHaveText('SENT');
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);

  // accept → deal won, Books invoice (async via the outbox)
  await page.getByLabel('Decision note').fill('PO 4471 received');
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByRole('status')).toContainText('deal is now won');
  await expect(page.getByTestId('quote-status')).toHaveText('ACCEPTED');
  await expect(page.getByRole('button', { name: 'Accept' })).toHaveCount(0);
  const deals = await api(page, 'GET', '/crm/deals?pageSize=50');
  expect(deals.items.find((d: any) => d.name === 'Annual support')).toMatchObject({ stage: 'WON', amountPaise: 2500000 });
  await expect.poll(async () => (await api(page, 'GET', '/books/invoices')).total, { timeout: 15000 }).toBe(1);
  const inv = (await api(page, 'GET', '/books/invoices')).items[0];
  const full = await api(page, 'GET', `/books/invoices/${inv.id}`);
  expect(full.lines.map((l: any) => l.description)).toEqual(['Support retainer', 'Setup']); // the quoted lines, not one lump sum
  expect(full.totalPaise).toBe(2885000);
  await page.reload();
  await expect(page.getByTestId('invoice-state')).toContainText('draft invoice with these lines was created in Books');

  // list shows it; a duplicate on a won deal is refused
  await page.goto('/crm/quotes');
  await expect(page.getByRole('link', { name: 'QT-00001' })).toBeVisible();
  await page.getByRole('button', { name: 'Accepted' }).click();
  await expect(page.getByRole('link', { name: 'QT-00001' })).toBeVisible();
  await page.getByRole('link', { name: 'QT-00001' }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\w/ })).toContainText(/already won/i);
});
