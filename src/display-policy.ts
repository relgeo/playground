import type {
  ExportConfig,
  PreviewConfig,
  RenderMode,
  RenderRequest,
  ScreenSpaceConfig,
  VisibilityConfig,
} from '@relgeo/renderer-svg';

export const DISPLAY_PREFERENCES_STORAGE_KEY = 'relgeo_playground_display_preferences_v1';
const DISPLAY_PREFERENCES_SCHEMA_VERSION = 3;

export type PlaygroundMode = Extract<RenderMode, 'Linework' | 'ShadedView' | 'RenderedView'>;
export type ScreenSpacePolicy = 'Static' | 'Relative';
export type PreviewTargetKind = 'scene' | 'view' | 'sheet';

export interface PreviewTarget {
  kind: PreviewTargetKind;
  id: string | null;
}

export interface DisplayModePreferences {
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
  showDimensions: boolean;
  showAnnotations: boolean;
  showSegments: boolean;
  showGrid: boolean;
  exportStyle: {
    stroke?: string;
    fill?: string;
    opacity?: number;
    strokeWidth?: number;
    helperStrokeWidth?: number;
    pointSize?: number;
    arrowheadSize?: number;
    markerSize?: number;
    dash?: string;
    fontSize?: number;
  };
  overlays: {
    enabled: boolean;
    anchors: boolean;
    labels: boolean;
    bounds: boolean;
    diagnostics: boolean;
  };
}

export const DISPLAY_MODES: PlaygroundMode[] = ['Linework', 'ShadedView', 'RenderedView'];

// Equivalent to the accepted work-preview defaults at 96 CSS px per inch.
// RenderedView stores these fallbacks in physical millimeters; font remains pt.
export const DEFAULT_RENDERED_VIEW_STYLE: DisplayModePreferences['exportStyle'] = {
  opacity: 1,
  strokeWidth: 0.529,
  helperStrokeWidth: 0.265,
  pointSize: 2.117,
  arrowheadSize: 2.117,
  markerSize: 1.588,
  fontSize: 8,
};

export const DEFAULT_MODE_DISPLAY_PREFERENCES: DisplayModePreferences = {
  screenSpacePolicy: 'Static',
  geometryStrokeWidth: 2,
  helperStrokeWidth: 1,
  // UI value is the marker diameter; renderer screenSpace.pointSize is a radius.
  pointSize: 8,
  arrowheadSize: 8,
  markerSize: 5,
  nonObjectTextSize: 12,
  lineworkColor: '#1f2937',
  lineworkFillOpacity: 0.5,
  documentRoles: { construction: false, point: false },
  showDimensions: true,
  showAnnotations: true,
  showSegments: false,
  showGrid: true,
  exportStyle: DEFAULT_RENDERED_VIEW_STYLE,
  overlays: {
    enabled: false,
    anchors: false,
    labels: false,
    bounds: false,
    diagnostics: false,
  },
};

export const DEFAULT_WORK_MODE_DISPLAY_PREFERENCES: DisplayModePreferences = {
  ...DEFAULT_MODE_DISPLAY_PREFERENCES,
  markerSize: 6,
  nonObjectTextSize: 8,
  exportStyle: {},
  documentRoles: {
    point: true,
    final: true,
    construction: true,
    guide: true,
    centerline: true,
    hidden: true,
    section: true,
    cut: true,
    fold: true,
  },
};

export interface DisplayPreferences extends DisplayModePreferences {
  mode: PlaygroundMode;
  target: PreviewTarget;
  modes: Record<PlaygroundMode, DisplayModePreferences>;
}

function copyDefaultModePreferences(): DisplayModePreferences {
  return {
    ...DEFAULT_MODE_DISPLAY_PREFERENCES,
    documentRoles: { ...DEFAULT_MODE_DISPLAY_PREFERENCES.documentRoles },
    exportStyle: { ...DEFAULT_MODE_DISPLAY_PREFERENCES.exportStyle },
    overlays: { ...DEFAULT_MODE_DISPLAY_PREFERENCES.overlays },
  };
}

function copyDefaultWorkModePreferences(): DisplayModePreferences {
  return {
    ...DEFAULT_WORK_MODE_DISPLAY_PREFERENCES,
    documentRoles: { ...DEFAULT_WORK_MODE_DISPLAY_PREFERENCES.documentRoles },
    exportStyle: { ...DEFAULT_WORK_MODE_DISPLAY_PREFERENCES.exportStyle },
    overlays: { ...DEFAULT_WORK_MODE_DISPLAY_PREFERENCES.overlays },
  };
}

export const DEFAULT_DISPLAY_PREFERENCES: DisplayPreferences = {
  ...copyDefaultModePreferences(),
  mode: 'RenderedView',
  target: { kind: 'scene', id: null },
  modes: {
    Linework: copyDefaultWorkModePreferences(),
    ShadedView: copyDefaultWorkModePreferences(),
    RenderedView: copyDefaultModePreferences(),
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
  if (!isRecord(value)) return { ...DEFAULT_DISPLAY_PREFERENCES.target };
  const kind = value.kind;
  if (kind !== 'scene' && kind !== 'view' && kind !== 'sheet') return { ...DEFAULT_DISPLAY_PREFERENCES.target };
  return { kind, id: typeof value.id === 'string' && value.id.length > 0 ? value.id : null };
}

function normalizeRoles(value: unknown, fallback: Record<string, boolean>): Record<string, boolean> {
  if (!isRecord(value)) return { ...fallback };
  return {
    ...fallback,
    ...Object.fromEntries(
      Object.entries(value).filter((entry): entry is [string, boolean] => (
        typeof entry[0] === 'string' && typeof entry[1] === 'boolean'
      )),
    ),
  };
}

function normalizeExportStyle(
  value: unknown,
  defaults: DisplayModePreferences['exportStyle'] = {},
): DisplayModePreferences['exportStyle'] {
  const style: DisplayModePreferences['exportStyle'] = { ...defaults };
  if (!isRecord(value)) return style;
  if (typeof value.stroke === 'string' && value.stroke.trim()) style.stroke = value.stroke.trim();
  if (typeof value.fill === 'string' && value.fill.trim()) style.fill = value.fill.trim();
  if (typeof value.opacity === 'number' && Number.isFinite(value.opacity) && value.opacity >= 0 && value.opacity <= 1) style.opacity = value.opacity;
  if (typeof value.strokeWidth === 'number' && Number.isFinite(value.strokeWidth) && value.strokeWidth > 0) style.strokeWidth = value.strokeWidth;
  for (const key of ['helperStrokeWidth', 'pointSize', 'arrowheadSize', 'markerSize'] as const) {
    const candidate = value[key];
    if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) style[key] = candidate;
  }
  if (typeof value.dash === 'string') style.dash = value.dash;
  if (typeof value.fontSize === 'number' && Number.isFinite(value.fontSize) && value.fontSize > 0) style.fontSize = value.fontSize;
  return style;
}

function normalizeModePreferences(
  value: unknown,
  defaults: DisplayModePreferences = DEFAULT_MODE_DISPLAY_PREFERENCES,
): DisplayModePreferences {
  const record = isRecord(value) ? value : {};
  const overlays = isRecord(record.overlays) ? record.overlays : {};
  return {
    screenSpacePolicy: record.screenSpacePolicy === 'Relative' ? 'Relative' : defaults.screenSpacePolicy,
    geometryStrokeWidth: positiveNumber(record.geometryStrokeWidth, defaults.geometryStrokeWidth),
    helperStrokeWidth: positiveNumber(record.helperStrokeWidth, defaults.helperStrokeWidth),
    pointSize: positiveNumber(record.pointSize, defaults.pointSize),
    arrowheadSize: positiveNumber(record.arrowheadSize, defaults.arrowheadSize),
    markerSize: positiveNumber(record.markerSize, defaults.markerSize),
    nonObjectTextSize: positiveNumber(record.nonObjectTextSize, defaults.nonObjectTextSize),
    lineworkColor: typeof record.lineworkColor === 'string' && record.lineworkColor.length > 0
      ? record.lineworkColor
      : defaults.lineworkColor,
    lineworkFillOpacity: opacity(record.lineworkFillOpacity, defaults.lineworkFillOpacity),
    documentRoles: normalizeRoles(record.documentRoles, defaults.documentRoles),
    showDimensions: typeof record.showDimensions === 'boolean' ? record.showDimensions : defaults.showDimensions,
    showAnnotations: typeof record.showAnnotations === 'boolean' ? record.showAnnotations : defaults.showAnnotations,
    showSegments: typeof record.showSegments === 'boolean' ? record.showSegments : defaults.showSegments,
    showGrid: typeof record.showGrid === 'boolean' ? record.showGrid : defaults.showGrid,
    exportStyle: normalizeExportStyle(record.exportStyle, defaults.exportStyle),
    overlays: {
      enabled: overlays.enabled === true,
      anchors: overlays.anchors === true,
      labels: overlays.labels === true,
      bounds: overlays.bounds === true,
      diagnostics: overlays.diagnostics === true,
    },
  };
}

function normalizeMode(value: unknown): PlaygroundMode {
  return value === 'Linework' || value === 'ShadedView' || value === 'RenderedView'
    ? value
    : DEFAULT_DISPLAY_PREFERENCES.mode;
}

export function normalizeDisplayPreferences(value: unknown): DisplayPreferences {
  if (!isRecord(value)) return DEFAULT_DISPLAY_PREFERENCES;
  const mode = normalizeMode(value.mode);
  const rawModes = isRecord(value.modes) ? value.modes : {};
  const modes = Object.fromEntries(DISPLAY_MODES.map((displayMode) => {
    const source = rawModes[displayMode] ?? (displayMode === mode ? value : undefined);
    const defaults = displayMode === 'Linework' || displayMode === 'ShadedView'
      ? DEFAULT_WORK_MODE_DISPLAY_PREFERENCES
      : DEFAULT_MODE_DISPLAY_PREFERENCES;
    return [displayMode, normalizeModePreferences(source, defaults)];
  })) as Record<PlaygroundMode, DisplayModePreferences>;
  const active = modes[mode];
  return {
    ...active,
    mode,
    target: normalizeTarget(value.target),
    modes,
  };
}

export function readDisplayPreferences(storage?: Pick<Storage, 'getItem'> | null): DisplayPreferences {
  try {
    const raw = storage?.getItem(DISPLAY_PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_DISPLAY_PREFERENCES;
    const parsed: unknown = JSON.parse(raw);
    const preferences = normalizeDisplayPreferences(parsed);
    if (
      !isRecord(parsed)
      || (typeof parsed.schemaVersion === 'number' && parsed.schemaVersion >= DISPLAY_PREFERENCES_SCHEMA_VERSION)
    ) return preferences;

    // Older saved profiles used point radius and CSS-pixel text sizes.
    const rawModes = isRecord(parsed.modes) ? parsed.modes : {};
    const modes = { ...preferences.modes };
    for (const mode of DISPLAY_MODES) {
      const source = rawModes[mode] ?? (mode === preferences.mode ? parsed : undefined);
      if (isRecord(source)) {
        const migrated = { ...modes[mode] };
        if (typeof source.pointSize === 'number' && Number.isFinite(source.pointSize)) {
          migrated.pointSize = source.pointSize * 2;
        }
        if (typeof source.nonObjectTextSize === 'number' && Number.isFinite(source.nonObjectTextSize)) {
          migrated.nonObjectTextSize = source.nonObjectTextSize * (72 / 96);
        }
        if (isRecord(source.exportStyle) && typeof source.exportStyle.fontSize === 'number' && Number.isFinite(source.exportStyle.fontSize)) {
          migrated.exportStyle = { ...migrated.exportStyle, fontSize: source.exportStyle.fontSize * (72 / 96) };
        }
        modes[mode] = migrated;
      }
    }
    return { ...preferences, ...modes[preferences.mode], modes };
  } catch {
    return DEFAULT_DISPLAY_PREFERENCES;
  }
}

export function persistDisplayPreferences(
  preferences: DisplayPreferences,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    storage?.setItem(DISPLAY_PREFERENCES_STORAGE_KEY, JSON.stringify({
      ...preferences,
      schemaVersion: DISPLAY_PREFERENCES_SCHEMA_VERSION,
    }));
  } catch {
    // Browser storage is an optional preference cache, never a render dependency.
  }
}

function targetConfig(target: PreviewTarget): PreviewConfig['target'] {
  if (target.kind === 'sheet' && target.id) return { sheetId: target.id };
  if (target.kind === 'view' && target.id) return { viewId: target.id };
  return undefined;
}

function screenSpaceConfig(preferences: DisplayModePreferences): ScreenSpaceConfig {
  return {
    policy: preferences.screenSpacePolicy,
    strokeWidth: preferences.geometryStrokeWidth,
    helperStrokeWidth: preferences.helperStrokeWidth,
    pointSize: preferences.pointSize / 2,
    arrowheadSize: preferences.arrowheadSize,
    markerSize: preferences.markerSize,
    // UI text sizes use typographic points; the renderer consumes CSS pixels.
    nonObjectTextSize: preferences.nonObjectTextSize * (96 / 72),
  };
}

function visibilityConfig(preferences: DisplayPreferences): VisibilityConfig {
  const roles = Object.fromEntries(Object.entries(preferences.documentRoles).map(([role, visible]) => [role, visible]));
  if (preferences.mode === 'RenderedView') {
    roles.dimension ??= true;
    roles.annotation ??= true;
  } else if (preferences.target.kind === 'sheet') {
    roles.dimension = preferences.showDimensions;
    roles.annotation = preferences.showAnnotations;
  } else {
    // Work-mode document marks are rendered by the browser overlay layer.
    roles.dimension = false;
    roles.annotation = false;
  }
  return {
    roles,
    // The Playground owns interactive overlays in its browser SVG layer. Turn
    // off renderer overlays so anchors/labels are not drawn twice.
    overlays: { enabled: false, anchors: false, labels: false, bounds: false, diagnostics: false },
  };
}

export function toPreviewConfig(preferences: DisplayPreferences): PreviewConfig {
  return {
    mode: preferences.mode,
    target: targetConfig(preferences.target),
    screenSpace: screenSpaceConfig(preferences),
    visibility: visibilityConfig(preferences),
    ...(preferences.mode === 'RenderedView'
      ? { renderedStyle: renderedStyleConfig(preferences.modes.RenderedView.exportStyle) }
      : {}),
    linework: {
      color: preferences.lineworkColor,
      fillOpacity: preferences.lineworkFillOpacity,
    },
  };
}

function renderedStyleConfig(
  style: DisplayModePreferences['exportStyle'],
): NonNullable<PreviewConfig['renderedStyle']> | undefined {
  if (!Object.keys(style).length) return undefined;
  return {
    ...style,
    ...(style.fontSize !== undefined ? { fontSize: style.fontSize * (96 / 72) } : {}),
  };
}

export interface ExportMappingOptions {
  metadata?: ExportConfig['metadata'];
}

export function toExportConfig(
  preferences: DisplayPreferences,
  options: ExportMappingOptions = {},
): ExportConfig {
  const renderedMode = preferences.modes.RenderedView;
  const roles = { ...renderedMode.documentRoles };
  roles.dimension ??= true;
  roles.annotation ??= true;
  const exportStyle = renderedStyleConfig(renderedMode.exportStyle);
  return {
    format: 'svg',
    target: targetConfig(preferences.target),
    visibility: {
      roles,
    },
    style: exportStyle,
    metadata: options.metadata,
  };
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
