import { expect, test } from '@playwright/test';
import { register, status } from './helpers';

test('Campaigns: create campaign, template, segment and view analytics', async ({ page }) => {
  await register(page);

  // --- Campaigns list + create ---
  await page.goto('/campaigns');
  await expect(page.getByRole('heading', { name: 'Campaigns' })).toBeVisible();
  await page.getByRole('button', { name: 'New campaign' }).click();
  await page.getByLabel('Campaign name').fill('Spring Launch');
  await page.getByLabel('Email subject').fill('New arrivals just for you');
  await page.getByLabel('From name').fill('Global Minds');
  await page.getByLabel('From email').fill('noreply@acme-demo.test');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'Spring Launch' })).toBeVisible();

  // --- Templates ---
  await page.goto('/campaigns/templates');
  await page.getByRole('button', { name: 'New template' }).click();
  await page.getByLabel('Template name').fill('Welcome');
  await page.getByLabel('Subject').fill('Welcome {{name}}');
  await page.getByLabel('HTML body').fill('<p>Hello {{name}}</p>');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Welcome', exact: true })).toBeVisible();

  // --- Segments ---
  await page.goto('/campaigns/segments');
  await page.getByRole('button', { name: 'New segment' }).click();
  await page.getByLabel('Segment name').fill('Engaged');
  await page.getByLabel('Conditions (JSON array)').fill('[{"field":"firstName","operator":"equals","value":"Web"}]');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Engaged', exact: true })).toBeVisible();

  // --- Campaign detail ---
  await page.goto('/campaigns');
  await page.getByRole('link', { name: 'Spring Launch' }).click();
  await expect(page.getByRole('heading', { name: 'Spring Launch' })).toBeVisible();
  await expect(page.getByText('New arrivals just for you')).toBeVisible();

  // --- Analytics ---
  await page.goto('/campaigns/analytics');
  await expect(page.getByRole('heading', { name: 'Campaign analytics' })).toBeVisible();
  await expect(page.getByText('Total sent')).toBeVisible();
});
