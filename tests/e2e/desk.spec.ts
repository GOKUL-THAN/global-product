import { expect, test } from '@playwright/test';
import { register } from './helpers';

test('Desk: SLA → canned reply → ticket → note → reply & resolve → reopen → close → KB → reports', async ({ page }) => {
  await register(page);
  const dlg = (name: string) => page.getByRole('dialog', { name });

  // settings: SLA validation, then a canned reply
  await page.goto('/desk/settings');
  await page.getByLabel('HIGH first response minutes').fill('500');
  await page.getByLabel('HIGH resolution minutes').fill('100');
  await page.getByRole('button', { name: 'Save SLA policies' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\w/ })).toContainText(/shorter than first-response/i);
  await page.getByLabel('HIGH first response minutes').fill('30');
  await page.getByLabel('HIGH resolution minutes').fill('120');
  await page.getByRole('button', { name: 'Save SLA policies' }).click();
  await expect(page.getByRole('status')).toContainText('SLA policies saved');
  await page.getByRole('button', { name: 'New canned reply' }).click();
  await dlg('New canned reply').getByLabel(/^Name/).fill('Reset steps');
  await dlg('New canned reply').getByLabel(/^Text/).fill('Please use the Forgot password link on the login page.');
  await dlg('New canned reply').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Reset steps')).toBeVisible();

  // ticket (validation first)
  await page.goto('/desk/tickets');
  await page.getByRole('button', { name: 'New ticket' }).click();
  await dlg('New ticket').getByLabel(/^Subject/).fill('No');
  await dlg('New ticket').getByLabel(/^Requester name/).fill('Ravi Kumar');
  await dlg('New ticket').getByLabel(/^Requester email/).fill('ravi@customer.test');
  await dlg('New ticket').getByRole('button', { name: 'Save' }).click();
  await expect(dlg('New ticket').getByRole('alert')).toBeVisible();
  await dlg('New ticket').getByLabel(/^Subject/).fill('Cannot log in');
  await dlg('New ticket').getByLabel(/^Priority/).selectOption('HIGH');
  await dlg('New ticket').getByLabel(/^Description/).fill('I get an error on the login page');
  await dlg('New ticket').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: /Cannot log in/ })).toBeVisible();
  await expect(page.getByText('TKT-00001')).toBeVisible();
  await expect(page.getByText('I get an error on the login page')).toBeVisible();

  // can't resolve before replying
  await page.getByLabel('Status', { exact: true }).selectOption('RESOLVED');
  await expect(page.getByRole('alert').filter({ hasText: /\w/ })).toContainText('Reply to the customer before resolving');

  // note, then reply using the canned text and resolve
  await page.getByLabel('Message type').selectOption('NOTE');
  await page.getByLabel('Message', { exact: true }).fill('Looks like a locked account');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText('Looks like a locked account')).toBeVisible();
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue(''); // sent: the box empties only then
  await page.getByLabel('Message type').selectOption('REPLY');
  await page.getByLabel('Insert canned reply').selectOption({ label: 'Reset steps' });
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue(/Forgot password/);
  await page.getByLabel('Set status after reply').selectOption('RESOLVED');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByText(/Priya Admin · Reply sent to customer/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /RESOLVED/ })).toBeVisible();
  await expect(page.getByText(/first response/i).first()).toBeVisible();

  // customer replies → ticket reopens; assign to me
  await page.getByLabel('Message type').selectOption('CUSTOMER');
  await page.getByLabel('Message', { exact: true }).fill('Still cannot log in');
  await page.getByRole('button', { name: 'Log customer reply' }).click();
  await expect(page.getByRole('heading', { name: /OPEN/ })).toBeVisible();
  await page.getByLabel('Assignee').selectOption({ index: 1 });
  await expect(page.getByLabel('Assignee')).not.toHaveValue('');
  await page.getByLabel('Status', { exact: true }).selectOption('RESOLVED');
  await expect(page.getByRole('heading', { name: /RESOLVED/ })).toBeVisible();
  await page.getByLabel('Status', { exact: true }).selectOption('CLOSED');
  await expect(page.getByRole('heading', { name: /CLOSED/ })).toBeVisible();
  await expect(page.getByText('This ticket is closed')).toBeVisible();
  await expect(page.getByLabel('Message', { exact: true })).toHaveCount(0);

  // lists and dashboard
  await page.goto('/desk/tickets');
  await page.getByRole('tab', { name: 'All' }).click();
  await expect(page.getByRole('row', { name: /TKT-00001.*Cannot log in.*CLOSED/ })).toBeVisible();
  await page.goto('/desk/dashboard');
  await expect(page.getByText('Open tickets')).toBeVisible();

  // knowledge base
  await page.goto('/desk/knowledge');
  await page.getByRole('button', { name: 'New article' }).click();
  await dlg('New article').getByLabel(/^Title/).fill('Resetting your password');
  await dlg('New article').getByLabel(/^Content/).fill('Click Forgot password on the login page.');
  await dlg('New article').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('DRAFT')).toBeVisible();
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('PUBLISHED')).toBeVisible();

  await page.goto('/desk/reports');
  await expect(page.getByText('Tickets created')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Priya Admin' })).toBeVisible();
});
