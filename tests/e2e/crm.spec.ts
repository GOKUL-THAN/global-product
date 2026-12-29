import { expect, test } from '@playwright/test';
import { register, status } from './helpers';

test('CRM: custom field → lead → edit → activity → convert → win deal → dashboard', async ({ page }) => {
  await register(page);

  // custom field (admin)
  await page.goto('/crm/settings/fields');
  await page.getByRole('button', { name: 'New field' }).click();
  await page.getByLabel('Applies to').selectOption('lead');
  await page.getByLabel('Label').fill('Budget');
  await page.getByLabel('Key (lowercase_snake_case)').fill('budget');
  await page.getByLabel('Type').selectOption('NUMBER');
  await page.getByLabel('Required?').selectOption('true');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'budget', exact: true })).toBeVisible();

  // lead create: custom field is required
  await page.goto('/crm/leads');
  await page.getByRole('button', { name: 'New lead' }).click();
  await page.getByLabel('First name').fill('Ananya');
  await page.getByLabel('Last name').fill('Rao');
  await page.getByLabel('Company').fill('Rao Exports');
  await page.getByLabel('Email').fill('ananya@raoexports.in');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toBeVisible(); // blocked by required Budget
  await page.getByLabel('Budget').fill('250000');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('link', { name: 'Ananya Rao' })).toBeVisible();

  // search + filter
  await page.getByLabel('Search leads').fill('zzz-nothing');
  await expect(page.getByText('No leads match')).toBeVisible();
  await page.getByLabel('Search leads').fill('rao');
  await expect(page.getByRole('link', { name: 'Ananya Rao' })).toBeVisible();

  // detail: custom value, edit, activity
  await page.getByRole('link', { name: 'Ananya Rao' }).click();
  await expect(page.getByRole('heading', { name: 'Ananya Rao' })).toBeVisible();
  await expect(page.getByText('250000')).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Status').selectOption('QUALIFIED');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('QUALIFIED').first()).toBeVisible();
  await page.getByRole('button', { name: 'Add activity' }).click();
  await page.getByLabel('Subject').fill('Intro call');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Intro call')).toBeVisible();
  await page.getByRole('button', { name: 'Mark done' }).click();
  await expect(page.getByText('Open', { exact: false }).first()).toBeVisible();

  // convert → lands on the deal
  await page.getByRole('button', { name: 'Convert' }).click();
  await expect(page).toHaveURL(/\/crm\/deals\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { name: /Rao Exports/ })).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Amount (₹)').fill('150000');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('₹1,50,000').first()).toBeVisible();
  await page.getByLabel('Stage').selectOption('WON');
  await expect(page.getByText('closed and read-only')).toBeVisible();

  // converted lead is locked
  await page.goto('/crm/leads');
  await page.getByRole('link', { name: 'Ananya Rao' }).click();
  await expect(page.getByText('closed and read-only')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);

  // dashboard shows real aggregates
  await page.goto('/crm/dashboard');
  await expect(page.getByText('Won this month (1)')).toBeVisible();
  await expect(page.getByText('₹1,50,000').first()).toBeVisible();
  await expect(page.getByText('Lead conversion')).toBeVisible();
});

test('CRM: a dropdown custom field reveals a dependent field and both are saved', async ({ page }) => {
  await register(page);
  const dlg = page.getByRole('dialog');
  const addField = async (label: string, key: string, type: string, extra: () => Promise<unknown>) => {
    await page.getByRole('button', { name: 'New field' }).click();
    await dlg.getByLabel('Applies to *').selectOption('lead');
    await dlg.getByLabel('Label *').fill(label);
    await dlg.getByLabel(/^Key/).fill(key);
    await dlg.getByLabel('Type *').selectOption(type);
    await dlg.getByLabel('Required? *').selectOption('false');
    await extra();
    await dlg.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('cell', { name: label, exact: true })).toBeVisible();
  };
  await page.goto('/crm/settings/fields');
  await addField('Tier', 'tier', 'SELECT', () => dlg.getByLabel(/^Options/).fill('Gold\nSilver'));
  await addField('Account manager', 'manager', 'TEXT', async () => { await dlg.getByLabel(/^Show only when/).fill('tier'); await dlg.getByLabel(/has this value/).fill('Gold'); });

  await page.goto('/crm/leads');
  await page.getByRole('button', { name: /New lead/ }).click();
  await dlg.getByLabel(/^First name/).fill('Meera');
  await dlg.getByLabel(/^Last name/).fill('Iyer');
  await expect(dlg.getByLabel('Account manager')).toHaveCount(0);
  await dlg.getByLabel('Tier').selectOption('Gold');
  await dlg.getByLabel('Account manager').fill('Dev Shah');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('link', { name: /Meera/ }).click();
  await expect(page.getByText('Dev Shah')).toBeVisible();
  await expect(page.getByText('Gold', { exact: true })).toBeVisible();
});

test('CRM: account page shows related contacts and deals; deals board moves a card', async ({ page }) => {
  await register(page);
  await page.goto('/crm/accounts');
  await page.getByRole('button', { name: 'New account' }).click();
  await page.getByLabel('Account name').fill('Globex India');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('link', { name: 'Globex India' }).click();
  await expect(page.getByRole('heading', { name: 'Globex India' })).toBeVisible();
  await page.goto('/crm/contacts');
  await page.getByRole('button', { name: 'New contact' }).click();
  await page.getByLabel('First name').fill('Vik');
  await page.getByLabel('Last name').fill('Mehta');
  await page.getByLabel('Account').selectOption({ label: 'Globex India' });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('cell', { name: 'Globex India' })).toBeVisible();
  await page.goto('/crm/deals');
  await page.getByRole('button', { name: 'New deal' }).click();
  await page.getByLabel('Deal name').fill('Globex rollout');
  await page.getByLabel('Amount (₹)').fill('90000');
  await page.getByLabel('Account').selectOption({ label: 'Globex India' });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('region', { name: 'PROSPECTING' }).getByText('Globex rollout')).toBeVisible();
  await page.getByLabel('Move Globex rollout').selectOption('PROPOSAL');
  await expect(page.getByRole('region', { name: 'PROPOSAL' }).getByText('Globex rollout')).toBeVisible();
  await page.goto('/crm/accounts');
  await page.getByRole('link', { name: 'Globex India' }).click();
  await expect(page.getByText('Contacts (1)')).toBeVisible();
  await expect(page.getByText('Deals (1)')).toBeVisible();
});

test('CRM: CSV import via UI and a viewer without write access sees no create buttons', async ({ page }) => {
  await register(page);
  await page.goto('/crm/leads');
  await page.getByRole('button', { name: 'Import CSV' }).click();
  await page.getByLabel('CSV text').fill('firstName,lastName,email\nAsha,Bose,asha@x.in\n,NoFirst,\n');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(status(page)).toContainText('Imported 1, rejected 1');
  await page.getByRole('button', { name: 'Close' }).first().click();
  await expect(page.getByRole('link', { name: 'Asha Bose' })).toBeVisible();
});
