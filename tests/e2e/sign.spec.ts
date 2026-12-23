import { expect, test } from '@playwright/test';
import { mailbox, register, uniq } from './helpers';

const PDF = Buffer.from('%PDF-1.4 agreement');

test('Sign: upload → send → signer signs on the public page → completed → verify', async ({ page, browser }) => {
  await register(page);
  await page.goto('/sign');
  await page.getByRole('button', { name: 'New document' }).click();
  await page.getByLabel('Title *').fill('Service agreement');
  await page.locator('input[type=file]').setInputFiles({ name: 'agreement.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Service agreement/ })).toBeVisible();

  const signer = `${uniq('signer')}@example.test`;
  await page.getByRole('button', { name: 'Send for signature' }).click();
  await page.getByLabel('Signer 1 email').fill(signer);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page).toHaveURL(/\/sign\/requests\//);
  const requestUrl = page.url();

  const link = (await mailbox(signer, 'Signature requested')).text.match(/http\S+\/sign-document#token=\S+/)![0];
  const guest = await (await browser.newContext()).newPage(); // no login
  await guest.goto(link);
  await expect(guest.getByRole('heading', { name: 'Service agreement' })).toBeVisible();
  await expect(guest.getByRole('link', { name: 'Download document' })).toBeVisible();
  await guest.getByLabel('Your full name *').fill('Ravi Kumar');
  // The first click after scrolling can be delivered to the embedded PDF preview instead of the page (verified: no
  // mousedown reaches the document), so retry the click itself.
  await expect(async () => { await guest.getByLabel('Draw').check({ timeout: 1000 }); }).toPass({ timeout: 10_000 });
  const box = (await guest.getByLabel('Signature pad').boundingBox())!;
  await guest.mouse.move(box.x + 20, box.y + 20);
  await guest.mouse.down();
  await guest.mouse.move(box.x + 150, box.y + 60, { steps: 8 });
  await guest.mouse.up();
  await guest.getByLabel(/agree to sign/).check();
  await guest.getByRole('button', { name: 'Sign document' }).click();
  await expect(guest.getByRole('status')).toContainText('Everyone has now signed');

  await page.goto(requestUrl);
  await expect(page.getByRole('heading', { name: /COMPLETED/ })).toBeVisible();
  await expect(page.getByAltText('Signature of Ravi Kumar')).toBeVisible();

  await page.getByRole('link', { name: /Service agreement/ }).click();
  await page.getByRole('button', { name: 'Verify a copy' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'copy.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByText('Match: this file is identical to the signed document.')).toBeVisible();
});
