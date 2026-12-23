import { expect, test } from '@playwright/test';
import { alert, register } from './helpers';

const inDays = (n: number) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);

test('Inventory: warehouse → products → PO receive → stock ops → SO shipping → reports', async ({ page }) => {
  await register(page);
  const dlg = (name: string) => page.getByRole('dialog', { name });

  // warehouse
  await page.goto('/inventory/warehouses');
  await page.getByRole('button', { name: 'New warehouse' }).click();
  await dlg('New warehouse').getByLabel(/^Code/).fill('MAIN');
  await dlg('New warehouse').getByLabel(/^Name/).fill('Main Warehouse');
  await dlg('New warehouse').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Main Warehouse' })).toBeVisible();

  // products (+ duplicate SKU rejected, invalid SKU rejected by the server)
  await page.goto('/inventory/products');
  const addProduct = async (sku: string, name: string, tracking: string, extra: Record<string, string> = {}) => {
    await page.getByRole('button', { name: 'New product' }).click();
    const d = dlg('New product');
    await d.getByLabel(/^SKU/).fill(sku); await d.getByLabel(/^Name/).fill(name);
    await d.getByLabel(/^Tracking/).selectOption(tracking);
    await d.getByLabel(/^Cost price/).fill('100'); await d.getByLabel(/^Selling price/).fill('150');
    for (const [l, v] of Object.entries(extra)) await d.getByLabel(l).fill(v);
    await d.getByRole('button', { name: 'Save' }).click();
    return d;
  };
  await addProduct('WID-1', 'Widget', 'NONE', { 'Reorder level': '20', 'Reorder quantity': '50' });
  await expect(page.getByRole('cell', { name: 'Widget' })).toBeVisible();
  const d = await addProduct('WID-1', 'Duplicate', 'NONE');
  await expect(d.getByRole('alert')).toContainText('SKU already exists');
  await d.getByRole('button', { name: 'Cancel' }).click();
  const bad = await addProduct('bad sku!', 'Nope', 'NONE');
  await expect(bad.getByRole('alert')).toContainText(/sku/i);
  await bad.getByRole('button', { name: 'Cancel' }).click();
  await addProduct('MED-1', 'Syrup', 'BATCH');
  await expect(page.getByRole('cell', { name: 'Syrup' })).toBeVisible();

  // partners
  await page.goto('/inventory/partners');
  await page.getByRole('button', { name: 'New partner' }).click();
  await dlg('New partner').getByLabel(/^Name/).fill('Acme Supplier');
  await dlg('New partner').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Acme Supplier' })).toBeVisible();
  await page.getByLabel('Partner type').selectOption('CUSTOMER');
  await page.getByRole('button', { name: 'New partner' }).click();
  await dlg('New partner').getByLabel(/^Name/).fill('Retail Buyer');
  await dlg('New partner').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Retail Buyer' })).toBeVisible();

  // purchase order: draft → place → receive
  await page.goto('/inventory/orders/purchase');
  await page.getByRole('button', { name: 'New purchase order' }).click();
  const po = dlg('New purchase order');
  await po.getByLabel('supplier').selectOption({ label: 'Acme Supplier' });
  await po.getByLabel('Warehouse').selectOption({ label: 'MAIN – Main Warehouse' });
  await po.getByLabel('Product 1').selectOption({ label: 'WID-1 – Widget' });
  await po.getByLabel('Quantity 1').fill('30');
  await expect(po.getByText('Total ₹3,000')).toBeVisible(); // unit cost defaulted from the product
  await po.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('link', { name: '(draft)' }).click();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('heading', { name: /PO-00001/ })).toBeVisible();
  await page.getByRole('button', { name: 'Receive goods' }).click();
  await dlg('Receive goods').getByLabel('Quantity WID-1').fill('31');
  await dlg('Receive goods').getByRole('button', { name: 'Confirm' }).click();
  await expect(alert(page)).toContainText('more than ordered');
  await dlg('Receive goods').getByLabel('Quantity WID-1').fill('30');
  await dlg('Receive goods').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('heading', { name: /RECEIVED/ })).toBeVisible();

  // stock: batch receipt, then issue (with insufficient-stock rejection)
  await page.goto('/inventory/stock');
  await expect(page.getByRole('row', { name: /WID-1.*30 pcs/ })).toBeVisible();
  await page.getByRole('button', { name: 'Receive stock' }).click();
  const rc = dlg('Receive stock');
  await rc.getByLabel(/^Warehouse/).selectOption({ label: 'MAIN – Main Warehouse' });
  await rc.getByLabel(/^Product/).selectOption({ label: 'MED-1 – Syrup (batch)' });
  await rc.getByLabel(/^Quantity/).fill('10');
  await rc.getByRole('button', { name: 'Receive' }).click();
  await expect(alert(page)).toContainText('requires batchNo'); // batch-tracked products need a batch
  await rc.getByLabel(/^Batch no/).fill('B-1'); await rc.getByLabel('Expiry date').fill(inDays(10));
  await rc.getByRole('button', { name: 'Receive' }).click();
  await expect(page.getByRole('status')).toContainText('Stock received');
  await expect(page.getByRole('row', { name: /MED-1.*10 pcs/ })).toBeVisible();

  await page.getByRole('button', { name: 'Issue stock' }).click();
  const is = dlg('Issue stock');
  await is.getByLabel(/^Warehouse/).selectOption({ label: 'MAIN – Main Warehouse' });
  await is.getByLabel(/^Product/).selectOption({ label: 'WID-1 – Widget' });
  await is.getByLabel(/^Quantity/).fill('100');
  await is.getByRole('button', { name: 'Issue' }).click();
  await expect(is.getByRole('alert')).toContainText('Insufficient stock');
  await is.getByLabel(/^Quantity/).fill('25');
  await is.getByRole('button', { name: 'Issue' }).click();
  await expect(page.getByRole('row', { name: /WID-1.*5 pcs.*Low/ })).toBeVisible(); // 5 ≤ reorder level 20
  await page.getByLabel('Low stock only').check();
  await expect(page.getByRole('row', { name: /MED-1/ })).toHaveCount(0);

  // sales order: ship more than stock fails and leaves the order untouched; ship what exists
  await page.goto('/inventory/orders/sales');
  await page.getByRole('button', { name: 'New sales order' }).click();
  const so = dlg('New sales order');
  await so.getByLabel('customer').selectOption({ label: 'Retail Buyer' });
  await so.getByLabel('Warehouse').selectOption({ label: 'MAIN – Main Warehouse' });
  await so.getByLabel('Product 1').selectOption({ label: 'WID-1 – Widget' });
  await so.getByLabel('Quantity 1').fill('10');
  await so.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('link', { name: '(draft)' }).click();
  await page.getByRole('button', { name: 'Confirm order' }).click();
  await expect(page.getByRole('heading', { name: /SO-00001/ })).toBeVisible();
  await page.getByRole('button', { name: 'Ship goods' }).click();
  await dlg('Ship goods').getByLabel('Quantity WID-1').fill('10');
  await dlg('Ship goods').getByRole('button', { name: 'Confirm' }).click();
  await expect(dlg('Ship goods').getByRole('alert')).toContainText('Insufficient stock');
  await dlg('Ship goods').getByLabel('Quantity WID-1').fill('5');
  await dlg('Ship goods').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('heading', { name: /PARTIAL/ })).toBeVisible();

  // ledger, reports, dashboard
  await page.goto('/inventory/movements');
  await expect(page.getByRole('cell', { name: 'RECEIPT' }).first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'ISSUE' }).first()).toBeVisible();
  await page.goto('/inventory/reports');
  await expect(page.getByRole('row', { name: /^Total \(Weighted average cost\)/ })).toContainText('₹1,000'); // only the 10 syrup × ₹100 remain
  await page.getByLabel('Report').selectOption('expiring');
  await expect(page.getByRole('row', { name: /MED-1.*B-1/ })).toBeVisible();
  await page.getByLabel('Report').selectOption('reorder');
  await expect(page.getByRole('row', { name: /WID-1.*Widget/ })).toBeVisible(); // 0 on hand ≤ reorder level 20
  await page.getByRole('button', { name: 'Create PO' }).click();
  await expect(page.getByRole('status')).toContainText('Draft purchase order created for WID-1');
  await page.goto('/inventory/orders/purchase');
  await expect(page.getByRole('cell', { name: 'DRAFT', exact: true })).toBeVisible();
  await page.goto('/inventory/dashboard');
  await expect(page.getByText('Low-stock products')).toBeVisible();
  await expect(page.getByText('WID-1 · Widget')).toBeVisible();
});
