import { expect, test } from '@playwright/test';

const DISPLAY_PREFERENCES_KEY = 'relgeo_playground_display_preferences_v1';

async function openPlayground(page: import('@playwright/test').Page) {
  await page.goto('./');
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' })).toBeVisible();
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });
}

test('keeps target and visual mode controls separate from the DSL source', async ({ page }) => {
  await openPlayground(page);

  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  const sourceBefore = await editor.textContent();
  const target = page.getByRole('combobox', { name: 'Preview target' });
  const mode = page.getByRole('combobox', { name: 'Visual mode' });

  await expect(target).toHaveValue('scene');
  await expect(mode).toHaveValue('RenderedView');
  await mode.selectOption('Linework');

  await expect(mode).toHaveValue('Linework');
  await expect(editor).toHaveText(sourceBefore ?? '');
  await expect.poll(() => page.evaluate((key) => {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value).mode : null;
  }, DISPLAY_PREFERENCES_KEY)).toBe('Linework');
});

test('restores a browser display preference without including it in source state', async ({ page }) => {
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({
      mode: 'ShadedView',
      screenSpacePolicy: 'Relative',
      target: { kind: 'scene', id: null },
    }));
  }, DISPLAY_PREFERENCES_KEY);
  await openPlayground(page);

  await expect(page.getByRole('combobox', { name: 'Visual mode' })).toHaveValue('ShadedView');
  await expect(page.getByRole('button', { name: 'Physical relative line preview' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('combobox', { name: 'Preview target' })).toHaveValue('scene');
});
