import { expect, test } from '@playwright/test';
import { PW, register, API } from './helpers';


test('Integration: won CRM deal and stock movements flow into Books; failures are visible and retryable', async ({ page, request }) => {
  const email = await register(page);
  const tok = (await (await request.post(`${API}/auth/login`, { data: { email, password: PW } })).json()).accessToken as string;
  const h = { Authorization: `Bearer ${tok}` };
  const post = async (url: string, data: any = {}) => { const r = await request.post(`${API}${url}`, { data, headers: h }); expect(r.status(), await r.text()).toBe(201); return r.json(); };

  // CRM deal won while Books has no GSTIN yet → delivery fails and is surfaced to the admin
  const acc = await post('/crm/accounts', { name: 'Zenith Industries' });
  const deal = await post('/crm/deals', { name: 'Annual contract', amountPaise: 1000000, accountId: acc.id, stage: 'PROPOSAL' });
  await post(`/crm/deals/${deal.id}/stage`, { stage: 'WON' });
  await page.goto('/admin/integration');
  await expect(async () => { await page.reload(); await expect(page.getByRole('cell', { name: 'crm.deal.won' })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 15000 });
  await expect(page.getByRole('cell', { name: /GSTIN/ })).toBeVisible();

  // fix the cause in the UI, then retry from the UI
  await page.goto('/admin/organization');
  await page.getByLabel('GSTIN', { exact: true }).fill('27AAPFU0939F1ZV');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await page.goto('/admin/integration');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('No failed events')).toBeVisible();

  await page.goto('/books/invoices');
  await expect(async () => { await page.reload(); await expect(page.getByRole('cell', { name: 'Zenith Industries' })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 15000 });
  await expect(page.getByRole('row', { name: /Zenith Industries.*₹11,800.*DRAFT/ })).toBeVisible();

  // inventory: receive stock and ship an order → Books journals + draft invoice
  const wh = await post('/inventory/warehouses', { code: 'MAIN', name: 'Main' });
  const prod = await post('/inventory/products', { sku: 'WID', name: 'Widget', costPaise: 10000, sellPaise: 15000 });
  const sup = await post('/inventory/partners', { kind: 'SUPPLIER', name: 'Supplier' });
  const cust = await post('/inventory/partners', { kind: 'CUSTOMER', name: 'Retail Buyer' });
  const po = await post('/inventory/purchase-orders', { supplierId: sup.id, warehouseId: wh.id, lines: [{ productId: prod.id, qty: 20, unitCostPaise: 10000 }] });
  await post(`/inventory/purchase-orders/${po.id}/place`); await post(`/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: po.lines[0].id, qty: 20 }] });
  const so = await post('/inventory/sales-orders', { customerId: cust.id, warehouseId: wh.id, lines: [{ productId: prod.id, qty: 5, unitPricePaise: 15000 }] });
  await post(`/inventory/sales-orders/${so.id}/confirm`); await post(`/inventory/sales-orders/${so.id}/fulfil`, { lines: [{ lineId: so.lines[0].id, qty: 5 }] });

  await page.goto('/books/reports');
  await expect(async () => { await page.reload(); await expect(page.getByRole('row', { name: /1300 Inventory.*₹1,500/ })).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 15000 }); // 15 units × ₹100
  await expect(page.getByRole('row', { name: /5000 Cost of Goods Sold.*₹500/ })).toBeVisible();
  await expect(page.getByText(/Total ✓/)).toBeVisible();
  await page.goto('/books/invoices');
  await expect(page.getByRole('row', { name: /Retail Buyer.*DRAFT/ })).toBeVisible();
  await page.goto('/inventory/reports');
  await expect(page.getByRole('row', { name: /^Total \(Weighted average cost\)/ })).toContainText('₹1,500'); // GL and stock valuation agree
});
