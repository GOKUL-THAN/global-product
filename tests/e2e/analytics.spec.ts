import { expect, test } from '@playwright/test';
import { register, API } from './helpers';

async function api(page: any, method: string, path: string, body?: unknown) {
  const token = await page.evaluate(() => sessionStorage.getItem('gm_access'));
  const r = await page.request.fetch(API + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, data: body });
  expect(r.ok(), `${method} ${path}: ${await r.text()}`).toBeTruthy();
  return r.json();
}

test('Analytics: overview → explore trend & breakdown → CSV export → dashboard build/share/delete', async ({ page }) => {
  await register(page);
  const today = new Date().toISOString().slice(0, 10);
  // arrange real data in CRM and Desk through the API
  await api(page, 'POST', '/crm/leads', { firstName: 'Asha', lastName: 'Rao', source: 'Web' });
  await api(page, 'POST', '/crm/leads', { firstName: 'Ben', lastName: 'Cole', source: 'Referral' });
  await api(page, 'POST', '/crm/leads', { firstName: 'Chitra', lastName: 'Nair', source: 'Web' });
  await api(page, 'POST', '/desk/tickets', { subject: 'Printer broken', requesterName: 'Ravi Kumar', requesterEmail: 'ravi@c.test', priority: 'HIGH' });

  // overview shows real numbers per product
  await page.goto('/analytics/overview');
  await expect(page.getByRole('heading', { name: 'Analytics overview' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Leads created/ })).toContainText('3');
  await expect(page.getByRole('link', { name: /Open tickets/ })).toContainText('1');

  // explore: trend, then breakdown by source
  await page.getByRole('link', { name: /Leads created/ }).click();
  await expect(page.getByRole('heading', { name: /Leads created/ })).toBeVisible();
  await expect(page.getByTestId('metric-total')).toHaveText('3');
  await expect(page.getByRole('img', { name: /Leads created trend/ })).toBeVisible();
  await page.getByLabel('View').selectOption('breakdown');
  await page.getByLabel('Group by').selectOption('source');
  await expect(page.getByText('Referral').first()).toBeVisible();
  await page.getByText('Show data table').click();
  await expect(page.getByRole('row', { name: /Web\s+2/ })).toBeVisible();

  // a reversed date range is rejected by the server and shown
  await page.getByLabel('View').selectOption('trend');
  await page.getByLabel('From').fill(today);
  await page.getByLabel('To').fill('2020-01-01');
  await expect(page.getByRole('alert').filter({ hasText: /\w/ })).toContainText(/from is after to/i);
  await page.getByLabel('To').fill(today);
  await expect(page.getByTestId('metric-total')).toHaveText('3');

  // CSV export downloads a file with the data
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(dl.suggestedFilename()).toBe('crm.leads_created.csv');
  const csv = await (await import('node:fs/promises')).readFile((await dl.path())!, 'utf8');
  expect(csv).toContain('Leads created (count)'); expect(csv).toContain('Total,3');

  // save to a new dashboard (validation first)
  await page.getByRole('button', { name: 'Add to dashboard' }).click();
  const dlg = page.getByRole('dialog', { name: 'Add to dashboard' });
  await dlg.getByRole('button', { name: 'Add' }).click();
  await expect(dlg.getByRole('alert').filter({ hasText: /\w/ })).toContainText(/name for the new dashboard/i);
  await dlg.getByLabel(/^New dashboard name/).fill('Sales pulse');
  await dlg.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('status')).toContainText('Added to "Sales pulse"');

  // a second widget from Desk, appended to the same dashboard
  await page.getByLabel('Metric').selectOption('desk.open_tickets');
  await expect(page.getByTestId('metric-total')).toHaveText('1');
  await page.getByRole('button', { name: 'Add to dashboard' }).click();
  await page.getByRole('dialog', { name: 'Add to dashboard' }).getByLabel(/^Dashboard/).selectOption({ label: 'Sales pulse' });
  await page.getByRole('dialog', { name: 'Add to dashboard' }).getByLabel(/^Widget title/).fill('Tickets waiting');
  await page.getByRole('dialog', { name: 'Add to dashboard' }).getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('status')).toContainText('Added to "Sales pulse"');

  // dashboard renders both, can be shared, then deleted
  await page.goto('/analytics/dashboards');
  await page.getByRole('link', { name: 'Sales pulse' }).click();
  await expect(page.getByRole('heading', { name: 'Tickets waiting' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Leads created' })).toBeVisible();
  await page.getByRole('button', { name: 'Share with organization' }).click();
  await expect(page.getByRole('button', { name: 'Make private' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Tickets waiting' }).click();
  await expect(page.getByRole('heading', { name: 'Tickets waiting' })).toHaveCount(0);
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/analytics\/dashboards$/);
  await expect(page.getByText('No dashboards yet')).toBeVisible();
});
