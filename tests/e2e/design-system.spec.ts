import { expect, Page, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { client, register } from './helpers';

// Every screen without an id in its address, found on disk so a new screen is checked without editing this file.
const APP = path.resolve('apps/web/src/app');
const routes = (fs.readdirSync(APP, { recursive: true }) as string[])
  .map((f) => f.replace(/\\/g, '/'))
  .filter((f) => f.endsWith('page.tsx') && !f.includes('['))
  .map((f) => '/' + f.replace(/\(app\)\//, '').replace(/\/?page\.tsx$/, ''))
  .sort();
const PARTS = 3;

/** What is wrong with the screen as it is now: sideways scrolling, unnamed controls, text too faint to read. */
function audit() {
  const problems: string[] = [];
  const seen = (e: Element) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const describe = (e: Element) => `<${e.tagName.toLowerCase()} class="${(e.getAttribute('class') ?? '').slice(0, 60)}"> "${(e.textContent ?? '').trim().slice(0, 30)}"`;

  const width = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > width + 1) {
    const wide = [...document.querySelectorAll('body *')].find((e) => seen(e) && e.getBoundingClientRect().right > width + 1);
    problems.push(`scrolls sideways (${document.documentElement.scrollWidth}px): ${wide ? describe(wide) : '?'}`);
  }

  for (const e of document.querySelectorAll('input:not([type=hidden]), select, textarea, button, a[href]')) {
    if (!seen(e)) continue;
    const field = e as HTMLInputElement;
    const named = e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.getAttribute('title') || field.labels?.length
      || (['BUTTON', 'A'].includes(e.tagName) && (e.textContent ?? '').trim()) || e.querySelector('img[alt]:not([alt=""]), svg[aria-label]');
    if (!named) problems.push(`no accessible name: ${e.outerHTML.slice(0, 100)}`);
  }

  // Colours are painted on a canvas, which understands every CSS colour format and blends transparency.
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const paint = (colours: string[]) => {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 1, 1);
    for (const c of colours) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
    const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set<Element>();
  for (let n = texts.nextNode(); n; n = texts.nextNode()) {
    const e = n.parentElement!;
    // Letters and digits only: symbols and emoji are decoration.
    if (done.has(e) || !/[\p{L}\p{N}]/u.test(n.textContent ?? '') || !seen(e) || e.closest('option, :disabled, [aria-hidden="true"], nextjs-portal')) continue;
    done.add(e);
    const backgrounds: string[] = [];
    for (let a: Element | null = e; a; a = a.parentElement) backgrounds.unshift(getComputedStyle(a).backgroundColor);
    const style = getComputedStyle(e);
    const [x, y] = [paint([...backgrounds, style.color]), paint(backgrounds)].sort((p, q) => q - p);
    const ratio = (x + 0.05) / (y + 0.05);
    const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5) - 0.05) problems.push(`contrast ${ratio.toFixed(2)}: ${describe(e)}`);
  }
  return problems;
}

async function visit(page: Page, route: string) {
  await page.goto(route);
  // Some screens poll, so a quiet network is waited for but not required.
  await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
  await expect(page.getByText('Loading…')).toHaveCount(0);
  // A screen that bounced to sign-in would pass every check without being looked at.
  if (route !== '/login') expect(new URL(page.url()).pathname, route).not.toBe('/login');
}

test.describe.configure({ mode: 'parallel' });

for (let part = 0; part < PARTS; part++) {
  test(`every screen fits a phone, names its controls and is readable in light and dark (${part + 1} of ${PARTS})`, async ({ page }) => {
    test.setTimeout(600_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await register(page);
    const found: string[] = [];
    for (const route of routes.filter((_, i) => i % PARTS === part)) {
      await visit(page, route);
      for (const theme of ['light', 'dark']) {
        await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
        found.push(...(await page.evaluate(audit)).map((p) => `${route} [${theme}] ${p}`));
      }
    }
    expect(found, found.join('\n')).toEqual([]);
  });
}

// Guards the check itself: a check that finds nothing is only worth something if it can find something.
test('the screen check reports a fault of each kind', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend',
    '<div style="width:900px">wide</div><input type="text"><p style="color:#ccc;background:#fff">faint words</p>'));
  const found = (await page.evaluate(audit)).join('\n');
  expect(found).toContain('scrolls sideways');
  expect(found).toContain('no accessible name');
  expect(found).toContain('contrast');
});

test('dialogs keep the keyboard, tabs move with arrows and the theme choice is remembered', async ({ page }) => {
  await register(page);
  const api = await client(page);
  await api('post', '/projects', { name: 'Keyboard project' }).catch(() => null);

  await page.goto('/desk/routing');
  const open = page.getByRole('button', { name: 'Add team' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: /team/i });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  await page.goto('/desk/tickets');
  const tabs = page.getByRole('tab');
  await tabs.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.nth(1)).toBeFocused();

  await page.getByRole('button', { name: 'Dark mode' }).click();
  await page.goto('/login');
  await expect(page.locator('html')).toHaveClass(/dark/);
});
