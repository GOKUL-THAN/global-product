import { expect, test } from '@playwright/test';
import { alert, register } from './helpers';

test('Books: org GSTIN → customers → invoice (GST) → issue → payment → bill → reports reconcile', async ({ page }) => {
  await register(page);

  // Books needs the org GSTIN before tax documents
  await page.goto('/books/invoices/new');
  await page.getByLabel(/Customer/).waitFor();
  await page.goto('/admin/organization');
  await page.getByLabel('GSTIN', { exact: true }).fill('27AAPFU0939F1ZV');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();

  // parties
  await page.goto('/books/customers');
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel(/^Name/).fill('Pune Traders');
  await page.getByLabel('State code (2 digits, from GSTIN if blank)').fill('27');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Pune Traders' })).toBeVisible();
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel(/^Name/).fill('Bengaluru Retail');
  await page.getByLabel('GSTIN', { exact: true }).fill('29AABCU9603R1ZX');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Bengaluru Retail' })).toBeVisible();
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel(/^Name/).fill('Bad GSTIN Ltd');
  await page.getByLabel('GSTIN', { exact: true }).fill('123');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(alert(page)).toContainText('Invalid GSTIN');
  await page.getByRole('button', { name: 'Cancel' }).click();

  // invoice: intra-state shows CGST+SGST in the preview
  await page.goto('/books/invoices/new');
  await page.getByLabel(/Customer/).selectOption({ label: 'Pune Traders' });
  await page.getByLabel('Description 1').fill('Consulting');
  await page.getByLabel('Quantity 1').fill('2');
  await page.getByLabel('Rate 1').fill('500');
  const totals = page.getByLabel('Totals preview');
  await expect(totals).toContainText('CGST'); await expect(totals).toContainText('₹1,180');
  await page.getByLabel(/Customer/).selectOption({ label: 'Bengaluru Retail' });
  await expect(totals).toContainText('IGST');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page).toHaveURL(/\/books\/invoices\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { name: /\(draft\)/ })).toBeVisible();
  await expect(page.getByText('IGST')).toBeVisible();

  // issue → numbered, then pay partially
  await page.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(page.getByRole('heading', { name: /INV-00001/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Record payment' }).click();
  await page.getByLabel('Amount (₹)').fill('400');
  await page.getByLabel('Deposit to').selectOption({ label: '1010 Bank Account' });
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(page.getByText('PARTIAL')).toBeVisible();
  await page.getByRole('button', { name: 'Record payment' }).click();
  await page.getByLabel('Amount (₹)').fill('9999');
  await page.getByLabel('Deposit to').selectOption({ label: '1010 Bank Account' });
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(alert(page)).toContainText('exceeds the outstanding');
  await page.getByRole('button', { name: 'Cancel' }).click();

  // vendor bill with input GST
  await page.goto('/books/vendors');
  await page.getByRole('button', { name: 'New vendor' }).click();
  await page.getByLabel(/^Name/).fill('Office Landlord');
  await page.getByLabel('State code (2 digits, from GSTIN if blank)').fill('27');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.goto('/books/bills/new');
  await page.getByLabel(/Vendor \*/).selectOption({ label: 'Office Landlord' });
  await page.getByLabel(/Expense account/).selectOption({ label: '5100 Rent' });
  await page.getByLabel('Description 1').fill('December rent');
  await page.getByLabel('Rate 1').fill('1000');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('button', { name: 'Approve bill' }).click();
  await expect(page.getByRole('heading', { name: /BILL-00001/ })).toBeVisible();

  // reports reconcile
  await page.goto('/books/reports');
  await expect(page.getByText(/Total ✓/)).toBeVisible();
  await page.getByLabel('Report').selectOption('balance-sheet');
  await expect(page.getByText(/Liabilities \+ equity ✓/)).toBeVisible();
  await page.getByLabel('Report').selectOption('gst-summary');
  await expect(page.getByRole('row', { name: /Output tax/ })).toContainText('₹180');   // 18% of ₹1,000 (IGST)
  await expect(page.getByRole('row', { name: /Input tax credit/ })).toContainText('₹90'); // CGST 90 + SGST 90
  await expect(page.getByRole('row', { name: /Net GST payable/ })).toContainText('₹0');
  await page.getByLabel('Report').selectOption('profit-loss');
  await expect(page.getByRole('row', { name: /Net profit/ })).toContainText('₹0');

  await page.goto('/books/dashboard');
  await expect(page.getByText('Receivables')).toBeVisible();
  await expect(page.getByText('₹780').first()).toBeVisible(); // 1,180 − 400
});

test('Books: manual journal must balance; void invoice reverses', async ({ page }) => {
  await register(page);
  await page.goto('/admin/organization');
  await page.getByLabel('GSTIN', { exact: true }).fill('27AAPFU0939F1ZV');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();

  await page.goto('/books/journal');
  await page.getByRole('button', { name: 'Manual entry' }).click();
  await page.getByLabel('Memo').fill('Opening capital');
  await page.getByLabel('Account 1').selectOption({ label: '1010 Bank Account' });
  await page.getByLabel('Debit 1').fill('5000');
  await page.getByLabel('Account 2').selectOption({ label: '3000 Owner\'s Equity' });
  await page.getByLabel('Credit 2').fill('4000');
  await expect(page.getByRole('button', { name: 'Post' })).toBeDisabled();
  await page.getByLabel('Credit 2').fill('5000');
  await expect(page.getByText('✓ balanced')).toBeVisible();
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText('Opening capital')).toBeVisible();

  await page.goto('/books/customers');
  await page.getByRole('button', { name: 'New customer' }).click();
  await page.getByLabel(/^Name/).fill('Void Co');
  await page.getByLabel('State code (2 digits, from GSTIN if blank)').fill('27');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.goto('/books/invoices/new');
  await page.getByLabel(/Customer/).selectOption({ label: 'Void Co' });
  await page.getByLabel('Description 1').fill('Thing');
  await page.getByLabel('Rate 1').fill('100');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(page.getByRole('heading', { name: /INV-00001/ })).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Void' }).click();
  await expect(page.getByText('VOID', { exact: true })).toBeVisible();
  await page.goto('/books/dashboard');
  await expect(page.getByText('Receivables').locator('xpath=preceding-sibling::div')).toHaveText('₹0');
});
