import { expect, test } from '@playwright/test';
import { readFileSync } from 'fs';
import { register, status } from './helpers';

test('WorkDrive: folder → real upload → new version → share → download', async ({ page }) => {
  await register(page);
  await page.goto('/workdrive');
  await page.getByRole('button', { name: 'New folder' }).click();
  await page.getByLabel('Folder name').fill('Client Docs');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('link', { name: 'Client Docs' }).click();
  await page.waitForURL(/.*folderId=/);

  await page.getByRole('button', { name: 'Upload file' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'contract.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 first') });
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await page.getByRole('link', { name: 'contract.pdf' }).click();
  await expect(page.getByRole('heading', { name: 'contract.pdf' })).toBeVisible();

  await page.getByLabel('Upload a new version').setInputFiles({ name: 'contract.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 second') });
  await expect(status(page)).toContainText('New version uploaded');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  expect(readFileSync(await (await download).path(), 'utf8')).toBe('%PDF-1.4 second');

  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByLabel('Share with').selectOption({ index: 0 });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(status(page)).toContainText('Share saved');
});
