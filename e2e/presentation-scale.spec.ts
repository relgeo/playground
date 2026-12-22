import { expect, test, type Locator, type Page } from '@playwright/test';
import { SVG_RENDERER_CAPABILITIES } from '@relgeo/renderer-svg';

test.setTimeout(60_000);

async function openScaledScene(page: Page) {
  await page.goto('./');
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });
  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await expect(editor).toBeVisible();
  await editor.fill(`version: 0.5
scene: {unit: mm, scale: "1:4", padding: 5}
objects:
  edge:
    type: line
    from: [0, 0]
    to: [100, 0]
    meta: {stroke: "#000000", strokeWidth: 1mm}
  zero:
    type: dimension
    kind: linear
    from: [0, 10]
    to: [20, 10]
    offset: 0
    text: "zero"
  negative:
    type: dimension
    kind: linear
    from: [0, 20]
    to: [20, 20]
    offset: -5
    text: "negative"
`);
  const mode = page.getByRole('combobox', { name: 'Visual mode' });
  await mode.selectOption('RenderedView');
  return mode;
}

test('result strokes respect presentation scale', async ({ page }) => {
  // The public-registry gate can still install a renderer predating this
  // capability. Candidate renderers must exercise it before release.
  test.skip(!('physicalPreviewStrokes' in SVG_RENDERER_CAPABILITIES)
    || SVG_RENDERER_CAPABILITIES.physicalPreviewStrokes !== true,
  'Installed renderer does not yet advertise physical preview strokes.');
  await openScaledScene(page);
  const edge = page.locator('.svg-inner-wrapper #edge');
  await expect(edge).toHaveAttribute('stroke-width', '4', { timeout: 20_000 });

  // Normalize the transformed stroke to the outer SVG's physical user units.
  const physicalWidth = (element: Locator) => element.evaluate((node) => {
    const shape = node as SVGGraphicsElement;
    const root = shape.ownerSVGElement!;
    const local = shape.getScreenCTM()!;
    const outer = root.getScreenCTM()!;
    return Number.parseFloat(getComputedStyle(shape).strokeWidth)
      * Math.hypot(local.a, local.b) / Math.hypot(outer.a, outer.b);
  });
  expect(await physicalWidth(edge)).toBeCloseTo(1, 5);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect(await physicalWidth(edge)).toBeCloseTo(1, 5);
});

test('work dimensions respect zero and negative offsets at presentation scale', async ({ page }) => {
  const mode = await openScaledScene(page);
  await mode.selectOption('Linework');
  const zero = page.locator('.canvas-overlay [data-overlay-object-id="zero"] line').nth(2);
  const negative = page.locator('.canvas-overlay [data-overlay-object-id="negative"] line').nth(2);
  await expect(zero).toHaveAttribute('y1', '10', { timeout: 20_000 });
  await expect(negative).toHaveAttribute('y1', '0');
  await mode.selectOption('ShadedView');
  await expect(zero).toHaveAttribute('y1', '10');
  await expect(negative).toHaveAttribute('y1', '0');
});
