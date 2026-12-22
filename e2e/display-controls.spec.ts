import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const DISPLAY_PREFERENCES_KEY = 'relgeo_playground_display_preferences_v1';

async function openPlayground(page: import('@playwright/test').Page) {
  await page.goto('./');
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' })).toBeVisible();
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });
}

test('RenderedView paper stays white in dark theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPlayground(page);

  const mode = page.getByRole('combobox', { name: 'Visual mode' });
  await mode.selectOption('RenderedView');
  const paper = page.locator('.svg-wrapper');
  await expect(paper).toHaveClass(/rendered-view-paper/);
  await expect.poll(() => paper.evaluate((element) => getComputedStyle(element).backgroundColor))
    .toBe('rgb(255, 255, 255)');
});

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
  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await editor.fill(`version: 0.5
scene:
  unit: mm
objects:
  marker:
    type: point
    at: [10, 10]
  control_handle:
    type: point
    at: [40, 10]
  curve:
    type: cubic
    from: [20, 10]
    cp1: control_handle
    cp2: [45, 30]
    to: [60, 20]
  panel:
    type: rect
    size: [20, 20]
    place:
      topLeft: [20, 20]
  width_dim:
    type: dimension
    kind: linear
    from: panel.topLeft
    to: panel.topRight
    offset: -5
    text: "20 mm"
  note:
    type: annotation
    text: "Panel note"
    target: panel
    leader:
      from: [20, 20]
      to: [35, 20]
`);
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('combobox', { name: 'Visual mode' }).selectOption('Linework');

  const controls = page.getByRole('group', { name: 'Global preview controls' });
  const settings = controls.locator('.preview-display-settings');
  await expect(controls.getByRole('combobox', { name: 'Preview target' })).toBeVisible();
  await expect(controls.getByRole('combobox', { name: 'Visual mode' })).toBeVisible();
  await expect(controls.locator('.preview-mode-label, .preview-mode-toggle')).toHaveCount(0);

  await settings.locator('summary').click();
  await expect(settings.getByRole('checkbox', { name: 'Show dimension', exact: true })).toHaveCount(0);
  await expect(settings.getByRole('checkbox', { name: 'Show annotation', exact: true })).toHaveCount(0);
  await expect(settings.getByRole('checkbox', { name: 'Show dimensions', exact: true })).toBeVisible();
  await expect(settings.getByRole('checkbox', { name: 'Show annotations', exact: true })).toBeVisible();
  await expect(page.locator('.canvas-overlay text').filter({ hasText: '20 mm' })).toBeVisible();
  await expect(page.locator('.canvas-overlay text').filter({ hasText: 'Panel note' })).toBeVisible();
  await expect(page.locator('.svg-inner-wrapper #width_dim, .svg-inner-wrapper #note')).toHaveCount(0);
  const points = settings.getByRole('checkbox', { name: 'Show point' });
  const anchorPoints = settings.getByRole('checkbox', { name: 'Show anchor points' });
  const construction = settings.getByRole('checkbox', { name: 'Show construction' });
  const grid = settings.getByRole('checkbox', { name: 'Show grid' });
  await expect(points).toBeChecked();
  await expect(construction).toBeChecked();
  await expect(grid).toBeChecked();
  await grid.uncheck();
  await expect(page.locator('.svg-wrapper')).toHaveClass(/grid-hidden/);
  await expect(page.locator('.svg-inner-wrapper [data-role="point"]').first()).toBeVisible();
  await expect(page.locator('.svg-inner-wrapper #control_handle')).toHaveCount(0);
  await expect(page.locator('.canvas-overlay .overlay-anchor')).toHaveCount(0);
  await anchorPoints.check();
  await expect(page.locator('.svg-inner-wrapper #control_handle')).toBeVisible();
  await expect(page.locator('.canvas-overlay .overlay-anchor').first()).toBeVisible();
  await points.uncheck();
  await expect(page.locator('.svg-inner-wrapper #marker')).toHaveCount(0);
  await expect(page.locator('.svg-inner-wrapper #control_handle')).toBeVisible();
  await expect(page.locator('.canvas-overlay .overlay-anchor').first()).toBeVisible();
  await anchorPoints.uncheck();
  await expect(page.locator('.svg-inner-wrapper #control_handle')).toHaveCount(0);
  await construction.uncheck();

  await settings.getByRole('tab', { name: 'ShadedView' }).click();
  await expect(settings.getByRole('checkbox', { name: 'Show dimension', exact: true })).toHaveCount(0);
  await expect(settings.getByRole('checkbox', { name: 'Show annotation', exact: true })).toHaveCount(0);
  await expect(settings.getByRole('checkbox', { name: 'Show dimensions', exact: true })).toBeVisible();
  await expect(settings.getByRole('checkbox', { name: 'Show annotations', exact: true })).toBeVisible();

  await page.getByRole('combobox', { name: 'Visual mode' }).selectOption('RenderedView');
  await settings.getByRole('tab', { name: 'RenderedView' }).click();
  await expect(settings.getByRole('checkbox', { name: 'Show dimension', exact: true })).toBeChecked();
  await expect(settings.getByRole('checkbox', { name: 'Show annotation', exact: true })).toBeChecked();
  await expect(page.locator('.svg-inner-wrapper #width_dim')).toBeVisible();
  await expect(page.locator('.svg-inner-wrapper #note')).toBeVisible();
  await expect(settings.getByRole('checkbox', { name: 'Show dimensions', exact: true })).toHaveCount(0);
  await expect(settings.getByRole('checkbox', { name: 'Show annotations', exact: true })).toHaveCount(0);
  await expect(settings.getByRole('checkbox', { name: 'Show grid' })).toHaveCount(0);
  await expect(settings.getByText('Editor preview overlays', { exact: true })).toHaveCount(0);
  await expect(page.locator('.preview-overlay-groups')).toHaveCount(0);
  await expect(page.locator('.canvas-overlay')).toHaveCount(0);
  await expect(page.locator('.svg-wrapper')).toHaveClass(/grid-hidden/);

  const exportStroke = settings.getByRole('textbox', { name: 'RenderedView stroke' });
  await exportStroke.fill('#ff0000');
  await settings.getByRole('checkbox', { name: 'Show dimension', exact: true }).uncheck();
  await expect(page.locator('.svg-inner-wrapper #width_dim')).toHaveCount(0);
  await settings.getByRole('checkbox', { name: 'Show dimension', exact: true }).check();
  await expect(page.locator('.svg-inner-wrapper #width_dim')).toBeVisible();

  await settings.getByRole('button', { name: 'Reset RenderedView settings' }).click();
  await expect(settings.getByRole('checkbox', { name: 'Show dimension', exact: true })).toBeChecked();
  await expect(settings.getByRole('checkbox', { name: 'Show annotation', exact: true })).toBeChecked();
  await expect(exportStroke).toHaveValue('');
  await expect(settings.getByRole('spinbutton', { name: 'RenderedView stroke width' })).toHaveValue('0.529');
  await expect(settings.getByRole('spinbutton', { name: 'RenderedView font size' })).toHaveValue('8');

  await settings.getByRole('tab', { name: 'Linework' }).click();
  await expect(points).not.toBeChecked();
  await expect(anchorPoints).not.toBeChecked();
  await expect(construction).not.toBeChecked();
  await expect(grid).not.toBeChecked();
  await expect(controls.getByRole('combobox', { name: 'Visual mode' })).toHaveValue('RenderedView');
});

test('keeps mode settings independent and resets only the selected tab', async ({ page }) => {
  await openPlayground(page);
  const settings = page.locator('.preview-display-settings');
  await settings.locator('summary').click();
  const pointToggle = settings.getByRole('checkbox', { name: 'Show point' });

  await settings.getByRole('tab', { name: 'Linework' }).click();
  await expect(pointToggle).toBeChecked();
  await pointToggle.uncheck();
  await settings.getByRole('tab', { name: 'ShadedView' }).click();
  await expect(pointToggle).toBeChecked();
  await settings.getByRole('tab', { name: 'Linework' }).click();
  await expect(pointToggle).not.toBeChecked();

  await settings.getByRole('button', { name: 'Reset Linework settings' }).click();
  await expect(pointToggle).toBeChecked();
  await settings.getByRole('tab', { name: 'ShadedView' }).click();
  await expect(pointToggle).toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Visual mode' })).toHaveValue('RenderedView');
});

test('uses RenderedView size defaults and applies configured values to preview and SVG export', async ({ page }) => {
  await openPlayground(page);
  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await editor.fill(`version: 0.5
scene:
  unit: mm
objects:
  panel:
    type: rect
    size: [30, 20]
    place:
      topLeft: [10, 10]
  outline:
    type: rect
    size: [10, 10]
    place:
      topLeft: [45, 10]
  helper:
    type: line
    from: [10, 35]
    to: [30, 35]
    meta:
      role: guide
      visible: true
  round_point:
    type: point
    at: [10, 45]
    meta:
      pointShape: circle
      visible: true
  cross_point:
    type: point
    at: [20, 45]
    meta:
      pointShape: cross
      visible: true
  measure:
    type: dimension
    kind: linear
    from: [10, 5]
    to: [30, 5]
    offset: -4
    text: "20 mm"
    meta:
      visible: true
  caption:
    type: text
    content: "Rendered label"
    at: [10, 55]
    meta:
      visible: true
`);
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });

  const settings = page.locator('.preview-display-settings');
  await settings.locator('summary').click();
  await settings.getByRole('tab', { name: 'RenderedView' }).click();
  await expect(settings.getByRole('spinbutton', { name: 'RenderedView opacity' })).toHaveValue('1');
  await expect(settings.getByRole('spinbutton', { name: 'RenderedView stroke width' })).toHaveValue('0.529');
  await expect(settings.getByRole('spinbutton', { name: 'RenderedView helper stroke' })).toHaveValue('0.265');
  await expect(settings.getByRole('spinbutton', { name: 'RenderedView point size' })).toHaveValue('2.117');
  await expect(settings.getByRole('spinbutton', { name: 'RenderedView arrowhead size' })).toHaveValue('2.117');
  await expect(settings.getByRole('spinbutton', { name: 'RenderedView font size' })).toHaveValue('8');

  await settings.getByRole('spinbutton', { name: 'RenderedView opacity' }).fill('0.8');
  await settings.getByRole('spinbutton', { name: 'RenderedView stroke width' }).fill('0.7');
  await settings.getByRole('spinbutton', { name: 'RenderedView helper stroke' }).fill('0.3');
  await settings.getByRole('spinbutton', { name: 'RenderedView point size' }).fill('3.2');
  await settings.getByRole('spinbutton', { name: 'RenderedView arrowhead size' }).fill('2.5');
  await settings.getByRole('spinbutton', { name: 'RenderedView font size' }).fill('10');
  await settings.getByRole('textbox', { name: 'RenderedView fill' }).fill('#00aa00');
  await settings.getByRole('textbox', { name: 'RenderedView dash pattern' }).fill('4 2');
  await settings.locator('summary').click();

  const panel = page.locator('.svg-inner-wrapper #panel');
  const outline = page.locator('.svg-inner-wrapper #outline');
  const helper = page.locator('.svg-inner-wrapper #helper');
  const roundPoint = page.locator('.svg-inner-wrapper #round_point');
  const crossPoint = page.locator('.svg-inner-wrapper #cross_point');
  await expect(panel).toHaveAttribute('stroke-width', '0.7');
  await expect(outline).toHaveAttribute('stroke-width', '0.7');
  await expect(panel).toHaveAttribute('fill', '#00aa00');
  await expect(panel).toHaveAttribute('opacity', '0.8');
  await expect(panel).toHaveAttribute('stroke-dasharray', '4 2');
  await expect(helper).toHaveAttribute('stroke-width', '0.3');
  await expect(roundPoint).toHaveAttribute('r', '1.6');
  await expect(crossPoint).toHaveAttribute('d', /18\.4 43\.4/);
  const captionFontSize = await page.locator('.svg-inner-wrapper #caption').getAttribute('font-size');
  expect(captionFontSize).toMatch(/^\d+(?:\.\d+)?(?:px)?$/);
  expect(Number.parseFloat(captionFontSize ?? '')).toBeCloseTo(10 * (96 / 72), 8);
  await expect(page.locator('.svg-inner-wrapper #measure path').first()).toHaveAttribute('d', /12\.5/);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export SVG' }).click();
  const download = await downloadPromise;
  const exportPath = await download.path();
  expect(exportPath).not.toBeNull();
  const exportedSvg = await readFile(exportPath!, 'utf8');
  expect(exportedSvg).toMatch(/width="[\d.]+mm" height="[\d.]+mm"/);
  expect(exportedSvg).not.toMatch(/<rect[^>]*width="100%"[^>]*height="100%"/);
  expect(exportedSvg).toMatch(/id="panel"[^>]*fill="#00aa00"[^>]*stroke-width="0\.7(?:mm)?"/);
  expect(exportedSvg).toMatch(/id="helper"[^>]*stroke-width="0\.3(?:mm)?"/);
  expect(exportedSvg).toMatch(/r="1\.6"[^>]*id="round_point"/);
  expect(exportedSvg).toMatch(/d="[^"]*18\.4 43\.4[^"]*"[^>]*id="cross_point"/);
  expect(exportedSvg).toMatch(/font-size="13\.333333333333332px"/);
  expect(exportedSvg).toContain('stroke-dasharray="4 2"');
});

test('RenderedView preview applies one point size to round and glyph shapes', async ({ page }) => {
  await openPlayground(page);
  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await editor.fill(`version: 0.5
scene:
  unit: mm
objects:
  outline:
    type: rect
    size: [20, 10]
    place:
      topLeft: [5, 5]
  round_point:
    type: point
    at: [10, 25]
    meta:
      pointShape: circle
      visible: true
  cross_point:
    type: point
    at: [25, 25]
    meta:
      pointShape: cross
      visible: true
  note:
    type: annotation
    text: Marker test
    leader:
      from: [35, 25]
      to: [45, 25]
    meta:
      visible: true
`);
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });

  const settings = page.locator('.preview-display-settings');
  await settings.locator('summary').click();
  await settings.getByRole('tab', { name: 'RenderedView' }).click();
  const strokeWidth = settings.getByRole('spinbutton', { name: 'RenderedView stroke width' });
  const pointSize = settings.getByRole('spinbutton', { name: 'RenderedView point size' });
  await strokeWidth.fill('0.7');
  await pointSize.fill('3.2');
  await settings.locator('summary').click();

  const outline = page.locator('.svg-inner-wrapper #outline');
  const roundPoint = page.locator('.svg-inner-wrapper #round_point');
  const crossPoint = page.locator('.svg-inner-wrapper #cross_point');
  const annotationMarker = page.locator('.svg-inner-wrapper circle[cx="35"][cy="25"]');
  await expect(outline).toHaveAttribute('stroke-width', '0.7');
  await expect(roundPoint).toHaveAttribute('r', '1.6');
  await expect(crossPoint).toHaveAttribute('d', /23\.4 23\.4/);
  await expect(annotationMarker).toHaveAttribute('r', '0.794');

  await settings.locator('summary').click();
  const markerSize = settings.getByRole('spinbutton', { name: 'RenderedView marker size' });
  await markerSize.fill('3');
  await settings.locator('summary').click();
  await expect(annotationMarker).toHaveAttribute('r', '1.5');

  await settings.locator('summary').click();
  await pointSize.fill('4.2');
  await settings.locator('summary').click();
  await expect(roundPoint).toHaveAttribute('r', '2.1');
  await expect(crossPoint).toHaveAttribute('d', /22\.9 22\.9/);
});

test('keeps configured work-preview point size stable when zoom changes', async ({ page }) => {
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
    meta:
      role: final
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
  await settings.getByRole('spinbutton', { name: 'Point size' }).fill('12');
  await settings.locator('summary').click();

  const point = page.locator('.svg-inner-wrapper #sample_point');
  await expect(point).toHaveAttribute('data-role', 'final');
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

test('keeps dimension captions at the configured size and theme ink across scale and zoom', async ({ page }) => {
  await openPlayground(page);
  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  const source = `version: 0.5
scene:
  scale: "1:4"
meta:
  name: Dimension screen-size test
objects:
  panel:
    type: rect
    size: [40, 30]
    place:
      topLeft: [10, 10]
  centerline_rule:
    type: line
    from: [10, 20]
    to: [50, 20]
    meta:
      role: centerline
      strokeWidth: 8
  sample_point:
    type: point
    at: [70, 60]
  width_dim:
    type: dimension
    kind: linear
    from: panel.bottomLeft
    to: panel.bottomRight
    offset: 15
    text: "40 mm"
  height_dim:
    type: dimension
    kind: linear
    from: panel.topLeft
    to: panel.bottomLeft
    offset: -15
    text: "30 mm"
  diagonal_dim:
    type: dimension
    kind: linear
    from: panel.topLeft
    to: panel.bottomRight
    offset: 15
    text: "50 mm"
  note:
    type: annotation
    text: "Panel note"
    target: panel
    leader:
      from: [50, 10]
      to: [70, 10]
  detail_content:
    type: group
    children: [panel, centerline_rule, sample_point, width_dim, height_dim, diagonal_dim, note]
views:
  detail:
    target: detail_content
    scale: "1:2"
`;
  await editor.fill(source);
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('combobox', { name: 'Visual mode' }).selectOption('Linework');

  const settings = page.locator('.preview-display-settings');
  await settings.locator('summary').click();
  await settings.getByRole('tab', { name: 'Linework' }).click();
  await settings.getByRole('checkbox', { name: 'Show labels' }).check();
  await settings.getByRole('spinbutton', { name: 'Auxiliary text size' }).fill('18');
  await settings.getByRole('spinbutton', { name: 'Helper stroke' }).fill('4');
  await settings.getByRole('combobox', { name: 'Line rendering' }).selectOption('Relative');
  await settings.locator('summary').click();

  const caption = page.locator('.canvas-overlay text').filter({ hasText: '40 mm' }).first();
  const verticalCaption = page.locator('.canvas-overlay text').filter({ hasText: '30 mm' }).first();
  const diagonalCaption = page.locator('.canvas-overlay text').filter({ hasText: '50 mm' }).first();
  const annotation = page.locator('.canvas-overlay text').filter({ hasText: 'Panel note' }).first();
  const dimensionLines = page.locator('.canvas-overlay [data-overlay-object-id="width_dim"] line');
  const annotationLeader = page.locator('.canvas-overlay [data-overlay-object-id="note"] line');
  const helperLine = page.locator('.svg-inner-wrapper #centerline_rule');
  const objectLabel = page.locator('.canvas-overlay text').filter({ hasText: 'sample_point' }).first();
  await expect(caption).toBeVisible();
  await expect(verticalCaption).toBeVisible();
  await expect(diagonalCaption).toBeVisible();
  await expect(annotation).toBeVisible();
  await expect(dimensionLines).toHaveCount(3);
  await expect(annotationLeader).toHaveCount(1);
  await expect(helperLine).toHaveCount(1);
  await expect(objectLabel).toBeVisible();
  await expect(page.locator('.canvas-overlay [data-overlay-object-id="sample_point"] rect')).toHaveCount(0);
  await expect(caption).toHaveAttribute('data-screen-space-size', 'text');
  await expect(verticalCaption).toHaveAttribute('data-screen-space-size', 'text');
  await expect(diagonalCaption).toHaveAttribute('data-screen-space-size', 'text');
  await expect(annotation).toHaveAttribute('data-screen-space-size', 'text');
  await expect(objectLabel).toHaveAttribute('data-screen-space-size', 'text');
  const themeInk = await page.locator('html').evaluate(() => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--ink)';
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  await expect(caption).toHaveCSS('fill', themeInk);
  await expect(verticalCaption).toHaveCSS('fill', themeInk);
  await expect(diagonalCaption).toHaveCSS('fill', themeInk);
  await expect(annotation).toHaveCSS('fill', themeInk);
  await expect(objectLabel).toHaveCSS('fill', themeInk);
  await expect(caption).toHaveAttribute('font-size', '24');
  await expect(verticalCaption).toHaveAttribute('font-size', '24');
  await expect(diagonalCaption).toHaveAttribute('font-size', '24');
  await expect(annotation).toHaveAttribute('font-size', '24');
  await expect(objectLabel).toHaveAttribute('font-size', '24');
  const readHeight = () => caption.evaluate((element) => element.getBoundingClientRect().height);
  const initialHeight = await readHeight();
  const verticalCaptionWidth = await verticalCaption.evaluate((element) => element.getBoundingClientRect().width);
  const readDiagonalFontHeight = () => diagonalCaption.evaluate((element) => {
    const text = element as SVGGraphicsElement;
    const bounds = text.getBBox();
    const matrix = text.getScreenCTM();
    return matrix ? bounds.height * Math.hypot(matrix.c, matrix.d) : 0;
  });
  const diagonalFontHeight = await readDiagonalFontHeight();
  const annotationHeight = await annotation.evaluate((element) => element.getBoundingClientRect().height);
  const labelHeight = await objectLabel.evaluate((element) => element.getBoundingClientRect().height);
  const readScreenStrokeWidth = (element: import('@playwright/test').Locator) => element.evaluate((node) => {
    const matrix = (node as SVGGraphicsElement).getScreenCTM();
    const strokeWidth = Number.parseFloat(getComputedStyle(node).strokeWidth);
    return matrix ? strokeWidth * Math.hypot(matrix.a, matrix.b) : Number.NaN;
  });
  const readConfiguredHelperLineWidth = () => helperLine.evaluate((node) => Number.parseFloat(getComputedStyle(node).strokeWidth));
  const labelTextSize = await objectLabel.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return { width: bounds.width, height: bounds.height };
  });
  expect(initialHeight).toBeGreaterThan(20);
  expect(initialHeight).toBeLessThan(32);
  expect(verticalCaptionWidth).toBeGreaterThan(20);
  expect(verticalCaptionWidth).toBeLessThan(32);
  expect(diagonalFontHeight).toBeGreaterThan(20);
  expect(diagonalFontHeight).toBeLessThan(32);
  expect(annotationHeight).toBeGreaterThan(20);
  expect(annotationHeight).toBeLessThan(32);
  expect(labelTextSize.height).toBeGreaterThan(20);
  expect(labelTextSize.height).toBeLessThan(32);
  const expectWorkOverlayStrokesAtConfiguredWidth = async () => {
    for (const dimensionLine of await dimensionLines.all()) {
      expect(await readScreenStrokeWidth(dimensionLine)).toBeCloseTo(4, 0);
    }
    expect(await readScreenStrokeWidth(annotationLeader)).toBeCloseTo(4, 0);
  };
  await expectWorkOverlayStrokesAtConfiguredWidth();
  expect(await readConfiguredHelperLineWidth()).toBeCloseTo(4, 0);

  await editor.fill(source.replace('scale: "1:4"', 'scale: "1:1"'));
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => Math.abs(await readHeight() - initialHeight)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await verticalCaption.evaluate((element) => element.getBoundingClientRect().width) - verticalCaptionWidth)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await readDiagonalFontHeight() - diagonalFontHeight)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await annotation.evaluate((element) => element.getBoundingClientRect().height) - annotationHeight)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await objectLabel.evaluate((element) => element.getBoundingClientRect().height) - labelHeight)).toBeLessThan(1);
  await expectWorkOverlayStrokesAtConfiguredWidth();
  await expect.poll(readConfiguredHelperLineWidth).toBeCloseTo(4, 0);

  await page.getByRole('combobox', { name: 'Preview target' }).selectOption('view:detail');
  await expect.poll(async () => Math.abs(await readHeight() - initialHeight)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await verticalCaption.evaluate((element) => element.getBoundingClientRect().width) - verticalCaptionWidth)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await readDiagonalFontHeight() - diagonalFontHeight)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await annotation.evaluate((element) => element.getBoundingClientRect().height) - annotationHeight)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await objectLabel.evaluate((element) => element.getBoundingClientRect().height) - labelHeight)).toBeLessThan(1);
  await expectWorkOverlayStrokesAtConfiguredWidth();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => Math.abs(await readHeight() - initialHeight)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await verticalCaption.evaluate((element) => element.getBoundingClientRect().width) - verticalCaptionWidth)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await readDiagonalFontHeight() - diagonalFontHeight)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await annotation.evaluate((element) => element.getBoundingClientRect().height) - annotationHeight)).toBeLessThan(1);
  await expect.poll(async () => Math.abs(await objectLabel.evaluate((element) => element.getBoundingClientRect().height) - labelHeight)).toBeLessThan(1);
  await expectWorkOverlayStrokesAtConfiguredWidth();
});
