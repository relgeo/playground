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

test('groups visibility controls in display settings and resets their defaults', async ({ page }) => {
  await openPlayground(page);

  const controls = page.getByRole('group', { name: 'Global preview controls' });
  const settings = controls.locator('.preview-display-settings');
  await expect(controls.getByRole('combobox', { name: 'Preview target' })).toBeVisible();
  await expect(controls.getByRole('combobox', { name: 'Visual mode' })).toBeVisible();
  await expect(controls.locator('.preview-mode-label, .preview-mode-toggle')).toHaveCount(0);

  await settings.locator('summary').click();
  const points = settings.getByRole('checkbox', { name: 'Show point' });
  const construction = settings.getByRole('checkbox', { name: 'Show construction' });
  const grid = settings.getByRole('checkbox', { name: 'Show grid' });
  await expect(points).not.toBeChecked();
  await expect(construction).not.toBeChecked();
  await expect(grid).toBeChecked();
  await grid.uncheck();
  await expect(page.locator('.svg-wrapper')).toHaveClass(/grid-hidden/);
  await points.check();
  await construction.check();
  const exportStroke = settings.getByRole('textbox', { name: 'SVG default stroke' });
  await exportStroke.fill('#ff0000');

  await settings.getByRole('button', { name: 'Reset RenderedView settings' }).click();
  await expect(points).not.toBeChecked();
  await expect(construction).not.toBeChecked();
  await expect(grid).toBeChecked();
  await expect(exportStroke).toHaveValue('');
  await expect(controls.getByRole('combobox', { name: 'Visual mode' })).toHaveValue('RenderedView');
});

test('keeps mode settings independent and resets only the selected tab', async ({ page }) => {
  await openPlayground(page);
  const settings = page.locator('.preview-display-settings');
  await settings.locator('summary').click();
  const pointToggle = settings.getByRole('checkbox', { name: 'Show point' });

  await settings.getByRole('tab', { name: 'Linework' }).click();
  await pointToggle.check();
  await settings.getByRole('tab', { name: 'ShadedView' }).click();
  await expect(pointToggle).not.toBeChecked();
  await settings.getByRole('tab', { name: 'Linework' }).click();
  await expect(pointToggle).toBeChecked();

  await settings.getByRole('button', { name: 'Reset Linework settings' }).click();
  await expect(pointToggle).not.toBeChecked();
  await settings.getByRole('tab', { name: 'ShadedView' }).click();
  await expect(pointToggle).not.toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Visual mode' })).toHaveValue('RenderedView');
});

test('keeps configured work-preview point diameter stable when zoom changes', async ({ page }) => {
  await openPlayground(page);
  await page.getByRole('textbox', { name: 'RelGeo DSL source editor' }).fill(`version: 0.5
scene:
  scale: "1:4"
meta:
  name: Point screen-size test
objects:
  sample_point:
    type: point
    at: [40, 30]
views:
  detail:
    target: sample_point
    scale: "1:2"
`);
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Expand object sample_point' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Visual mode' }).selectOption('Linework');

  const settings = page.locator('.preview-display-settings');
  await settings.locator('summary').click();
  await settings.getByRole('tab', { name: 'Linework' }).click();
  await settings.getByRole('checkbox', { name: 'Show point' }).check();
  await settings.getByRole('spinbutton', { name: 'Point diameter' }).fill('12');
  await settings.locator('summary').click();

  const point = page.locator('.svg-inner-wrapper [data-role="point"]#sample_point');
  await expect(point).toBeVisible();
  const readDiameter = () => point.evaluate((element) => element.getBoundingClientRect().width);
  const before = await readDiameter();
  expect(before).toBeGreaterThan(11);
  expect(before).toBeLessThan(13);

  const target = page.getByRole('combobox', { name: 'Preview target' });
  await target.selectOption('view:detail');
  await expect.poll(async () => {
    const inView = await readDiameter();
    return Math.abs(inView - before);
  }).toBeLessThan(0.75);

  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => {
    const after = await readDiameter();
    return Math.abs(after - before);
  }).toBeLessThan(0.75);

  await page.getByRole('button', { name: 'Zoom out' }).click();
  await expect.poll(async () => {
    const after = await readDiameter();
    return Math.abs(after - before);
  }).toBeLessThan(0.75);
});
