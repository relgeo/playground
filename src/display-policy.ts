import type {
  ExportConfig,
  PreviewConfig,
  RenderMode,
  RenderRequest,
  ScreenSpaceConfig,
  VisibilityConfig,
} from '@relgeo/renderer-svg';

export const DISPLAY_PREFERENCES_STORAGE_KEY = 'relgeo_playground_display_preferences_v1';

export type PlaygroundMode = Extract<RenderMode, 'Linework' | 'ShadedView' | 'RenderedView'>;
export type ScreenSpacePolicy = 'Static' | 'Relative';
export type PreviewTargetKind = 'scene' | 'view' | 'sheet';

export interface PreviewTarget {
  kind: PreviewTargetKind;
  id: string | null;
}

export interface DisplayPreferences {
  mode: PlaygroundMode;
  target: PreviewTarget;
  screenSpacePolicy: ScreenSpacePolicy;
  geometryStrokeWidth: number;
  helperStrokeWidth: number;
  pointSize: number;
  arrowheadSize: number;
  markerSize: number;
  nonObjectTextSize: number;
  lineworkColor: string;
  lineworkFillOpacity: number;
  documentRoles: Record<string, boolean>;
  overlays: {
    enabled: boolean;
    anchors: boolean;
    labels: boolean;
    bounds: boolean;
    diagnostics: boolean;
  };
}

export const DEFAULT_DISPLAY_PREFERENCES: DisplayPreferences = {
  mode: 'RenderedView',
  target: { kind: 'scene', id: null },
  screenSpacePolicy: 'Static',
  geometryStrokeWidth: 2,
  helperStrokeWidth: 1,
  pointSize: 4,
  arrowheadSize: 8,
  markerSize: 5,
  nonObjectTextSize: 12,
  lineworkColor: '#1f2937',
  lineworkFillOpacity: 0.5,
  documentRoles: {},
  overlays: {
    enabled: false,
    anchors: false,
    labels: false,
    bounds: false,
    diagnostics: false,
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function positiveNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function opacity(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : fallback;
}

function normalizeTarget(value: unknown): PreviewTarget {
  if (!isRecord(value)) return DEFAULT_DISPLAY_PREFERENCES.target;
  const kind = value.kind;
  if (kind !== 'scene' && kind !== 'view' && kind !== 'sheet') return DEFAULT_DISPLAY_PREFERENCES.target;
  return { kind, id: typeof value.id === 'string' && value.id.length > 0 ? value.id : null };
}

function normalizeRoles(value: unknown): Record<string, boolean> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, boolean] => (
      typeof entry[0] === 'string' && typeof entry[1] === 'boolean'
    )),
  );
}

export function normalizeDisplayPreferences(value: unknown): DisplayPreferences {
  if (!isRecord(value)) return DEFAULT_DISPLAY_PREFERENCES;
  const overlays = isRecord(value.overlays) ? value.overlays : {};
  const policy = value.screenSpacePolicy === 'Relative' ? 'Relative' : 'Static';
  const mode = value.mode === 'Linework' || value.mode === 'ShadedView' || value.mode === 'RenderedView'
    ? value.mode
    : DEFAULT_DISPLAY_PREFERENCES.mode;

  return {
    mode,
    target: normalizeTarget(value.target),
    screenSpacePolicy: policy,
    geometryStrokeWidth: positiveNumber(value.geometryStrokeWidth, DEFAULT_DISPLAY_PREFERENCES.geometryStrokeWidth),
    helperStrokeWidth: positiveNumber(value.helperStrokeWidth, DEFAULT_DISPLAY_PREFERENCES.helperStrokeWidth),
    pointSize: positiveNumber(value.pointSize, DEFAULT_DISPLAY_PREFERENCES.pointSize),
    arrowheadSize: positiveNumber(value.arrowheadSize, DEFAULT_DISPLAY_PREFERENCES.arrowheadSize),
    markerSize: positiveNumber(value.markerSize, DEFAULT_DISPLAY_PREFERENCES.markerSize),
    nonObjectTextSize: positiveNumber(value.nonObjectTextSize, DEFAULT_DISPLAY_PREFERENCES.nonObjectTextSize),
    lineworkColor: typeof value.lineworkColor === 'string' && value.lineworkColor.length > 0
      ? value.lineworkColor
      : DEFAULT_DISPLAY_PREFERENCES.lineworkColor,
    lineworkFillOpacity: opacity(value.lineworkFillOpacity, DEFAULT_DISPLAY_PREFERENCES.lineworkFillOpacity),
    documentRoles: normalizeRoles(value.documentRoles),
    overlays: {
      enabled: overlays.enabled === true,
      anchors: overlays.anchors === true,
      labels: overlays.labels === true,
      bounds: overlays.bounds === true,
      diagnostics: overlays.diagnostics === true,
    },
  };
}

export function readDisplayPreferences(storage?: Pick<Storage, 'getItem'> | null): DisplayPreferences {
  try {
    const raw = storage?.getItem(DISPLAY_PREFERENCES_STORAGE_KEY);
    return raw ? normalizeDisplayPreferences(JSON.parse(raw)) : DEFAULT_DISPLAY_PREFERENCES;
  } catch {
    return DEFAULT_DISPLAY_PREFERENCES;
  }
}

export function persistDisplayPreferences(
  preferences: DisplayPreferences,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    storage?.setItem(DISPLAY_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Browser storage is an optional preference cache, never a render dependency.
  }
}

function targetConfig(target: PreviewTarget): PreviewConfig['target'] {
  if (target.kind === 'sheet' && target.id) return { sheetId: target.id };
  if (target.kind === 'view' && target.id) return { viewId: target.id };
  return undefined;
}

function screenSpaceConfig(preferences: DisplayPreferences): ScreenSpaceConfig {
  return {
    policy: preferences.screenSpacePolicy,
    strokeWidth: preferences.geometryStrokeWidth,
    helperStrokeWidth: preferences.helperStrokeWidth,
    pointSize: preferences.pointSize,
    arrowheadSize: preferences.arrowheadSize,
    markerSize: preferences.markerSize,
    nonObjectTextSize: preferences.nonObjectTextSize,
  };
}

function visibilityConfig(preferences: DisplayPreferences): VisibilityConfig {
  return {
    roles: Object.fromEntries(Object.entries(preferences.documentRoles).map(([role, visible]) => [role, visible])),
    overlays: preferences.overlays,
  };
}

export function toPreviewConfig(preferences: DisplayPreferences): PreviewConfig {
  return {
    mode: preferences.mode,
    target: targetConfig(preferences.target),
    screenSpace: screenSpaceConfig(preferences),
    visibility: visibilityConfig(preferences),
    linework: {
      color: preferences.lineworkColor,
      fillOpacity: preferences.lineworkFillOpacity,
    },
  };
}

export interface ExportMappingOptions {
  copyPreviewVisibility?: boolean;
  metadata?: ExportConfig['metadata'];
}

export function toExportConfig(
  preferences: DisplayPreferences,
  options: ExportMappingOptions = {},
): ExportConfig {
  const config: ExportConfig = {
    format: 'svg',
    target: targetConfig(preferences.target),
    visibility: options.copyPreviewVisibility
      ? { roles: { ...preferences.documentRoles } }
      : { roles: {} },
    metadata: options.metadata,
  };

  return config;
}

export function toPreviewRenderRequest(preferences: DisplayPreferences): RenderRequest {
  return { mode: preferences.mode, preview: toPreviewConfig(preferences) };
}

export function toExportRenderRequest(
  preferences: DisplayPreferences,
  options: ExportMappingOptions = {},
): RenderRequest {
  return { mode: 'RenderedView', export: toExportConfig(preferences, options) };
}
