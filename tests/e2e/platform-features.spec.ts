import { expect, test } from '@playwright/test';
import { register, status } from './helpers';

test('New screens: API key, webhook form, desk options, project timer and plan, budgets, quote customer link', async ({ page, browser }) => {
  await register(page);
  const dlg = (name: string) => page.getByRole('dialog', { name });

  await page.goto('/admin/organization');
  await page.getByLabel('GSTIN', { exact: true }).fill('27AAPFU0939F1ZV');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(status(page).filter({ hasText: 'Saved' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'careers' })).toBeVisible();

  await page.goto('/admin/api-keys');
  await page.getByRole('button', { name: 'Create key' }).click();
  await dlg('Create API key').getByLabel(/^Key name/).fill('Reporting');
  await dlg('Create API key').getByLabel('crm.read').check();
  await dlg('Create API key').getByRole('button', { name: 'Save' }).click();
  await expect(status(page).filter({ hasText: 'gmk_' })).toBeVisible();

  await page.goto('/admin/webhooks');
  await page.getByRole('button', { name: 'Add webhook' }).click();
  await dlg('Add webhook').getByLabel(/^URL/).fill('https://127.0.0.1/hook');
  await dlg('Add webhook').getByLabel('crm.deal.won').check();
  await dlg('Add webhook').getByRole('button', { name: 'Save' }).click();
  await expect(dlg('Add webhook').getByRole('alert')).toContainText('public internet address');

  await page.goto('/desk/settings');
  await page.getByLabel(/fewest open tickets/).check();
  await page.getByRole('button', { name: 'Save desk options' }).click();
  await expect(status(page).filter({ hasText: 'Saved' })).toBeVisible();

  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await dlg('New project').getByLabel(/^Name/).fill('Rollout');
  await dlg('New project').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('tab', { name: 'Plan' }).click();
  await page.getByRole('button', { name: 'New milestone' }).click();
  await dlg('New milestone').getByLabel(/^Name/).fill('Go live');
  await dlg('New milestone').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Go live')).toBeVisible();

  await page.goto('/projects/timesheet');
  await page.getByLabel('Timer project').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Start timer' }).click();
  await page.getByRole('button', { name: 'Stop and save' }).click();
  await expect(page.getByRole('button', { name: 'Start timer' })).toBeVisible();

  await page.goto('/books/budgets');
  await page.getByLabel('Budget Rent').fill('500');
  await page.getByRole('button', { name: 'Save budget' }).click();
  await expect(status(page).filter({ hasText: 'Budget saved' })).toBeVisible();
  await page.goto('/books/cash-flow');
  await expect(page.getByText('Closing balance')).toBeVisible();

  await page.goto('/crm/deals');
  await page.getByRole('button', { name: /New deal/ }).click();
  await page.getByRole('dialog').getByLabel(/^Deal name/).fill('Portal deal');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('link', { name: 'New quote' }).first().click();
  await page.getByLabel('Title', { exact: true }).fill('Support plan');
  await page.getByLabel('Valid until').fill('2027-12-31');
  await page.getByLabel('Line 1 description').fill('Annual support');
  await page.getByLabel('Line 1 quantity').fill('1');
  await page.getByLabel('Line 1 rate').fill('1000');
  await page.getByRole('button', { name: 'Create quote' }).click();
  await expect(page).toHaveURL(/\/crm\/quotes\/[0-9a-f-]{36}/);
  await page.getByRole('button', { name: 'Mark as sent' }).click();
  await page.getByRole('button', { name: 'Get customer link' }).click();
  const link = await page.locator('code').filter({ hasText: '/quote/' }).innerText();

  const customer = await (await browser.newContext()).newPage();
  await customer.goto(link);
  await customer.getByLabel(/full name/).fill('Meera Customer');
  customer.on('dialog', (d) => d.accept());
  await customer.getByRole('button', { name: 'Accept quote' }).click();
  await expect(customer.getByText('This quote is accepted.')).toBeVisible();
});
