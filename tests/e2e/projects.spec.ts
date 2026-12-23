import { expect, test } from '@playwright/test';
import { alert, register } from './helpers';

test('Projects: project → tasks → timesheet → approval → billing → Books draft invoice', async ({ page }) => {
  await register(page);
  const dlg = (name: string) => page.getByRole('dialog', { name });

  await page.goto('/admin/organization');
  await page.getByLabel('GSTIN', { exact: true }).fill('27AAPFU0939F1ZV');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();

  // project (validation first)
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).click();
  await dlg('New project').getByLabel(/^Name/).fill('X');
  await dlg('New project').getByRole('button', { name: 'Save' }).click();
  await expect(dlg('New project').getByRole('alert')).toBeVisible();
  await dlg('New project').getByLabel(/^Name/).fill('Website Revamp');
  await dlg('New project').getByLabel(/^Client name/).fill('Zenith Industries');
  await dlg('New project').getByLabel(/^Default hourly rate/).fill('1000');
  await dlg('New project').getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { name: /Website Revamp/ })).toBeVisible();
  const projectUrl = page.url();

  // tasks board
  await page.getByRole('tab', { name: 'Tasks' }).click();
  await page.getByRole('button', { name: 'New task' }).click();
  await dlg('New task').getByLabel(/^Title/).fill('Design homepage');
  await dlg('New task').getByLabel(/^Assignee/).selectOption({ label: 'Priya Admin' });
  await dlg('New task').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('To do (1)')).toBeVisible();
  await page.getByLabel('Status of task 1').selectOption('IN_PROGRESS');
  await expect(page.getByText('In progress (1)')).toBeVisible();
  await page.getByRole('button', { name: '#1 Design homepage' }).click();
  await dlg('#1 Design homepage').getByLabel('Comment').fill('Draft is ready');
  await dlg('#1 Design homepage').getByRole('button', { name: 'Post' }).click();
  await expect(dlg('#1 Design homepage').getByText('Draft is ready')).toBeVisible();
  await page.keyboard.press('Escape');

  // timesheet: validation, log, submit
  await page.goto('/projects/timesheet');
  await page.getByRole('button', { name: 'Log time' }).click();
  await dlg('Log time').getByLabel(/^Project/).selectOption({ label: 'PRJ-00001 – Website Revamp' });
  await dlg('Log time').getByLabel(/^Hours/).fill('25');
  await dlg('Log time').getByRole('button', { name: 'Save' }).click();
  await expect(dlg('Log time').getByRole('alert')).toBeVisible(); // more than 24h in a day is rejected
  await dlg('Log time').getByLabel(/^Hours/).fill('1.5');
  await dlg('Log time').getByLabel(/^Note/).fill('Homepage');
  await dlg('Log time').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('row', { name: /Website Revamp.*1h 30m.*OPEN/ })).toBeVisible();
  await page.getByLabel('Select Homepage').check();
  await page.getByRole('button', { name: /Submit selected/ }).click();
  await expect(page.getByRole('status')).toContainText('Submitted 1 entry');
  await expect(page.getByRole('row', { name: /1h 30m.*SUBMITTED/ })).toBeVisible();

  // approvals (a Projects admin may approve their own time)
  await page.goto('/projects/approvals');
  await page.getByLabel(/^Select Priya Admin/).check();
  await page.getByRole('button', { name: /Approve selected/ }).click();
  await expect(page.getByRole('status')).toContainText('1 entry approved');

  // billing → Books
  await page.goto(projectUrl);
  await page.getByRole('tab', { name: 'Billing' }).click();
  await expect(page.getByText(/Ready to invoice: 1h 30m/)).toBeVisible();
  await expect(page.getByText('₹1,500').first()).toBeVisible();
  await page.getByRole('button', { name: 'Bill approved time' }).click();
  await expect(page.getByRole('status')).toContainText('Created PB-00001');
  await expect(page.getByRole('button', { name: 'Bill approved time' })).toBeDisabled(); // nothing left to bill
  await expect(async () => { await page.reload(); await page.getByRole('tab', { name: 'Billing' }).click(); await expect(page.getByRole('link', { name: /draft \(DRAFT\)/ })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 15000 });
  await page.goto('/books/invoices');
  await expect(page.getByRole('row', { name: /Zenith Industries.*₹1,770.*DRAFT/ })).toBeVisible(); // ₹1,500 + 18% GST
  await page.goto(projectUrl);
  await expect(page.getByText('Invoiced', { exact: true })).toBeVisible();

  await page.goto('/projects/dashboard');
  await expect(page.getByText('Active projects')).toBeVisible();
  await page.goto('/projects/reports');
  await expect(page.getByRole('cell', { name: 'Priya Admin' })).toBeVisible();
});
