import { expect, test } from '@playwright/test';
import { register, API } from './helpers';

async function api(page: any, method: string, path: string, body?: unknown) {
  const token = await page.evaluate(() => sessionStorage.getItem('gm_access'));
  const r = await page.request.fetch(API + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, data: body });
  expect(r.ok(), `${method} ${path}: ${await r.text()}`).toBeTruthy();
  return r.json();
}
const ago = (n: number) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);

test('Books: import statement → auto-match → manual match → post bank charge → reconciled → lock period', async ({ page }) => {
  await register(page);
  await page.goto('/books/dashboard'); // seeds the chart of accounts
  const accts = await api(page, 'GET', '/books/accounts'); const bank = accts.find((a: any) => a.systemKey === 'BANK').id; const sales = accts.find((a: any) => a.systemKey === 'SALES').id;
  const je = (date: string, amt: number, memo: string) => api(page, 'POST', '/books/journal', { date, memo, lines: [{ accountId: bank, debitPaise: amt }, { accountId: sales, creditPaise: amt }] });
  await je(ago(6), 1000000, 'Sale one'); await je(ago(4), 250000, 'Sale two');

  await page.goto('/books/reconciliation');
  await expect(page.getByLabel('Account')).toContainText('1010');
  await expect(page.getByTestId('recon-state')).toContainText('No statement imported yet');

  // import: client-side validation first, then the real thing
  await page.getByRole('button', { name: 'Import statement' }).click();
  const dlg = page.getByRole('dialog', { name: 'Import bank statement' });
  await dlg.getByLabel(/^Statement lines/).fill('not a statement');
  await dlg.getByRole('button', { name: 'Import' }).click();
  await expect(dlg.getByRole('alert').filter({ hasText: /\w/ })).toContainText(/Line 1/);
  await dlg.getByLabel(/^Statement lines/).fill(`date,description,reference,amount\n${ago(6)},NEFT Zenith,N1,10000.00\n${ago(3)},Deposit,R2,2500.00\n${ago(1)},SMS charges,,-236.00`);
  await dlg.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByRole('status')).toContainText('Imported 3 line(s)');
  await expect(page.getByTestId('recon-state')).toContainText('3 statement line(s) still need matching');

  // auto-match takes both ledger-backed lines (each has exactly one candidate)
  await page.getByRole('button', { name: 'Auto-match' }).click();
  await expect(page.getByRole('status')).toContainText('Auto-matched 2; 1 left');
  await expect(page.getByText('SMS charges', { exact: true })).toBeVisible();
  await expect(page.getByText('NEFT Zenith', { exact: true })).toHaveCount(0);

  // post the bank charge as an entry (validation: needs the other account)
  await page.getByRole('button', { name: 'Post entry for SMS charges' }).click();
  const post = page.getByRole('dialog', { name: 'Post entry for statement line' });
  const options = await post.getByLabel(/^Other account/).locator('option').allTextContents();
  const exp = options.find((o) => /5\d\d\d ·/.test(o) && !/Cost of|Salary|Payroll|Inventory/.test(o)) ?? options.find((o) => /^5/.test(o))!;
  await post.getByLabel(/^Other account/).selectOption({ label: exp });
  await post.getByRole('button', { name: 'Post & match' }).click();
  await expect(page.getByRole('status')).toContainText(/Posted JE-\d+ and matched/);
  await expect(page.getByTestId('recon-state')).toContainText('Every statement line is matched');
  await page.getByRole('button', { name: 'Matched', exact: true }).click();
  await expect(page.getByText('SMS charges', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Unmatch SMS charges' }).click();
  await expect(page.getByRole('status')).toContainText('Unmatched');
  await expect(page.getByTestId('recon-state')).toContainText('1 statement line(s) still need matching');
  await page.getByRole('button', { name: 'Unmatched', exact: true }).click();
  await page.getByRole('button', { name: 'Find match for SMS charges' }).click(); // the entry we posted is now a candidate
  await page.getByRole('dialog', { name: 'Find match' }).getByRole('button', { name: /^Match JE-/ }).click();
  await expect(page.getByRole('status')).toContainText('Matched.');
  await expect(page.getByTestId('recon-state')).toContainText('Every statement line is matched');

  // period close
  await page.goto('/books/period-close');
  await expect(page.getByTestId('lock-state')).toHaveText('Not locked');
  await page.getByLabel('Lock through').fill(ago(5));
  await page.getByRole('button', { name: 'Set lock' }).click();
  await expect(page.getByRole('status')).toContainText(`locked through ${ago(5)}`);
  await expect(page.getByTestId('lock-state')).toHaveText(ago(5));
  // a back-dated posting is now refused by the server
  const token = await page.evaluate(() => sessionStorage.getItem('gm_access'));
  const r = await page.request.post(API + '/books/journal', { headers: { Authorization: `Bearer ${token}` }, data: { date: ago(6), memo: 'late', lines: [{ accountId: bank, debitPaise: 1 }, { accountId: sales, creditPaise: 1 }] } });
  expect(r.status()).toBe(400); expect(await r.text()).toMatch(/locked through/);
  // reopening needs a reason
  await page.getByLabel('Lock through').fill(ago(9));
  await page.getByRole('button', { name: 'Set lock' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\w/ })).toContainText(/reason/i);
  await page.getByLabel('Reason').fill('Missed an invoice');
  await page.getByRole('button', { name: 'Set lock' }).click();
  await expect(page.getByTestId('lock-state')).toHaveText(ago(9));
});
