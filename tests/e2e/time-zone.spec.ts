import { expect, test } from '@playwright/test';
import { register } from './helpers';

test('Time zones: personal and organization zones, and dates in the shared format', async ({ page }) => {
  await register(page);
  await page.goto('/settings/security');
  await page.getByRole('combobox', { name: 'My time zone' }).selectOption('Pacific/Auckland');
  await page.getByRole('button', { name: 'Save my time zone' }).click();
  await expect(page.getByRole('combobox', { name: 'My time zone' })).toHaveValue('Pacific/Auckland');
  // en-IN, medium date: "5 Jan 2027, 03:15 pm".
  await expect(page.getByRole('cell', { name: /^\d{1,2} [A-Z][a-z]+ \d{4}, \d{2}:\d{2} [ap]m$/ }).first()).toBeVisible();

  await page.goto('/admin/workspace');
  await page.getByRole('combobox', { name: 'Organization time zone' }).selectOption('Europe/London');
  await page.getByRole('button', { name: 'Save organization time zone' }).click();
  await expect(page.getByText('Now in use: Europe/London.')).toBeVisible();

  // A new expense is dated today in the organization's zone.
  await page.goto('/books/expenses');
  await page.getByRole('button', { name: 'New expense' }).click();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  await expect(page.getByRole('dialog', { name: 'New expense' }).getByLabel(/^Date/)).toHaveValue(today);
});
