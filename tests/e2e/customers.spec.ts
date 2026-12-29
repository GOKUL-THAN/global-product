import { expect, test } from '@playwright/test';
import { client, register, status, uniq } from './helpers';

test('Customer 360: records from two products → suggested match → merge → customer page → undo', async ({ page }) => {
  await register(page);
  const call = await client(page);
  const name = uniq('Acme');
  await call('post', '/crm/accounts', { name, phone: '9876543210' });
  await call('post', '/books/parties', { kind: 'CUSTOMER', name: `${name} Retail`, phone: '9876543210' });

  await page.goto('/customers');
  await expect(page.getByRole('heading', { name: 'Customer 360' })).toBeVisible();
  await page.getByRole('tab', { name: 'Suggested matches' }).click();
  await expect(page.getByText('Same phone')).toBeVisible();
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Keep this and merge' }).first().click();
  await expect(status(page)).toContainText('Customers merged');
  await expect(page.getByText('No likely duplicates found')).toBeVisible();

  await page.getByRole('tab', { name: 'Customers', exact: true }).click();
  await page.getByLabel('Search customers').fill(name);
  await page.getByRole('link', { name, exact: false }).first().click();
  await expect(page.getByRole('region', { name: 'CRM' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Books' })).toBeVisible();

  await page.getByRole('region', { name: 'Merge history' }).getByRole('button', { name: 'Undo' }).click();
  await expect(status(page)).toContainText('Merge undone');
  await page.goto('/customers');
  await page.getByLabel('Search customers').fill(name);
  await expect(page.getByRole('row').filter({ hasText: name })).toHaveCount(2);
});
