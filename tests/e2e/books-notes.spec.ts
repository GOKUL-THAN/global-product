import { expect, Page, test } from '@playwright/test';
import { register, API } from './helpers';

/** Calls the API with the signed-in session to arrange test data quickly; the behaviour under test is driven through the UI. */
const api = (page: Page, method: string, path: string, body?: unknown) => page.evaluate(async ({ API, method, path, body }) => {
  const r = await fetch(`${API}${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${sessionStorage.getItem('gm_access')}` }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${await r.text()}`); return r.json();
}, { API, method, path, body });

test('Books: credit note → void, bill from PO (GRNI), salary payment', async ({ page }) => {
  await register(page);
  const dlg = (name: string) => page.getByRole('dialog', { name });
  const today = new Date().toISOString().slice(0, 10);
  const n = new Date(); const month = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  await api(page, 'PATCH', '/admin/organization', { gstin: '27AAPFU0939F1ZV' });

  // arrange: an issued invoice of ₹1,000 + 18% GST
  const cust = await api(page, 'POST', '/books/parties', { kind: 'CUSTOMER', name: 'Pune Traders', stateCode: '27' });
  const inv = await api(page, 'POST', '/books/invoices', { customerId: cust.id, issueDate: today, dueDate: today, lines: [{ description: 'Consulting', quantity: 1, ratePaise: 100000, gstRate: 18 }] });
  await api(page, 'POST', `/books/invoices/${inv.id}/send`);

  // credit note ₹100 + 18% = ₹118
  await page.goto('/books/credit-notes');
  await page.getByRole('button', { name: 'New credit note' }).click();
  await dlg('New credit note').getByLabel(/^Reason/).fill('Discount');
  await dlg('New credit note').getByLabel(/^Line description/).fill('Goodwill discount');
  await dlg('New credit note').getByLabel(/^Rate/).fill('5000'); // more than outstanding
  await dlg('New credit note').getByRole('button', { name: 'Issue note' }).click();
  await expect(dlg('New credit note').getByRole('alert')).toContainText(/exceeds the outstanding/i);
  await dlg('New credit note').getByLabel(/^Rate/).fill('100');
  await dlg('New credit note').getByRole('button', { name: 'Issue note' }).click();
  await expect(page.getByRole('row', { name: /CN-00001.*Pune Traders.*₹118.*ISSUED/ })).toBeVisible();
  await page.goto(`/books/invoices/${inv.id}`);
  await expect(page.getByText('Credit notes', { exact: true })).toBeVisible();
  await expect(page.getByText('Balance due').locator('..')).toContainText('₹1,062');
  await page.goto('/books/credit-notes');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Void' }).click();
  await expect(page.getByRole('status')).toContainText('CN-00001 voided');
  await expect(page.getByRole('row', { name: /CN-00001.*VOID/ })).toBeVisible();

  // arrange: PO of 10 × ₹100, 6 received
  const wh = await api(page, 'POST', '/inventory/warehouses', { code: 'W', name: 'Main' });
  const prod = await api(page, 'POST', '/inventory/products', { sku: 'WID', name: 'Widget', costPaise: 10000, hsn: '8471', gstRate: 18 });
  const sup = await api(page, 'POST', '/inventory/partners', { kind: 'SUPPLIER', name: 'Widget Supplies' });
  const po = await api(page, 'POST', '/inventory/purchase-orders', { supplierId: sup.id, warehouseId: wh.id, lines: [{ productId: prod.id, qty: 10, unitCostPaise: 10000 }] });
  await api(page, 'POST', `/inventory/purchase-orders/${po.id}/place`);
  await api(page, 'POST', `/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: po.lines[0].id, qty: 6 }] });

  await page.goto('/books/po-bills');
  await expect(page.getByRole('row', { name: /Widget Supplies.*WID × 6.*₹600/ })).toBeVisible();
  await page.getByRole('button', { name: 'Create bill' }).click();
  await dlg(/^Bill PO-/).getByLabel(/^Vendor invoice number/).fill('WS-501');
  await dlg(/^Bill PO-/).getByRole('button', { name: 'Create draft bill' }).click();
  await expect(page.getByRole('heading', { name: /Bill \(draft\)/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0); // PO bills are fixed
  await page.getByRole('button', { name: 'Approve bill' }).click();
  await expect(page.getByRole('heading', { name: /BILL-00001/ })).toBeVisible();
  await page.goto('/books/po-bills');
  await expect(page.getByText('Nothing to bill')).toBeVisible();
  await page.goto('/books/reports');
  await page.getByLabel('Report').selectOption('grni');
  await expect(page.getByText('Unbilled on purchase orders')).toBeVisible();

  // arrange: a finalized payroll run, then pay it from the bank
  await api(page, 'POST', '/people/employees', { fullName: 'Asha Rao', email: `asha${Date.now()}@example.test`, joinDate: '2020-01-01', monthlyGrossPaise: 3000000 });
  const run = await api(page, 'POST', '/people/payroll', { month });
  await api(page, 'POST', `/people/payroll/${run.id}/finalize`);
  await page.goto('/books/salary');
  await expect(async () => { await page.reload(); await expect(page.getByRole('button', { name: 'Record payment' })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 15000 });
  await page.getByRole('button', { name: 'Record payment' }).click();
  await dlg(/^Pay salaries/).getByLabel(/^Paid from/).selectOption({ label: '1010 Bank Account' });
  await dlg(/^Pay salaries/).getByLabel(/^Reference/).fill('NEFT-1');
  await dlg(/^Pay salaries/).getByRole('button', { name: 'Record payment' }).click();
  await expect(page.getByRole('row', { name: new RegExp(`${month}.*₹30,000.*Paid.*NEFT-1`) })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record payment' })).toHaveCount(0);
});
