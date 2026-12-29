import { expect, test } from '@playwright/test';
import { alert, client, mailbox, register, row, status, uniq, WEB } from './helpers';

test('Campaign journeys: build → start → email arrives → pause → delete; landing page goes live', async ({ page, browser }) => {
  await register(page); const api = await client(page);
  const email = `${uniq('ravi')}@example.test`;
  await api('post', '/crm/contacts', { firstName: 'Ravi', lastName: 'Kumar', email });
  await api('post', '/campaigns/segments', { name: 'Everyone', conditions: [] });
  await page.goto('/campaigns/journeys');
  const dlg = page.getByRole('dialog');
  await page.getByRole('button', { name: 'New journey' }).click();
  await dlg.getByLabel(/^Name/).fill('Welcome series');
  await dlg.getByLabel(/^Segment/).selectOption({ label: 'Everyone' });
  await dlg.getByLabel(/^One email per line/).fill('0 | Hello {{firstName}} | Good to have you\n3 | Second note | More soon');
  await dlg.getByRole('button', { name: 'Save' }).click();
  const journey = row(page, 'Welcome series');
  await expect(journey).toContainText('PAUSED');
  await journey.getByRole('button', { name: 'Start' }).click();
  await expect(journey).toContainText('ACTIVE');
  await expect(journey).toContainText('1 active');
  await expect(journey.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  expect((await api('post', '/marketing/journeys/run', {})).sent).toBe(1); // what the timer does
  const mail = await mailbox(email, 'Hello Ravi');
  expect(mail.text).toContain('Good to have you');
  expect(mail.text).toContain('Unsubscribe:');
  await journey.getByRole('button', { name: 'Pause' }).click();
  await journey.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No journeys')).toBeVisible();

  const slug = uniq('offer').toLowerCase();
  await page.getByRole('button', { name: 'New page' }).click();
  for (const [label, value] of [[/^Address/, slug], [/^Title/, 'Spring offer'], [/^Headline/, 'Save this spring'], [/^Text/, 'Ask us how']] as const) await dlg.getByLabel(label).fill(value);
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, 'Spring offer')).toContainText('No');
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`${WEB}/p/${slug}`);
  await expect(alert(guest)).toContainText('not found');
  await row(page, 'Spring offer').getByRole('button', { name: 'Edit' }).click();
  await dlg.getByLabel(/^Published/).selectOption('yes');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, 'Spring offer').getByRole('link')).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'Save this spring' })).toBeVisible();
});

test('CRM: a stage rule blocks a deal until it is filled in; territories nest', async ({ page }) => {
  await register(page); const api = await client(page);
  const me = (await api('get', '/auth/me')).user.id;
  const deal = await api('post', '/crm/deals', { name: 'Harbour contract' });
  for (const name of ['South', 'Chennai']) await api('post', '/crm/territories', { name, stateCodes: ['33'], ownerId: me });
  await page.goto('/crm/settings/rules');
  const box = page.getByLabel('Proposal needs Amount');
  await box.click();
  await expect(box).toBeChecked();
  await page.reload();
  await expect(box).toBeChecked();

  await page.getByLabel('Territory', { exact: true }).selectOption({ label: 'Chennai' });
  await page.getByLabel('Parent territory').selectOption({ label: 'South' });
  await page.getByRole('button', { name: 'Move' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'South' }).getByRole('listitem').filter({ hasText: 'Chennai' })).toBeVisible();

  await page.goto('/crm/deals');
  const move = page.getByLabel('Move Harbour contract');
  await move.selectOption('PROPOSAL');
  await expect(page.getByText(/Fill in .*before moving the deal/)).toBeVisible();
  await api('patch', `/crm/deals/${deal.id}`, { amountPaise: 5000000 });
  await page.reload();
  await move.selectOption('PROPOSAL');
  await expect(move).toHaveValue('PROPOSAL');
  await page.reload();
  await expect(move).toHaveValue('PROPOSAL');
});

test('WorkDrive retention: old versions are dropped and new files cannot be deleted', async ({ page }) => {
  await register(page);
  await page.goto('/workdrive/settings');
  await expect(page.getByText('no minimum')).toBeVisible();
  await page.getByRole('button', { name: 'Change' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/^Versions to keep/).fill('1');
  await dlg.getByLabel(/^Minimum days/).fill('30');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('30 days')).toBeVisible();

  await page.goto('/workdrive');
  await page.getByRole('button', { name: 'New folder' }).click();
  await page.getByLabel('Folder name').fill('Records');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('link', { name: 'Records' }).click();
  await page.waitForURL(/.*folderId=/);
  const file = (text: string) => ({ name: 'ledger.txt', mimeType: 'text/plain', buffer: Buffer.from(text) });
  await page.getByRole('button', { name: 'Upload file' }).click();
  await page.locator('input[type=file]').setInputFiles(file('first'));
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await page.getByRole('link', { name: 'ledger.txt' }).click();
  await page.getByLabel('Upload a new version').setInputFiles(file('second'));
  await expect(status(page)).toContainText('New version uploaded');
  const id = page.url().split('/').pop()!, api = await client(page);
  expect((await api('get', `/workdrive/files/${id}`)).versions).toHaveLength(1);

  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('kept for at least 30 days')).toBeVisible();
  await page.goto('/workdrive/settings');
  await page.getByRole('button', { name: 'Change' }).click();
  await dlg.getByLabel(/^Minimum days/).fill('');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('no minimum')).toBeVisible();
  await page.goto(`/workdrive/files/${id}`);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page).toHaveURL(/\/workdrive$/);
});

test('Mail rules file a message sent to a shared address', async ({ page }) => {
  await register(page);
  await page.goto('/mail/settings');
  const dlg = page.getByRole('dialog');
  const save = async () => { await dlg.getByRole('button', { name: 'Save' }).click(); await expect(dlg).toHaveCount(0); };
  const rule = async (contains: string, action: string, label?: string) => {
    await page.getByRole('button', { name: 'Add rule' }).click();
    await dlg.getByLabel(/^Look in/).selectOption('subject');
    await dlg.getByLabel(/^Contains/).fill(contains);
    await dlg.getByLabel(/^Do/).selectOption(action);
    if (label) await dlg.getByLabel(/^Label name/).fill(label);
    await save();
  };
  await rule('invoice', 'LABEL', 'Bills');
  await expect(row(page, 'invoice')).toContainText('label Bills');
  await rule('newsletter', 'ARCHIVE');
  await page.getByRole('button', { name: 'Add or change' }).click();
  await dlg.getByLabel(/^Address/).fill('accounts@team.test');
  await dlg.getByLabel(/^Name/).fill('Accounts');
  await dlg.getByLabel('Priya Admin').check();
  await save();
  await expect(row(page, 'accounts@team.test')).toContainText('Priya Admin');

  await page.goto('/mail');
  for (const subject of ['Invoice 7', 'Weekly newsletter']) {
    await page.getByRole('button', { name: 'Compose' }).click();
    await dlg.getByLabel(/^To \(/).fill('accounts@team.test');
    await dlg.getByLabel('Subject').fill(subject);
    await dlg.getByLabel('Body').fill('Details inside');
    await dlg.getByRole('button', { name: 'Send' }).click();
    await expect(status(page)).toContainText('Message sent');
    await expect(dlg).toHaveCount(0);
  }
  await page.getByRole('button', { name: /^Inbox/ }).click();
  await expect(page.getByText('Weekly newsletter', { exact: true })).toHaveCount(0);
  await page.getByText('Invoice 7', { exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Labels: Accounts, Bills' })).toBeVisible();
  await page.getByRole('button', { name: 'Archive', exact: true }).first().click();
  await expect(page.getByText('Weekly newsletter', { exact: true })).toBeVisible();

  await page.goto('/mail/settings');
  await row(page, 'invoice').getByRole('button', { name: 'Delete' }).click();
  await expect(row(page, 'invoice')).toHaveCount(0);
});

test('Recruit referrals: the bonus is approved only once the candidate is hired', async ({ page }) => {
  await register(page); const api = await client(page);
  await api('post', '/people/employees', { fullName: 'Meera Nair', email: `${uniq('meera')}@example.test`, joinDate: '2024-01-01' });
  const job = await api('post', '/recruit/jobs', { title: 'Engineer' });
  const candidate = await api('post', '/recruit/candidates', { fullName: 'Arun Das', email: `${uniq('arun')}@example.test` });
  const app = await api('post', '/recruit/applications', { jobId: job.id, candidateId: candidate.id });
  await page.goto('/recruit/referrals');
  await page.getByRole('button', { name: 'Record referral' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/^Application/).selectOption({ label: 'Arun Das — Engineer' });
  await dlg.getByLabel(/^Referred by/).selectOption({ label: 'Meera Nair' });
  await dlg.getByLabel(/^Bonus/).fill('5000');
  await dlg.getByRole('button', { name: 'Save' }).click();
  const referral = row(page, 'Arun Das');
  await expect(referral).toContainText('5,000');
  await referral.getByRole('button', { name: 'Approve bonus' }).click();
  await expect(alert(page)).toContainText('once the candidate is hired');
  for (const stage of ['INTERVIEW', 'OFFER']) await api('post', `/recruit/applications/${app.id}/stage`, { stage });
  await api('post', `/recruit/applications/${app.id}/hire`, { joinDate: new Date().toISOString().slice(0, 10) });
  await page.reload();
  await expect(referral).toContainText('HIRED');
  await referral.getByRole('button', { name: 'Approve bonus' }).click();
  await expect(status(page)).toContainText('paid with payroll');
  await expect(referral).toContainText('APPROVED');
  await expect(referral.getByRole('button')).toHaveCount(0);
});
