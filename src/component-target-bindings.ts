import { normalizeClosedShape, type RelGeoDocument, type ResolvedScene } from '@relgeo/core';
import { isMap, isScalar, isSeq, parseDocument, type YAMLMap } from 'yaml';

export type EffectTargetBinding = string | string[];

/** Only offer document objects that can be used as closed Boolean targets. */
export function getEffectTargetCandidates(
  doc: RelGeoDocument, scene: ResolvedScene, componentId: string,
): string[] {
  const isTarget = (id: string, seen: Set<string>): boolean => {
    if (id === componentId || seen.has(id)) return false;
    const source = doc.objects?.[id];
    if (!source) return false;
    if (source.type === 'collection') {
      const next = new Set(seen).add(id);
      return source.children.length > 0 && source.children.every(child => isTarget(child, next));
    }
    const resolved = scene.objects[id];
    if (!resolved || (resolved.type === 'path' && !resolved.closed)) return false;
    try {
      normalizeClosedShape(resolved, scene.objects);
      return true;
    } catch {
      return false;
    }
  };
  return Object.keys(doc.objects ?? {}).filter(id => isTarget(id, new Set()));
}

/**
 * Change only the selected instance's parameter in the original YAML.
 * Keep surrounding comments and formatting intact.
 */
export function setEffectTargetBinding(
  source: string, componentId: string, parameter: string, value: EffectTargetBinding,
): string {
  const refs = Array.isArray(value) ? value : [value];
  if (!refs.length || refs.some(ref => !ref.trim()) || new Set(refs).size !== refs.length) {
    throw new Error('Choose at least one distinct target.');
  }
  const document = parseDocument(source);
  if (document.errors.length) throw new Error('Fix the YAML before changing a target.');
  const instance = document.getIn(['objects', componentId], true);
  if (!isMap(instance) || document.getIn(['objects', componentId, 'type']) !== 'component') {
    throw new Error('The selected component is no longer in the source.');
  }
  const use = document.getIn(['objects', componentId, 'use']);
  if (typeof use !== 'string' ||
      !isMap(document.getIn(['components', use, 'parameters', parameter], true))) {
    throw new Error('The target parameter is no longer declared.');
  }
  const params = instance.get('params', true);
  const encoded = JSON.stringify(value);
  if (params === undefined) return insertMapEntry(source, instance, 'params', JSON.stringify({ [parameter]: value }));
  if (isScalar(params) && params.value === null) return replaceNode(source, params.range, JSON.stringify({ [parameter]: value }));
  if (!isMap(params)) throw new Error('Component parameters must be a YAML mapping.');
  const current = params.get(parameter, true);
  if (current === undefined) return insertMapEntry(source, params, parameter, encoded);
  if (!isScalar(current) && !isSeq(current)) throw new Error('The target binding is not a reference.');
  return replaceNode(source, current.range, encoded);
}

function replaceNode(source: string, range: readonly number[] | null | undefined, replacement: string): string {
  if (!range) throw new Error('The YAML source range is unavailable.');
  const original = source.slice(range[0], range[1]);
  const newline = original.endsWith('\r\n') ? '\r\n' : original.endsWith('\n') ? '\n' : '';
  const space = source[range[0] - 1] === ':' ? ' ' : '';
  return source.slice(0, range[0]) + space + replacement + newline + source.slice(range[1]);
}

function insertMapEntry(source: string, map: YAMLMap, key: string, encoded: string): string {
  if (!map.range) throw new Error('The YAML mapping range is unavailable.');
  if (map.flow) {
    const start = map.range[0];
    if (source[start] !== '{') throw new Error('Unsupported YAML mapping style.');
    return source.slice(0, start + 1) + JSON.stringify(key) + ': ' + encoded
      + (map.items.length ? ', ' : '') + source.slice(start + 1);
  }
  const first = map.items[0]?.key;
  if (!isScalar(first) || !first.range) throw new Error('Unsupported YAML mapping style.');
  const start = first.range[0];
  const indent = source.slice(source.lastIndexOf('\n', start - 1) + 1, start);
  if (!/^ *$/.test(indent)) throw new Error('Unsupported YAML indentation.');
  return source.slice(0, start) + JSON.stringify(key) + ': ' + encoded + '\n' + indent + source.slice(start);
}
