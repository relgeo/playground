import { describe, expect, it } from 'vitest';
import type { ResolvedScene } from '@relgeo/core';
import {
  computeFitZoomPercent,
  computePreviewScreenScale,
  getPreviewFrameSize,
  getPreviewPresentationGeometry,
  getPreviewDimensionOffset,
  getPreviewSceneForView,
} from '../preview-geometry';

describe('preview geometry', () => {
  it('preserves zero and signed dimension offsets at scene and view scales', () => {
    expect(getPreviewDimensionOffset(0, 0.25)).toBe(0);
    expect(getPreviewDimensionOffset(-10, 0.25)).toBe(-40);
    expect(getPreviewDimensionOffset(10, 2)).toBe(5);
    expect(getPreviewDimensionOffset(undefined, 0.25)).toBe(60);
    expect(getPreviewDimensionOffset(10, 0)).toBe(10);
  });
  const createScene = (unit: ResolvedScene['unit']): ResolvedScene => ({
    unit,
    autoSize: true,
    padding: 2,
    objects: {},
    parameters: {},
    values: {},
    bbox: { x: 0, y: 0, width: 10, height: 10 },
  });

  it('uses the selected view scale and bounds for the preview frame', () => {
    const scene: ResolvedScene = {
      ...createScene('mm'),
      scale: '1:4',
      scaleFactor: 0.25,
      views: {
        detail: {
          id: 'detail', target: 'panel', scale: '2:1', scaleFactor: 2,
          objects: {}, bbox: { x: 10, y: 20, width: 40, height: 20 },
        },
      },
    };
    const view = getPreviewSceneForView(scene, 'detail')!;
    expect(view.bbox).toEqual({ x: 5, y: 10, width: 20, height: 10 });
    expect(view.scaleFactor).toBe(2);
    expect(getPreviewFrameSize(view, null, 'logical')).toEqual({ width: 44, height: 24 });
    expect(getPreviewSceneForView(scene, 'missing')).toBe(scene);
  });

  it('keeps the same logical preview frame for mm and m scenes with identical geometry', () => {
    expect(getPreviewFrameSize(createScene('mm'), null, 'logical')).toEqual({ width: 14, height: 14 });
    expect(getPreviewFrameSize(createScene('m'), null, 'logical')).toEqual({ width: 14, height: 14 });
  });

  it('uses physical frame size for model preview geometry', () => {
    const mmFrame = getPreviewFrameSize(createScene('mm'), null, 'physical');
    const mFrame = getPreviewFrameSize(createScene('m'), null, 'physical');

    expect(mmFrame?.width).toBeCloseTo(52.9133858274, 8);
    expect(mmFrame?.height).toBeCloseTo(52.9133858274, 8);
    expect(mFrame?.width).toBeCloseTo(52913.3858274, 4);
    expect(mFrame?.height).toBeCloseTo(52913.3858274, 4);
  });

  it('uses post-scale presentation bounds and fixed frame dimensions', () => {
    const scene: ResolvedScene = {
      ...createScene('px'),
      scale: '1:4',
      scaleFactor: 0.25,
      presentationBbox: { x: 0, y: 0, width: 2.5, height: 1.25 },
      width: 40,
      height: 30,
      widthExplicit: true,
      heightExplicit: true,
    };

    expect(getPreviewFrameSize(scene, null, 'logical')).toEqual({ width: 40, height: 30 });
  });

  it('projects the interactive overlay into the same scaled frame as export', () => {
    const scene: ResolvedScene = {
      ...createScene('px'),
      scale: '1:4',
      scaleFactor: 0.25,
      width: 40,
      height: 30,
      widthExplicit: true,
      heightExplicit: true,
      alignment: 'topLeft',
    };

    expect(getPreviewPresentationGeometry(scene)).toEqual({
      viewBox: '0 0 40 30',
      transform: expect.stringContaining('scale(0.25)'),
    });
  });

  it('computes different fit zoom for mm and m scenes when using physical geometry semantics', () => {
    const mmFrame = getPreviewFrameSize(createScene('mm'), null, 'physical');
    const mFrame = getPreviewFrameSize(createScene('m'), null, 'physical');

    expect(computeFitZoomPercent(mmFrame, 760, 560)).toBeCloseTo(1058.33, 2);
    expect(computeFitZoomPercent(mFrame, 760, 560)).toBeCloseTo(1.06, 2);
  });

  it('keeps preview screen scale consistent for equivalent mm and m fit scenes', () => {
    const mmLogical = getPreviewFrameSize(createScene('mm'), null, 'logical');
    const mmPhysical = getPreviewFrameSize(createScene('mm'), null, 'physical');
    const mLogical = getPreviewFrameSize(createScene('m'), null, 'logical');
    const mPhysical = getPreviewFrameSize(createScene('m'), null, 'physical');

    const mmZoom = computeFitZoomPercent(mmPhysical, 760, 560);
    const mZoom = computeFitZoomPercent(mPhysical, 760, 560);

    const mmScale = computePreviewScreenScale(mmLogical, mmPhysical, mmZoom!);
    const mScale = computePreviewScreenScale(mLogical, mPhysical, mZoom!);

    expect(mmScale?.pxPerSceneUnit).toBeCloseTo(mScale!.pxPerSceneUnit, 0);
    expect(mmScale?.sceneUnitsPerPx).toBeCloseTo(mScale!.sceneUnitsPerPx, 3);
  });

  it('derives overlay scale from screen scale instead of legacy zoom inversion', () => {
    const mmLogical = getPreviewFrameSize(createScene('mm'), null, 'logical');
    const mmPhysical = getPreviewFrameSize(createScene('mm'), null, 'physical');
    const mLogical = getPreviewFrameSize(createScene('m'), null, 'logical');
    const mPhysical = getPreviewFrameSize(createScene('m'), null, 'physical');

    const mmScale = computePreviewScreenScale(mmLogical, mmPhysical, 961);
    const mScale = computePreviewScreenScale(mLogical, mPhysical, 0.96);

    expect(mmScale?.sceneUnitsPerPx).toBeGreaterThan(0.02);
    expect(mmScale?.sceneUnitsPerPx).toBeLessThan(0.03);
    expect(mScale?.sceneUnitsPerPx).toBeGreaterThan(0.02);
    expect(mScale?.sceneUnitsPerPx).toBeLessThan(0.03);
    expect(mScale?.sceneUnitsPerPx).not.toBeCloseTo(100 / 0.96, 2);
  });

  it('prefers selected sheet dimensions when present', () => {
    const scene: ResolvedScene = {
      ...createScene('mm'),
      sheets: {
        main: {
          id: 'main',
          width: 297,
          height: 210,
          views: [],
        },
      },
    };

    expect(getPreviewFrameSize(scene, 'main', 'logical')).toEqual({ width: 297, height: 210 });
    const physicalSheetFrame = getPreviewFrameSize(scene, 'main', 'physical');
    expect(physicalSheetFrame?.width).toBeCloseTo(1122.519685, 6);
    expect(physicalSheetFrame?.height).toBeCloseTo(793.700787, 6);
  });

  it('rejects non-finite frames instead of producing an invalid zoom', () => {
    expect(computeFitZoomPercent({ width: Number.NaN, height: 100 }, 760, 560)).toBeNull();
    expect(computeFitZoomPercent({ width: Number.POSITIVE_INFINITY, height: 100 }, 760, 560)).toBeNull();
    expect(computeFitZoomPercent({ width: 100, height: 100 }, Number.NaN, 560)).toBeNull();
  });

  it('uses the limiting axis for wide and tall frames', () => {
    expect(computeFitZoomPercent({ width: 200, height: 100 }, 400, 300)).toBe(200);
    expect(computeFitZoomPercent({ width: 100, height: 200 }, 400, 300)).toBe(150);
  });

  it('clamps extreme fit results to the supported zoom range', () => {
    expect(computeFitZoomPercent({ width: 1, height: 1 }, 1000, 1000)).toBe(10000);
    expect(computeFitZoomPercent({ width: 100000, height: 100000 }, 1, 1)).toBe(0.01);
  });

  it('rejects empty or negative frames and containers', () => {
    expect(computeFitZoomPercent({ width: 0, height: 100 }, 760, 560)).toBeNull();
    expect(computeFitZoomPercent({ width: 100, height: -1 }, 760, 560)).toBeNull();
    expect(computeFitZoomPercent({ width: 100, height: 100 }, 0, 560)).toBeNull();
  });

  it('rejects invalid selected-sheet dimensions before they reach CSS zoom', () => {
    const scene: ResolvedScene = {
      ...createScene('mm'),
      sheets: {
        broken: {
          id: 'broken',
          width: Number.NaN,
          height: 210,
          views: [],
        },
      },
    };

    const frame = getPreviewFrameSize(scene, 'broken', 'physical');
    expect(frame?.width).toBeNaN();
    expect(computeFitZoomPercent(frame, 760, 560)).toBeNull();
  });
});
