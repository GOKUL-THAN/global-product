import { expect, test } from '@playwright/test';
import { alert, join, mailbox, register, row, status, uniq, WEB } from './helpers';

const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('Bookings: service → customer books → the time is gone for others → done; page switched off', async ({ page, browser }) => {
  await register(page);
  await page.goto('/bookings');
  await page.getByRole('button', { name: 'New service' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/^Name/).fill('First consultation');
  await dlg.getByLabel(/^Minutes \*/).fill('60');
  await dlg.getByLabel('Priya Admin').check();
  for (const d of ['Sun', 'Sat']) await dlg.getByRole('checkbox', { name: d }).check();
  await dlg.getByLabel(/^Opens/).fill('10:00');
  await dlg.getByLabel(/^Closes/).fill('10:30');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByRole('alert')).toContainText('shorter than one appointment');
  await dlg.getByLabel(/^Closes/).fill('12:00');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, 'First consultation')).toContainText('10:00–12:00');
  const link = await row(page, 'First consultation').getByRole('link', { name: 'open' }).getAttribute('href');

  const asha = await (await browser.newContext()).newPage(), ravi = await (await browser.newContext()).newPage();
  for (const guest of [asha, ravi]) {
    await guest.goto(`${WEB}${link}`);
    await expect(guest.getByRole('heading', { name: 'First consultation' })).toBeVisible();
    await guest.getByLabel('Day').fill(day(2));
    await expect(guest.getByRole('button', { name: /^\d/ })).toHaveCount(2);
    await guest.getByRole('button', { name: /^\d/ }).first().click();
  }
  const email = `${uniq('asha')}@example.test`;
  await asha.getByLabel('Your name').fill('Asha Rao');
  await asha.getByLabel('Email').fill(email);
  await asha.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(status(asha)).toContainText('You are booked for');
  expect((await mailbox(email, 'Your booking')).text).toContain('First consultation');
  // Ravi chose the same time before Asha confirmed.
  await ravi.getByLabel('Your name').fill('Ravi Kumar');
  await ravi.getByLabel('Email').fill(`${uniq('ravi')}@example.test`);
  await ravi.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(alert(ravi)).toContainText('no longer free');
  await expect(ravi.getByRole('button', { name: /^\d/ })).toHaveCount(1);

  await page.reload();
  const booking = row(page, 'Asha Rao');
  await expect(booking).toContainText('Priya Admin');
  await booking.getByRole('button', { name: 'Done' }).click();
  await expect(booking).toContainText('COMPLETED');
  await expect(booking.getByRole('button')).toHaveCount(0);

  await row(page, 'First consultation').getByRole('button', { name: 'Edit' }).click();
  await dlg.getByLabel(/^Taking bookings/).selectOption('no');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, 'First consultation')).toContainText('off');
  await ravi.reload();
  await expect(alert(ravi)).toContainText('not available');
});

test('Chat: channel, private channel, direct message, unread count, delete own message', async ({ page, browser }) => {
  await register(page);
  const { page: sam } = await join(page, browser, 'Sam Member');
  await page.goto('/chat');
  const dlg = page.getByRole('dialog');
  const send = async (who: typeof page, text: string) => { await who.getByLabel('Message', { exact: true }).fill(text); await who.getByRole('button', { name: 'Send', exact: true }).click(); await expect(who.getByText(text)).toBeVisible(); };
  await page.getByRole('button', { name: 'New channel' }).click();
  await dlg.getByLabel(/^Name/).fill('general');
  await dlg.getByLabel(/^Private/).selectOption('no');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await send(page, 'Welcome everyone');
  await page.getByRole('button', { name: 'New channel' }).click();
  await dlg.getByLabel(/^Name/).fill('board-only');
  await dlg.getByLabel(/^Private/).selectOption('yes');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await send(page, 'Salary review');

  await sam.goto('/chat');
  await expect(sam.getByRole('button', { name: /board-only/ })).toHaveCount(0);
  await sam.getByRole('button', { name: /general/ }).click();
  await expect(sam.getByLabel('Message', { exact: true })).toBeDisabled();
  await sam.getByRole('button', { name: 'Join' }).click();
  await expect(sam.getByText('Welcome everyone')).toBeVisible();
  await send(sam, 'Hello from Sam');

  await page.getByRole('button', { name: /general/ }).click();
  await expect(page.getByText('Hello from Sam')).toBeVisible();
  await expect(page.getByText('Sam Member')).toBeVisible();
  await page.getByRole('button', { name: 'Direct message' }).click();
  await dlg.getByLabel(/^Person/).selectOption({ label: 'Sam Member' });
  await dlg.getByRole('button', { name: 'Open' }).click();
  await send(page, 'Lunch at one?');
  await sam.reload();
  const direct = sam.getByRole('listitem').getByRole('button', { name: /Priya Admin/ });
  await expect(direct).toContainText('1');
  await direct.click();
  await expect(sam.getByText('Lunch at one?')).toBeVisible();
  await expect(sam.getByRole('button', { name: 'Delete message' })).toHaveCount(0); // only your own

  await page.getByRole('button', { name: 'Delete message' }).click();
  await expect(page.getByText('Lunch at one?')).toHaveCount(0);
  await expect(sam.getByText('Lunch at one?')).toHaveCount(0); // reaches the other screen without a reload
});

test('Surveys: build → answer in public → results → close → delete', async ({ page, browser }) => {
  await register(page);
  await page.goto('/surveys');
  await page.getByRole('button', { name: 'New survey' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/^Title/).fill('Service quality');
  await dlg.getByLabel(/^One question per line/).fill('!How likely are you to recommend us | nps\nWhich office | choice | Pune; Chennai\nAnything else | text');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(row(page, 'Service quality')).toContainText('DRAFT');
  await row(page, 'Service quality').getByRole('button', { name: 'Open' }).click();
  const link = await row(page, 'Service quality').getByRole('link', { name: 'open' }).getAttribute('href');

  const guest = await (await browser.newContext()).newPage();
  for (const [score, office, text] of [['10', 'Pune', 'Great help'], ['3', 'Chennai', 'Too slow']]) {
    await guest.goto(`${WEB}${link}`);
    await guest.getByRole('radio', { name: score, exact: true }).check();
    await guest.getByLabel(office).check();
    await guest.getByLabel('Anything else').fill(text);
    await guest.getByRole('button', { name: 'Submit' }).click();
    await expect(status(guest)).toContainText('Thank you');
  }
  await guest.goto(`${WEB}${link}`);
  await guest.getByRole('button', { name: 'Submit' }).click(); // the required question stops it
  await expect(status(guest)).toHaveCount(0);

  await page.reload();
  await row(page, 'Service quality').getByRole('button', { name: 'Results' }).click();
  await expect(dlg).toContainText('Service quality: 2 responses');
  await expect(dlg).toContainText('Average 6.5 · NPS 0');
  await expect(dlg).toContainText('Pune: 1');
  await expect(dlg).toContainText('Too slow');
  await dlg.getByRole('button', { name: 'Close' }).click();
  await row(page, 'Service quality').getByRole('button', { name: 'Close' }).click();
  await expect(row(page, 'Service quality')).toContainText('CLOSED');
  await guest.reload();
  await expect(alert(guest)).toContainText('not open');
  page.once('dialog', (d) => d.accept());
  await row(page, 'Service quality').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No surveys yet')).toBeVisible();
});
