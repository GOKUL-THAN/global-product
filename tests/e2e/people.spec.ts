import { expect, test } from '@playwright/test';
import { register } from './helpers';

test('People: employee → leave type → request → approval → attendance → payroll', async ({ page }) => {
  await register(page);
  const dlg = (name: string) => page.getByRole('dialog', { name });
  const now = new Date(); const year = now.getUTCFullYear();
  const febMonday = new Date(Date.UTC(year, 1, 1)); febMonday.setUTCDate(febMonday.getUTCDate() + ((8 - febMonday.getUTCDay()) % 7));
  const leaveDay = febMonday.toISOString().slice(0, 10);
  const prev = new Date(Date.UTC(year, now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);

  // department + employee linked to my own login
  await page.goto('/people/employees');
  await page.getByRole('button', { name: 'Departments' }).click();
  await dlg('Add department').getByLabel(/^Department name/).fill('Engineering');
  await dlg('Add department').getByRole('button', { name: 'Add' }).click();
  await page.getByRole('button', { name: 'New employee' }).click();
  await dlg('New employee').getByLabel(/^Full name/).fill('X');
  await dlg('New employee').getByLabel(/^Work email/).fill('x@example.test');
  await dlg('New employee').getByLabel(/^Joining date/).fill('2020-01-01');
  await dlg('New employee').getByRole('button', { name: 'Save' }).click();
  await expect(dlg('New employee').getByRole('alert')).toBeVisible();
  await dlg('New employee').getByLabel(/^Full name/).fill('Priya Admin');
  await dlg('New employee').getByLabel(/^Work email/).fill(`priya.${Date.now()}@example.test`);
  await dlg('New employee').getByLabel(/^Linked login/).selectOption({ index: 1 });
  await dlg('New employee').getByLabel(/^Joining date/).fill('2020-01-01');
  await dlg('New employee').getByLabel(/^Department/).selectOption({ label: 'Engineering' });
  await dlg('New employee').getByLabel(/^Monthly gross salary/).fill('30000');
  await dlg('New employee').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('row', { name: /Priya Admin.*Engineering.*ACTIVE/ })).toBeVisible();
  await page.getByRole('link', { name: 'Priya Admin' }).click();
  await expect(page.getByText('₹30,000')).toBeVisible();

  // leave type, allocation, request, approval
  await page.goto('/people/leave');
  await page.getByRole('button', { name: 'New leave type' }).click();
  await dlg('New leave type').getByLabel(/^Code/).fill('CL');
  await dlg('New leave type').getByLabel(/^Name/).fill('Casual Leave');
  await dlg('New leave type').getByLabel(/^Days per year/).fill('12');
  await dlg('New leave type').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Allocate this year' }).click();
  await expect(page.getByRole('status')).toContainText('Balances allocated');
  await expect(page.getByText('Casual Leave — available')).toBeVisible();
  await page.getByRole('button', { name: 'Request leave' }).click();
  await dlg('Request leave').getByLabel(/^Leave type/).selectOption({ label: 'Casual Leave' });
  await dlg('Request leave').getByLabel(/^From/).fill(leaveDay);
  await dlg('Request leave').getByLabel(/^To/).fill(leaveDay);
  await dlg('Request leave').getByLabel(/^Reason/).fill('Personal');
  await dlg('Request leave').getByRole('button', { name: 'Submit request' }).click();
  await expect(page.getByRole('row', { name: /Casual Leave.*1 day.*PENDING/ })).toBeVisible();
  // asking again for the same day is rejected with a clear message
  await page.getByRole('button', { name: 'Request leave' }).click();
  await dlg('Request leave').getByLabel(/^Leave type/).selectOption({ label: 'Casual Leave' });
  await dlg('Request leave').getByLabel(/^From/).fill(leaveDay);
  await dlg('Request leave').getByRole('button', { name: 'Submit request' }).click();
  await expect(dlg('Request leave').getByRole('alert')).toContainText(/already have leave/);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Everyone' }).click();
  await page.getByRole('button', { name: 'Review' }).click();
  await dlg('Review leave request').getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status')).toContainText('approved');
  await expect(page.getByRole('row', { name: /Casual Leave.*APPROVED/ })).toBeVisible();

  // holidays + attendance
  await page.goto('/people/holidays');
  await page.getByRole('button', { name: 'Add holiday' }).click();
  await dlg('Add holiday').getByLabel(/^Date/).fill(`${year}-08-15`);
  await dlg('Add holiday').getByLabel(/^Name/).fill('Independence Day');
  await dlg('Add holiday').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('row', { name: /Independence Day/ })).toBeVisible();
  await page.goto('/people/dashboard');
  await page.getByRole('button', { name: 'Check in' }).click();
  await expect(page.getByText('Checked in', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Check out' }).click();
  await expect(page.getByText('Checked out for today')).toBeVisible();

  // payroll for last month → finalize → my payslip
  await page.goto('/people/payroll');
  await page.getByRole('button', { name: 'Prepare payroll' }).click();
  await dlg('Prepare payroll').getByLabel(/^Month/).fill(prev);
  await dlg('Prepare payroll').getByRole('button', { name: 'Prepare' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`Payroll ${prev}`) })).toBeVisible();
  await expect(page.getByRole('row', { name: /Priya Admin.*₹30,000/ })).toBeVisible();
  await page.getByRole('button', { name: 'Finalize payroll' }).click();
  await expect(page.getByRole('status')).toContainText('Payroll finalized');
  await expect(page.getByRole('button', { name: 'Finalize payroll' })).toHaveCount(0);
  await page.goto('/people/payroll');
  await expect(page.getByRole('row', { name: new RegExp(`${prev}.*FINALIZED`) })).toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(`${prev}.*₹30,000`) }).last()).toBeVisible();
});
