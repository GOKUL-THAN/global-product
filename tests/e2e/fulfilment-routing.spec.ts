import { expect, test } from '@playwright/test';
import { alert, client, register, row, status } from './helpers';

test('Inventory fulfilment: transfer, reservation, backorder, drop ship, landed cost', async ({ page }) => {
  await register(page); const api = await client(page);
  await api('patch', '/admin/organization', { gstin: '27AAPFU0939F1ZV' });
  const main = await api('post', '/inventory/warehouses', { code: 'MAIN', name: 'Main store' }), shop = await api('post', '/inventory/warehouses', { code: 'SHOP', name: 'Shop front' });
  const mug = await api('post', '/inventory/products', { sku: 'MUG', name: 'Mug', sellPaise: 20000, costPaise: 10000 });
  const buyer = await api('post', '/inventory/partners', { kind: 'CUSTOMER', name: 'Buyer' }), maker = await api('post', '/inventory/partners', { kind: 'SUPPLIER', name: 'Maker' });
  const po = await api('post', '/inventory/purchase-orders', { supplierId: maker.id, warehouseId: main.id, lines: [{ productId: mug.id, qty: 10, unitCostPaise: 10000 }] });
  await api('post', `/inventory/purchase-orders/${po.id}/place`, {});
  await api('post', `/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: po.lines[0].id, qty: 10 }] });
  const order = async (qty: number) => { const so = await api('post', '/inventory/sales-orders', { customerId: buyer.id, warehouseId: main.id, lines: [{ productId: mug.id, qty }] }); await api('post', `/inventory/sales-orders/${so.id}/confirm`, {}); return api('get', `/inventory/sales-orders/${so.id}`); };

  await page.goto('/inventory/fulfilment');
  const dlg = page.getByRole('dialog');
  const send = async (qty: string) => {
    await page.getByRole('button', { name: 'Send stock to another warehouse' }).click();
    await dlg.getByLabel(/^From/).selectOption(main.id);
    await dlg.getByLabel(/^To \*/).selectOption(shop.id);
    await dlg.getByLabel(/^Product/).selectOption(mug.id);
    await dlg.getByLabel(/^Quantity/).fill(qty);
    await dlg.getByRole('button', { name: 'Send' }).click();
  };
  await send('99');
  await expect(dlg.getByRole('alert')).toContainText(/insufficient/i);
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await send('4');
  const transfer = row(page, 'Main store').filter({ hasText: 'Shop front' });
  await expect(transfer).toContainText('IN TRANSIT');
  await transfer.getByRole('button', { name: 'Receive' }).click();
  await expect(status(page)).toContainText('received');
  await expect(transfer).toContainText('RECEIVED');
  await expect(transfer.getByRole('button')).toHaveCount(0);

  // 6 left in Main: the first order takes 5, the second wants 3.
  const first = await order(5), second = await order(3);
  await page.reload();
  for (const [so, result] of [[first, 'Fully reserved'], [second, 'Reserved; 2 unit(s) still short']] as const) {
    await page.getByRole('button', { name: 'Reserve for an order' }).click();
    await dlg.getByLabel(/^Sales order/).selectOption(so.id);
    await dlg.getByLabel(/^Action/).selectOption('reserve');
    await dlg.getByRole('button', { name: 'Reserve' }).click();
    await expect(status(page)).toContainText(result);
  }
  await expect(row(page, second.number)).toContainText('MUG Mug');

  await page.getByRole('button', { name: 'Reserve for an order' }).click();
  await dlg.getByLabel(/^Sales order/).selectOption(second.id);
  await dlg.getByLabel(/^Action/).selectOption('release');
  await dlg.getByRole('button', { name: 'Reserve' }).click();
  await expect(status(page)).toContainText('Reservation released');
  await page.getByRole('button', { name: 'Drop ship an order' }).click();
  await dlg.getByLabel(/^Sales order/).selectOption(second.id);
  await dlg.getByLabel(/^Supplier/).selectOption(maker.id);
  await dlg.getByLabel(/^Unit cost/).fill('90');
  await dlg.getByRole('button', { name: 'Order from supplier' }).click();
  await expect(status(page)).toContainText('Drop-ship purchase order created');
  await page.getByRole('button', { name: 'Delivered to customer' }).click();
  await expect(status(page)).toContainText('marked delivered');
  expect((await api('get', `/inventory/sales-orders/${second.id}`)).status).toBe('FULFILLED');

  await page.getByRole('button', { name: 'Add landed cost' }).click();
  await dlg.getByLabel(/^Purchase order/).selectOption(po.id);
  await dlg.getByLabel(/^Freight/).fill('100');
  await dlg.getByLabel(/^Share out by/).selectOption('QUANTITY');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(status(page)).toContainText('Landed cost added');
});

test('Desk routing: team, escalation rule, ticket form, move a ticket', async ({ page }) => {
  await register(page); const api = await client(page);
  await page.goto('/desk/routing');
  const dlg = page.getByRole('dialog');
  const save = async () => { await dlg.getByRole('button', { name: 'Save' }).click(); await expect(dlg).toHaveCount(0); };
  for (const [team, category] of [['Billing team', 'Refunds'], ['Field team', 'Repairs']]) {
    await page.getByRole('button', { name: 'Add team' }).click();
    await dlg.getByLabel(/^Name/).fill(team);
    await dlg.getByLabel('Priya Admin').check();
    await dlg.getByLabel(/^Ticket categories/).fill(category);
    await save();
    await expect(row(page, team)).toContainText('Priya Admin');
  }

  await page.getByRole('button', { name: 'Add rule' }).click();
  await dlg.getByLabel(/^Name/).fill('Waiting too long');
  await dlg.getByLabel(/^When/).selectOption('OPEN_HOURS');
  await dlg.getByLabel(/^Raise priority/).selectOption('URGENT');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByRole('alert')).toContainText('how many hours');
  await dlg.getByLabel(/^Hours/).fill('24');
  await save();
  await expect(row(page, 'Waiting too long')).toContainText('priority URGENT');

  await page.getByRole('button', { name: 'Add form' }).click();
  await dlg.getByLabel(/^Name/).fill('Refund details');
  await dlg.getByLabel(/^One field per line/).fill('Order number | text\nReason | select | Late; Damaged');
  await save();
  await expect(row(page, 'Refund details')).toContainText('Order number, Reason');

  const ticket = await api('post', '/desk/tickets', { subject: 'Money back please', category: 'refunds', requesterName: 'Kim', requesterEmail: 'kim@example.test' });
  const teams = (await api('get', '/desk/teams')).items;
  const id = (name: string) => teams.find((t: any) => t.name === name).id;
  expect(ticket.teamId).toBe(id('Billing team'));
  await page.reload();
  await row(page, 'Refund details').getByRole('button', { name: 'Fill for a ticket' }).click();
  await dlg.getByLabel(/^Ticket/).selectOption(ticket.id);
  await dlg.getByLabel(/^Order number/).fill('A-100');
  await dlg.getByLabel(/^Reason/).selectOption('Late');
  await save();
  await page.getByRole('button', { name: 'Choose ticket and team' }).click();
  await dlg.getByLabel(/^Ticket/).selectOption(ticket.id);
  await dlg.getByLabel(/^Team/).selectOption(id('Field team'));
  await save();
  expect((await api('get', `/desk/tickets/${ticket.id}`)).teamId).toBe(id('Field team'));

  await row(page, 'Waiting too long').getByRole('button', { name: 'Delete' }).click();
  await expect(status(page)).toContainText('Removed');
  await expect(page.getByText('No rules')).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
});
