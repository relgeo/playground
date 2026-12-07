import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DISPLAY_PREFERENCES,
  DISPLAY_PREFERENCES_STORAGE_KEY,
  normalizeDisplayPreferences,
  persistDisplayPreferences,
  readDisplayPreferences,
  toExportConfig,
  toPreviewConfig,
  toPreviewRenderRequest,
} from '../display-policy';

describe('Playground display policy boundary', () => {
  it('keeps target and visual mode as separate request fields', () => {
    const preferences = normalizeDisplayPreferences({
      mode: 'Linework',
      target: { kind: 'sheet', id: 'a4-main' },
      screenSpacePolicy: 'Relative',
    });
    const request = toPreviewRenderRequest(preferences);

    expect(request.mode).toBe('Linework');
    expect(request.preview?.mode).toBe('Linework');
    expect(request.preview?.target).toEqual({ sheetId: 'a4-main' });
    expect(request.preview?.screenSpace?.policy).toBe('Relative');
  });

  it('maps a selected view to the renderer view target', () => {
    const request = toPreviewRenderRequest(normalizeDisplayPreferences({
      target: { kind: 'view', id: 'front-view' },
    }));

    expect(request.preview?.target).toEqual({ viewId: 'front-view' });
  });

  it('maps stored display controls into renderer screen-space policy', () => {
    const request = toPreviewRenderRequest(normalizeDisplayPreferences({
      geometryStrokeWidth: 3.5,
      helperStrokeWidth: 1.5,
      pointSize: 6,
      arrowheadSize: 10,
      markerSize: 7,
      nonObjectTextSize: 14,
      lineworkColor: '#123456',
      lineworkFillOpacity: 0.35,
    }));

    expect(request.preview?.screenSpace).toMatchObject({
      strokeWidth: 3.5,
      helperStrokeWidth: 1.5,
      pointSize: 3,
      arrowheadSize: 10,
      markerSize: 7,
      nonObjectTextSize: 14 * (96 / 72),
    });
    expect(request.preview?.linework).toEqual({ color: '#123456', fillOpacity: 0.35 });
  });

  it('maps document visibility and editor overlays to separate config groups', () => {
    const preferences = normalizeDisplayPreferences({
      documentRoles: { guide: false, dimension: true },
      overlays: { enabled: true, anchors: true, labels: false, bounds: true },
    });
    const preview = toPreviewConfig(preferences);

    expect(preview.visibility?.roles).toEqual({
      construction: false,
      point: false,
      guide: false,
      dimension: true,
      annotation: true,
    });
    expect(preview.visibility?.overlays).toEqual({
      enabled: false,
      anchors: false,
      labels: false,
      bounds: false,
      diagnostics: false,
    });
  });

  it('creates an export config without viewport mode, zoom, or overlays', () => {
    const preferences = normalizeDisplayPreferences({
      mode: 'Linework',
      target: { kind: 'sheet', id: 'main' },
      overlays: { enabled: true, anchors: true, labels: true, bounds: true },
      documentRoles: { guide: false },
    });
    const exportConfig = toExportConfig(preferences);

    expect(exportConfig).toEqual({
      format: 'svg',
      target: { sheetId: 'main' },
      visibility: { roles: { construction: false, point: false, dimension: true, annotation: true } },
      style: {
        opacity: 1,
        strokeWidth: 0.529,
        helperStrokeWidth: 0.265,
        pointSize: 2.117,
        arrowheadSize: 2.117,
        markerSize: 1.588,
        fontSize: 8 * (96 / 72),
      },
      metadata: undefined,
    });
    expect(exportConfig.visibility?.overlays).toBeUndefined();
  });

  it('persists only browser preferences and recovers from malformed storage', () => {
    let value: string | null = null;
    const storage = {
      getItem: (key: string) => key === DISPLAY_PREFERENCES_STORAGE_KEY ? value : null,
      setItem: (key: string, next: string) => {
        if (key === DISPLAY_PREFERENCES_STORAGE_KEY) value = next;
      },
    };
    const preferences = { ...DEFAULT_DISPLAY_PREFERENCES, mode: 'ShadedView' as const };

    persistDisplayPreferences(preferences, storage);
    expect(readDisplayPreferences(storage).mode).toBe('ShadedView');
    value = '{bad';
    expect(readDisplayPreferences(storage)).toEqual(DEFAULT_DISPLAY_PREFERENCES);
  });

  it('keeps settings separate by display mode and exports RenderedView visibility', () => {
    const preferences = normalizeDisplayPreferences({
      mode: 'Linework',
      modes: {
        Linework: { documentRoles: { point: true } },
        RenderedView: { documentRoles: { construction: true, annotation: false } },
      },
    });

    expect(toPreviewConfig(preferences).visibility?.roles).toMatchObject({ point: true });
    expect(toExportConfig(preferences).visibility?.roles).toMatchObject({ construction: true, annotation: false });
    expect(toExportConfig(preferences).visibility?.roles).not.toHaveProperty('point', true);
  });

  it('uses populated physical RenderedView defaults in preview and SVG export', () => {
    const preferences = normalizeDisplayPreferences({});
    const previewStyle = toPreviewConfig(preferences).renderedStyle;
    const exportStyle = toExportConfig(preferences).style;

    expect(previewStyle).toMatchObject({
      opacity: 1,
      strokeWidth: 0.529,
      helperStrokeWidth: 0.265,
      pointSize: 2.117,
      arrowheadSize: 2.117,
      markerSize: 1.588,
      fontSize: 8 * (96 / 72),
    });
    expect(exportStyle).toEqual(previewStyle);
  });

  it('uses work-mode overlay toggles for dimension and annotation roles', () => {
    const preferences = normalizeDisplayPreferences({
      mode: 'Linework',
      target: { kind: 'scene', id: null },
      modes: {
        Linework: {
          documentRoles: { dimension: true, annotation: true },
          showDimensions: true,
          showAnnotations: false,
        },
      },
    });

    expect(toPreviewConfig(preferences).visibility?.roles).toMatchObject({
      dimension: false,
      annotation: false,
    });
  });

  it('uses RenderedView roles as the sole source for preview and export visibility', () => {
    const preferences = normalizeDisplayPreferences({
      mode: 'RenderedView',
      modes: {
        RenderedView: {
          documentRoles: { dimension: true, annotation: false },
          showDimensions: false,
          showAnnotations: true,
        },
      },
    });

    expect(toPreviewConfig(preferences).visibility?.roles).toMatchObject({
      dimension: true,
      annotation: false,
    });
    expect(toExportConfig(preferences).visibility?.roles).toMatchObject({
      dimension: true,
      annotation: false,
    });
  });

  it('keeps grid visibility in the selected preview mode and out of export configuration', () => {
    const preferences = normalizeDisplayPreferences({
      mode: 'Linework',
      modes: { Linework: { showGrid: false } },
    });

    expect(preferences.showGrid).toBe(false);
    expect(preferences.modes.ShadedView.showGrid).toBe(true);
    expect(toExportConfig(preferences)).not.toHaveProperty('showGrid');
  });

  it('maps RenderedView fallback styling into SVG export', () => {
    const preferences = normalizeDisplayPreferences({
      modes: {
        RenderedView: {
          exportStyle: {
            stroke: '#123456',
            fill: 'none',
            opacity: 0.6,
            strokeWidth: 2.5,
            dash: '4 2',
            fontSize: 16,
          },
        },
      },
    });

    expect(toExportConfig(preferences).style).toEqual({
      stroke: '#123456',
      fill: 'none',
      opacity: 0.6,
      strokeWidth: 2.5,
      helperStrokeWidth: 0.265,
      pointSize: 2.117,
      arrowheadSize: 2.117,
      markerSize: 1.588,
      dash: '4 2',
      fontSize: 16 * (96 / 72),
    });
  });
});
