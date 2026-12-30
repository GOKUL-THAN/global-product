import { expect, test } from '@playwright/test';
import { alert, login, logout, PW, register, status } from './helpers';

test('Executive dashboard shows live figures and switches period', async ({ page }) => {
  await register(page);
  await expect(page.getByRole('region', { name: 'Money' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sales' }).getByText('New leads')).toBeVisible();
  await page.getByRole('button', { name: 'Financial year' }).click();
  await expect(page.getByRole('button', { name: 'Financial year' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/1 Apr \d{4} – /)).toBeVisible();
  await page.getByRole('region', { name: 'Money' }).getByRole('link', { name: /Receivables/ }).click();
  await expect(page).toHaveURL(/\/books\/invoices/);
});

test('Compliance: publish and acknowledge a policy, score a risk, report an incident', async ({ page }) => {
  await register(page);
  await page.getByRole('link', { name: 'Compliance' }).click();
  const tab = (name: string) => page.getByRole('tab', { name });
  const dlg = (name: string) => page.getByRole('dialog', { name });

  await tab('Policies').click();
  await page.getByRole('button', { name: 'New policy' }).click();
  await dlg('New policy').getByLabel(/^Title/).fill('Acceptable use');
  await dlg('New policy').getByLabel(/^Category/).fill('Security');
  await dlg('New policy').getByLabel(/^Policy text/).fill('Use company systems for company work only.');
  await dlg('New policy').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Publish' }).click();
  await page.getByRole('button', { name: 'I have read this' }).click();
  await expect(page.getByText('You acknowledged this')).toBeVisible();
  await expect(page.getByText('acknowledged by 1 of 1')).toBeVisible();

  await tab('Risk register').click();
  await page.getByRole('button', { name: 'Add risk' }).click();
  await dlg('Add risk').getByLabel(/^Risk/).fill('Lost laptop');
  await dlg('Add risk').getByLabel(/^Category/).fill('Security');
  await dlg('Add risk').getByLabel(/^Likelihood/).selectOption('4');
  await dlg('Add risk').getByLabel(/^Impact/).selectOption('5');
  await dlg('Add risk').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: '20 (high)' })).toBeVisible();

  await tab('Incidents').click();
  await page.getByRole('button', { name: 'Report an incident' }).click();
  const report = dlg('Report an incident');
  await report.getByLabel(/^Title/).fill('Phishing mail opened');
  await report.getByLabel(/^What happened/).fill('A link in a phishing mail was opened.');
  await report.getByLabel(/^Category/).selectOption('SECURITY');
  await report.getByLabel(/^Severity/).selectOption('HIGH');
  await report.getByLabel(/^Personal data/).selectOption('no');
  await report.getByRole('button', { name: 'Report' }).click();
  await expect(page.getByText('Phishing mail opened')).toBeVisible();

  await tab('Overview').click();
  await expect(page.getByText('High risks (score 15+)')).toBeVisible();
});

test('Security: change the password and sign in with the new one', async ({ page }) => {
  const email = await register(page);
  const next = 'An0therPassw0rd!';
  await page.goto('/settings/security');
  await page.getByLabel('Current password').fill('Wrong-pass-1');
  await page.getByLabel('New password', { exact: true }).fill(next);
  await page.getByLabel('Repeat new password').fill(next);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(alert(page)).toContainText('Current password is incorrect');
  await page.getByLabel('Current password').fill(PW);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(status(page)).toContainText('Password changed');
  await expect(page.getByRole('cell', { name: 'Password changed' })).toBeVisible();
  await logout(page);
  await login(page, email, next);
  await expect(page).toHaveURL(/\/dashboard/);
});
