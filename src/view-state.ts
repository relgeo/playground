export function getEffectiveSheetId(
  selectedSheetId: string | null,
  isPrintMode: boolean
): string | null {
  return isPrintMode ? selectedSheetId : null;
}

export const DEFAULT_VIEWPORT_ZOOM = 100;

export interface ViewportResetState {
  zoom: number;
  pan: { x: number; y: number };
}

export function getViewportResetState(): ViewportResetState {
  return {
    zoom: DEFAULT_VIEWPORT_ZOOM,
    pan: { x: 0, y: 0 },
  };
}

export function shouldEnterPrintModeForSheetSelection(
  sheetId: string | null
): boolean {
  return sheetId !== null;
}

export function getNextPrintModeForSheetSelection(
  sheetId: string | null
): boolean {
  return sheetId !== null;
}

export function getExportFileName(
  documentName: string,
  selectedSheetId: string | null,
  isPrintMode: boolean
): string {
  const fileStem = documentName
    .trim()
    .replace(/\.(?:svg|ya?ml)$/i, '')
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'untitled';

  if (isPrintMode && selectedSheetId) {
    const sheetStem = selectedSheetId
      .replace(/[^a-z0-9._-]+/gi, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'sheet';
    return `relgeo-${fileStem}-${sheetStem}.svg`;
  }

  return `relgeo-${fileStem}.svg`;
}

export function getSheetPreviewEntryTarget(
  sheetIds: string[],
  selectedSheetId: string | null,
  isPrintMode: boolean
): string | null {
  if (isPrintMode || sheetIds.length === 0) {
    return null;
  }

  if (selectedSheetId && sheetIds.includes(selectedSheetId)) {
    return selectedSheetId;
  }

  return sheetIds[0] ?? null;
}

export function getSheetPreviewEntryLabel(
  sheetIds: string[],
  selectedSheetId: string | null,
  isPrintMode: boolean
): string | null {
  const target = getSheetPreviewEntryTarget(sheetIds, selectedSheetId, isPrintMode);
  if (!target) {
    return null;
  }

  if (selectedSheetId === target) {
    return `Return to Sheet/View: ${target}`;
  }

  return `Open Sheet/View: ${target}`;
}
