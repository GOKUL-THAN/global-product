import { expect, test } from '@playwright/test';
import { authenticator } from 'otplib';
import { alert, status, login, logout, mailbox, PW, register, tokenFrom, uniq, WEB } from './helpers';

test('register, sign out, wrong password shows an error, sign in works', async ({ page }) => {
  const email = await register(page);
  await expect(page.getByRole('heading', { name: /Welcome, Priya Admin/ })).toBeVisible();
  await logout(page);
  await login(page, email, 'Wrong-pass-123');
  await expect(alert(page)).toContainText('Invalid email or password');
  await login(page, email);
  await expect(page).toHaveURL(/\/dashboard/);
});

test('protected pages redirect to login when signed out', async ({ page }) => {
  await page.goto('/crm/leads');
  await expect(page).toHaveURL(/\/login/);
});

test('registration validates weak passwords', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Weak Pw');
  await page.getByLabel('Organization name').fill('Weak Org');
  await page.getByLabel('Email').fill(`${uniq('w')}@example.test`);
  await page.getByLabel('Password').fill('aaaaaaaaaaaa'); // 12 chars but no upper/digit → server rejects
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(alert(page)).toContainText('Password must be');
});

test('forgot + reset password end to end', async ({ page }) => {
  const email = await register(page);
  await logout(page);
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(status(page)).toContainText('reset email has been sent');
  const mail = await mailbox(email, 'Reset');
  await page.goto(`/reset-password?token=${tokenFrom(mail.text)}`);
  await page.getByLabel('New password', { exact: true }).fill('An0therStrongPw!');
  await page.getByLabel('Confirm password').fill('Different-Pw-123');
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(alert(page)).toContainText('do not match');
  await page.getByLabel('Confirm password').fill('An0therStrongPw!');
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(status(page)).toContainText('Password updated');
  await login(page, email, PW);
  await expect(alert(page)).toContainText('Invalid email or password');
  await login(page, email, 'An0therStrongPw!');
  await expect(page).toHaveURL(/\/dashboard/);
});

test('email verification link clears the banner', async ({ page }) => {
  const email = await register(page);
  await expect(page.getByText('Please verify your email address.')).toBeVisible();
  const mail = await mailbox(email, 'Verify');
  await page.goto(`/verify-email?token=${tokenFrom(mail.text)}`);
  await expect(status(page)).toContainText('verified');
  await page.goto('/dashboard');
  await expect(page.getByText('Please verify your email address.')).toHaveCount(0);
  await page.goto('/verify-email?token=bogus-token-value');
  await expect(alert(page)).toBeVisible();
});

test('MFA: enrol with a TOTP code, then login requires it', async ({ page }) => {
  const email = await register(page);
  await page.goto('/settings/security');
  await page.getByRole('button', { name: 'Set up' }).click();
  await expect(page.getByAltText('MFA QR code')).toBeVisible();
  const secret = (await page.locator('code.select-all').innerText()).trim();
  await page.getByLabel('Authenticator code').fill('000000');
  await page.getByRole('button', { name: 'Enable' }).click();
  await expect(alert(page)).toBeVisible();
  await page.getByLabel('Authenticator code').fill(authenticator.generate(secret));
  await page.getByRole('button', { name: 'Enable' }).click();
  await expect(page.getByText('Status: Enabled')).toBeVisible({ timeout: 10_000 });
  await logout(page);
  await login(page, email);
  await expect(page.getByLabel('Authenticator code')).toBeVisible();
  await page.getByLabel('Authenticator code').fill(authenticator.generate(secret));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
});

test('admin invites a Sales Executive who joins and sees no admin menu', async ({ page, browser }) => {
  await register(page);
  const invitee = `${uniq('sales')}@example.test`;
  await page.goto('/admin/users');
  await page.getByLabel('Invite email').fill(invitee);
  await page.getByLabel('Invite role').selectOption({ label: 'Sales Executive' });
  await page.getByRole('button', { name: 'Invite' }).click();
  await expect(status(page)).toContainText('Invitation created');
  await expect(page.getByText(invitee)).toBeVisible();

  const ctx = await browser.newContext(); const p2 = await ctx.newPage();
  const mail = await mailbox(invitee, 'invited');
  await p2.goto(`${WEB}/accept-invite?token=${tokenFrom(mail.text)}`);
  await p2.getByLabel('Full name').fill('Sam Sales');
  await p2.getByLabel('Password').fill(PW);
  await p2.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(status(p2)).toContainText('Invitation accepted');
  await login(p2, invitee);
  await expect(p2).toHaveURL(/\/dashboard/);
  await expect(p2.getByRole('link', { name: 'Leads' })).toBeVisible();
  await expect(p2.getByRole('link', { name: 'Users & access' })).toHaveCount(0);
  await p2.goto('/admin/users');
  await expect(alert(p2)).toBeVisible(); // API denies: 403
  await ctx.close();
});

test('admin: custom role, product deactivation and API key', async ({ page }) => {
  await register(page);
  await page.goto('/admin/roles');
  await page.getByRole('button', { name: 'New custom role' }).click();
  await page.getByLabel('Role name').fill('Billing Clerk');
  await page.getByRole('group', { name: 'books' }).getByLabel('read').check();
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('cell', { name: 'Billing Clerk' })).toBeVisible();

  await page.goto('/admin/products');
  const row = page.getByRole('row', { name: /Global Mail/ });
  await row.getByRole('button', { name: 'Deactivate' }).click();
  await expect(row).toContainText('DEACTIVATED');
  await page.reload();
  await page.getByRole('button', { name: /Products \(/ }).click();
  await expect(page.getByRole('menuitem', { name: 'Global Mail' })).toHaveCount(0);

  await page.goto('/admin/api-keys');
  await page.getByRole('button', { name: 'Create key' }).click();
  await page.getByLabel('Key name').fill('ci-key');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(status(page)).toContainText('gmk_');
  await expect(page.getByRole('cell', { name: 'ci-key' })).toBeVisible();
});
