import { expect, test } from '@playwright/test';
import { client, register, row, status } from './helpers';

test('Books: set up a VAT company, add a tax code and a rate, raise an invoice in the base currency', async ({ page }) => {
  await register(page);
  const dlg = (name: string) => page.getByRole('dialog', { name });

  await page.goto('/books/tax');
  await expect(page.getByRole('heading', { name: 'Company & tax' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit company' }).click();
  const company = dlg('Company and tax system');
  await company.getByLabel(/^Country/).fill('GB');
  await company.getByLabel(/^Tax system/).selectOption({ label: 'VAT' });
  await company.getByLabel(/^Base currency/).fill('GBP');
  await company.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Tax codes' })).toBeVisible();

  await page.getByRole('button', { name: 'New tax code' }).click();
  const code = dlg('New tax code or new rate');
  await code.getByLabel(/^Code/).fill('STD');
  await code.getByLabel(/^Name/).fill('Standard rate');
  await code.getByLabel(/^Total rate/).fill('20');
  await code.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, 'Standard rate')).toContainText('20%');
  await page.getByRole('button', { name: 'Switch off' }).click();
  await expect(status(page)).toContainText('Switched off');
  await page.getByRole('button', { name: 'Switch on' }).click();

  await page.getByRole('button', { name: 'Add rate' }).click();
  const rate = dlg('Exchange rate');
  await rate.getByLabel(/^Currency/).fill('USD');
  await rate.getByLabel(/per 1 unit/).fill('0.8');
  await rate.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, 'USD')).toContainText('0.8');

  const api = await client(page);
  await api('post', '/books/parties', { kind: 'CUSTOMER', name: 'London Buyer' });
  await page.goto('/books/invoices');
  await page.goto('/books/invoices/new');
  await page.getByLabel(/^Customer/).selectOption({ label: 'London Buyer' });
  await page.getByLabel('Description 1').fill('Consulting');
  await page.getByLabel('Rate 1').fill('100');
  await page.getByLabel('Tax code 1').selectOption('STD');
  await expect(page.getByLabel('Totals preview')).toContainText('£120');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('heading', { name: /Invoice \(draft\)/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /Consulting/ })).toContainText('STD (20%)');
  await expect(page.getByText('£120').first()).toBeVisible();
});
