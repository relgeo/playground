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
      pointSize: 6,
      arrowheadSize: 10,
      markerSize: 7,
      nonObjectTextSize: 14,
    });
    expect(request.preview?.linework).toEqual({ color: '#123456', fillOpacity: 0.35 });
  });

  it('maps document visibility and editor overlays to separate config groups', () => {
    const preferences = normalizeDisplayPreferences({
      documentRoles: { guide: false, dimension: true },
      overlays: { enabled: true, anchors: true, labels: false, bounds: true },
    });
    const preview = toPreviewConfig(preferences);

    expect(preview.visibility?.roles).toEqual({ guide: false, dimension: true });
    expect(preview.visibility?.overlays).toEqual({
      enabled: true,
      anchors: true,
      labels: false,
      bounds: true,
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
      visibility: { roles: {} },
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
});
