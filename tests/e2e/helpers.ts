import { expect, Page, request } from '@playwright/test';

export const API = `http://localhost:${process.env.E2E_API_PORT || '4100'}`;
export const WEB = `http://localhost:${process.env.E2E_WEB_PORT || '3100'}`;
export const PW = 'Str0ngPassw0rd!';
let n = 0;
// The worker number keeps names unique when files run side by side.
export const uniq = (p: string) => `${p}${Date.now().toString(36)}w${process.env.TEST_PARALLEL_INDEX ?? 0}n${n++}`;

export async function mailbox(to: string, subject: string) {
  const api = await request.newContext({ baseURL: API });
  for (let i = 0; i < 20; i++) {
    const r = await api.get('/__test/mail', { params: { to, subject } });
    const body = await r.json().catch(() => null);
    if (body) return body as { text: string };
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error(`No mail "${subject}" for ${to}`);
}
export const tokenFrom = (text: string) => text.match(/token: (\S+)/)![1];

export async function register(page: Page, name = 'Priya Admin') {
  const email = `${uniq('e2e')}@example.test`;
  await page.goto('/register');
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Organization name').fill(`Org ${uniq('')}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PW);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  return email;
}
export async function login(page: Page, email: string, password = PW) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
export async function logout(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
}

// Next.js injects an empty role=alert route announcer; only match alerts/statuses that have text.
export const alert = (page: Page) => page.getByRole('alert').filter({ hasText: /\S/ });
export const status = (page: Page) => page.getByRole('status').filter({ hasText: /\S/ });
