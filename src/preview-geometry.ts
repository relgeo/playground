import type { ResolvedScene } from '@relgeo/core';

export interface PreviewFrameSize {
  width: number;
  height: number;
}

export interface PreviewScreenScale {
  pxPerSceneUnit: number;
  sceneUnitsPerPx: number;
}

export interface PreviewPresentationGeometry {
  viewBox: string;
  transform: string;
}

export type PreviewFrameSemantics = 'logical' | 'physical';

export function getPreviewDimensionOffset(offset: number | undefined, presentationScale: number): number {
  const scale = Number.isFinite(presentationScale) && presentationScale > 0 ? presentationScale : 1;
  return (offset ?? 15) / scale;
}

/** Resolve the same frame and scale used by the renderer for a selected view. */
export function getPreviewSceneForView(scene: ResolvedScene | undefined, viewId?: string | null): ResolvedScene | undefined {
  const view = viewId ? scene?.views?.[viewId] : undefined;
  if (!scene || !view) return scene;
  const scale = Number.isFinite(view.scaleFactor) && view.scaleFactor > 0 ? view.scaleFactor : 1;
  return {
    ...scene,
    objects: view.objects,
    scale: view.scale,
    scaleFactor: scale,
    presentationScale: scale,
    selectedViewId: viewId ?? undefined,
    bbox: {
      x: view.bbox.x / scale,
      y: view.bbox.y / scale,
      width: view.bbox.width / scale,
      height: view.bbox.height / scale,
    },
    presentationBbox: view.bbox,
  };
}

export function getUnitToCssPxRatio(unit: ResolvedScene['unit']): number {
  switch (unit) {
    case 'mm':
      return 3.7795275591;
    case 'cm':
      return 37.795275591;
    case 'in':
      return 96;
    case 'm':
      return 3779.5275591;
    case 'px':
    default:
      return 1;
  }
}

function getCssLengthValue(value: number, unit: ResolvedScene['unit']): string {
  if (unit === 'm') return `${value * 1000}mm`;
  return `${value}${unit}`;
}

function getPresentationFrame(scene: ResolvedScene, minAutoSize = 0): PreviewFrameSize {
  const padding = scene.padding ?? 20;
  const scale = scene.scaleFactor ?? 1;
  const bbox = scene.presentationBbox ?? {
    x: scene.bbox.x * scale,
    y: scene.bbox.y * scale,
    width: scene.bbox.width * scale,
    height: scene.bbox.height * scale,
  };
  const widthExplicit = scene.widthExplicit ?? scene.width !== undefined;
  const heightExplicit = scene.heightExplicit ?? scene.height !== undefined;
  const autoWidth = Math.max(bbox.width, minAutoSize);
  const autoHeight = Math.max(bbox.height, minAutoSize);

  if (widthExplicit && heightExplicit) {
    return { width: scene.width!, height: scene.height! };
  }
  if (widthExplicit) {
    const innerWidth = Math.max(scene.width! - padding * 2, 0);
    const height = bbox.width > 0
      ? Math.max(bbox.height, minAutoSize) * (innerWidth / bbox.width) + padding * 2
      : autoHeight + padding * 2;
    return { width: scene.width!, height };
  }
  if (heightExplicit) {
    const innerHeight = Math.max(scene.height! - padding * 2, 0);
    const width = bbox.height > 0
      ? Math.max(bbox.width, minAutoSize) * (innerHeight / bbox.height) + padding * 2
      : autoWidth + padding * 2;
    return { width, height: scene.height! };
  }
  return { width: autoWidth + padding * 2, height: autoHeight + padding * 2 };
}

export function getPreviewPresentationGeometry(scene: ResolvedScene, minAutoSize = 0): PreviewPresentationGeometry {
  const padding = scene.padding ?? 20;
  const scale = scene.scaleFactor ?? 1;
  const { x, y, width, height } = scene.bbox;
  const originDx = scene.origin === 'center' ? -(x + width / 2) : 0;
  const originDy = scene.origin === 'bottom-left'
    ? -(y + height)
    : scene.origin === 'center'
      ? -(y + height / 2)
      : 0;
  const orientationSign = scene.orientation === 'y-up' ? -1 : 1;
  const projectedCorners = [
    { x: (x + originDx) * scale, y: (y + originDy) * scale * orientationSign },
    { x: (x + width + originDx) * scale, y: (y + originDy) * scale * orientationSign },
    { x: (x + originDx) * scale, y: (y + height + originDy) * scale * orientationSign },
    { x: (x + width + originDx) * scale, y: (y + height + originDy) * scale * orientationSign },
  ];
  const projectedMinX = Math.min(...projectedCorners.map(point => point.x));
  const projectedMinY = Math.min(...projectedCorners.map(point => point.y));
  const projectedWidth = Math.max(...projectedCorners.map(point => point.x)) - projectedMinX;
  const projectedHeight = Math.max(...projectedCorners.map(point => point.y)) - projectedMinY;
  const frame = getPresentationFrame(scene, minAutoSize);
  const innerWidth = Math.max(frame.width - padding * 2, 0);
  const innerHeight = Math.max(frame.height - padding * 2, 0);
  const horizontal = scene.alignment?.endsWith('Left')
    ? 0
    : scene.alignment?.endsWith('Right')
      ? innerWidth - projectedWidth
      : (innerWidth - projectedWidth) / 2;
  const vertical = scene.alignment?.startsWith('top')
    ? 0
    : scene.alignment?.startsWith('bottom')
      ? innerHeight - projectedHeight
      : (innerHeight - projectedHeight) / 2;
  const translateX = padding + horizontal - projectedMinX;
  const translateY = padding + vertical - projectedMinY;

  return {
    viewBox: `0 0 ${frame.width} ${frame.height}`,
    transform: `translate(${translateX}, ${translateY}) scale(1, ${orientationSign}) translate(${originDx * scale}, ${originDy * scale}) scale(${scale})`,
  };
}

export function getPreviewFrameSize(
  scene?: ResolvedScene,
  selectedSheetId?: string | null,
  semantics: PreviewFrameSemantics = 'logical'
): PreviewFrameSize | null {
  if (!scene) return null;

  if (selectedSheetId && scene.sheets?.[selectedSheetId]) {
    const sheet = scene.sheets[selectedSheetId];
    const ratio = semantics === 'physical' ? getUnitToCssPxRatio(scene.unit) : 1;
    return {
      width: sheet.width * ratio,
      height: sheet.height * ratio,
    };
  }

  if (!scene.bbox) {
    return null;
  }

  const ratio = semantics === 'physical' ? getUnitToCssPxRatio(scene.unit) : 1;
  const frame = getPresentationFrame(scene);
  return {
    width: frame.width * ratio,
    height: frame.height * ratio,
  };
}

export function getPreviewFrameCssSize(
  scene?: ResolvedScene,
  selectedSheetId?: string | null
): PreviewFrameSize | null {
  if (!scene) return null;

  if (selectedSheetId && scene.sheets?.[selectedSheetId]) {
    return {
      width: Number.NaN,
      height: Number.NaN,
    };
  }

  if (!scene.bbox) {
    return null;
  }

  const frame = getPresentationFrame(scene);
  return {
    width: frame.width,
    height: frame.height,
  };
}

export function formatPreviewFrameCssLength(
  scene: ResolvedScene,
  value: number
): string {
  return getCssLengthValue(value, scene.unit);
}

export function computeFitZoomPercent(
  frame: PreviewFrameSize | null,
  containerWidth: number,
  containerHeight: number
): number | null {
  if (!frame) return null;
  if (![frame.width, frame.height, containerWidth, containerHeight].every(Number.isFinite)) return null;
  if (frame.width <= 0 || frame.height <= 0) return null;
  if (containerWidth <= 0 || containerHeight <= 0) return null;

  const scaleX = containerWidth / frame.width;
  const scaleY = containerHeight / frame.height;
  const zoom = Math.min(scaleX, scaleY) * 100;

  return Math.min(10000, Math.max(0.01, Math.round(zoom * 100) / 100));
}

export function computePreviewScreenScale(
  logicalFrame: PreviewFrameSize | null,
  physicalFrame: PreviewFrameSize | null,
  zoomPercent: number
): PreviewScreenScale | null {
  if (!logicalFrame || !physicalFrame) return null;
  if (logicalFrame.width <= 0 || logicalFrame.height <= 0) return null;
  if (physicalFrame.width <= 0 || physicalFrame.height <= 0) return null;
  if (zoomPercent <= 0) return null;

  const displayWidthPx = physicalFrame.width * (zoomPercent / 100);
  const displayHeightPx = physicalFrame.height * (zoomPercent / 100);
  const pxPerSceneUnitX = displayWidthPx / logicalFrame.width;
  const pxPerSceneUnitY = displayHeightPx / logicalFrame.height;
  const pxPerSceneUnit = Math.max(0.0001, Math.min(pxPerSceneUnitX, pxPerSceneUnitY));

  return {
    pxPerSceneUnit,
    sceneUnitsPerPx: 1 / pxPerSceneUnit,
  };
}
