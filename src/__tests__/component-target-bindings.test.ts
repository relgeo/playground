import { describe, expect, it } from 'vitest';
import { parseRelGeo, resolveGeometry } from '@relgeo/core';
import { parse as parseYaml } from 'yaml';
import { getEffectTargetCandidates, setEffectTargetBinding } from '../component-target-bindings';

const source = `version: 0.5
scene: { unit: mm }
components:
  clamp:
    parameters:
      host: { type: objectRef }
    objects:
      hole: { type: circle, center: [0, 0], radius: 1mm }
    effects:
      cut: { operation: subtract, target: host, tools: [hole] }
objects:
  plate: { type: rect, size: [20mm, 20mm] }
  other: { type: circle, center: [30mm, 0mm], radius: 5mm }
  marker: { type: point, at: [0, 0] }
  clamp1:
    type: component
    use: clamp
    params: { host: plate } # keep this comment
`;

describe('component target binding edits', () => {
  it('changes only the binding and preserves comments and flow style', () => {
    const next = setEffectTargetBinding(source, 'clamp1', 'host', 'other');
    expect(next).toBe(source.replace('host: plate', 'host: "other"'));
    expect(() => resolveGeometry(parseRelGeo(next, { mode: 'validate' }), { mode: 'validate' })).not.toThrow();
  });

  it('inserts missing bindings in block and flow mappings', () => {
    const withoutParams = source.replace('    params: { host: plate } # keep this comment\n', '');
    const inserted = setEffectTargetBinding(withoutParams, 'clamp1', 'host', 'plate');
    expect(inserted).toContain('"params": {"host":"plate"}');
    expect(() => resolveGeometry(parseRelGeo(inserted, { mode: 'validate' }), { mode: 'validate' })).not.toThrow();
    const block = source.replace('params: { host: plate } # keep this comment', 'params:\n      other: 3');
    expect(setEffectTargetBinding(block, 'clamp1', 'host', ['plate', 'other']))
      .toContain('"host": ["plate","other"]\n      other: 3');
  });

  it('replaces block lists without consuming the following property', () => {
    const block = source.replace('params: { host: plate } # keep this comment',
      'params:\n      host:\n        - plate\n        - other\n      extra: 3');
    const next = setEffectTargetBinding(block, 'clamp1', 'host', ['other']);
    expect(next).toContain('["other"]\n      extra: 3');
    expect(parseYaml(next).objects.clamp1.params).toEqual({ host: ['other'], extra: 3 });
  });

  it('rejects malformed edits and limits choices to closed document objects', () => {
    const doc = parseRelGeo(source, { mode: 'validate' });
    const scene = resolveGeometry(doc, { mode: 'validate' });
    expect(getEffectTargetCandidates(doc, scene, 'clamp1')).toEqual(['plate', 'other']);
    expect(() => setEffectTargetBinding(source, 'clamp1', 'host', ['plate', 'plate'])).toThrow();
    expect(() => setEffectTargetBinding(source, 'missing', 'host', 'plate')).toThrow();
    expect(() => setEffectTargetBinding(source, 'clamp1', 'missing', 'plate')).toThrow();
  });
});
