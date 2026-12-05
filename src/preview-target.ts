import type { PreviewTarget } from './display-policy';

const DEFAULT_SCENE_TARGET: PreviewTarget = { kind: 'scene', id: null };

export function resolveActivePreviewTarget(
  preferredTarget: PreviewTarget,
  availableViews: Record<string, unknown> | null | undefined,
  sheetTarget: PreviewTarget | null,
): PreviewTarget {
  if (sheetTarget) return sheetTarget;
  if (preferredTarget.kind === 'scene') return preferredTarget;
  if (preferredTarget.kind === 'view' && preferredTarget.id && availableViews?.[preferredTarget.id]) {
    return preferredTarget;
  }
  return DEFAULT_SCENE_TARGET;
}
