import { describe, expect, it } from 'vitest';
import type { PreviewTarget } from '../display-policy';
import { resolveActivePreviewTarget } from '../preview-target';

describe('resolveActivePreviewTarget', () => {
  it('preserves the scene preference identity across fresh worker results', () => {
    const preferred: PreviewTarget = { kind: 'scene', id: null };

    const first = resolveActivePreviewTarget(preferred, { front: {} }, null);
    const second = resolveActivePreviewTarget(preferred, { front: { revision: 2 } }, null);

    expect(first).toBe(preferred);
    expect(second).toBe(preferred);
  });

  it('preserves a valid view preference identity across fresh worker results', () => {
    const preferred: PreviewTarget = { kind: 'view', id: 'front' };

    const first = resolveActivePreviewTarget(preferred, { front: {} }, null);
    const second = resolveActivePreviewTarget(preferred, { front: { revision: 2 } }, null);

    expect(first).toBe(preferred);
    expect(second).toBe(preferred);
  });

  it('uses the stable scene fallback when a selected view is unavailable', () => {
    const preferred: PreviewTarget = { kind: 'view', id: 'missing' };
    const first = resolveActivePreviewTarget(preferred, {}, null);
    const second = resolveActivePreviewTarget(preferred, undefined, null);

    expect(first).toEqual({ kind: 'scene', id: null });
    expect(second).toBe(first);
  });

  it('keeps the memoized sheet target when print mode selects a sheet', () => {
    const preferred: PreviewTarget = { kind: 'scene', id: null };
    const sheetTarget: PreviewTarget = { kind: 'sheet', id: 'sheetA' };

    expect(resolveActivePreviewTarget(preferred, undefined, sheetTarget)).toBe(sheetTarget);
  });
});
