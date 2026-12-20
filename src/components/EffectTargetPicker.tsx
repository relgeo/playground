import { useMemo, useState } from 'react';
import type { RelGeoDocument, ResolvedScene } from '@relgeo/core';
import { getEffectTargetCandidates, type EffectTargetBinding } from '../component-target-bindings';

interface Props {
  doc: RelGeoDocument;
  scene: ResolvedScene;
  componentId: string;
  parameter: string;
  binding: unknown;
  multiple: boolean;
  onApply: (componentId: string, parameter: string, value: EffectTargetBinding) => string | null;
}

export function EffectTargetPicker(props: Props) {
  const { doc, scene, componentId, parameter, binding, multiple, onApply } = props;
  const initial = Array.isArray(binding)
    ? binding.filter((value): value is string => typeof value === 'string')
    : typeof binding === 'string' ? [binding] : [];
  const [selection, setSelection] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const candidates = useMemo(
    () => getEffectTargetCandidates(doc, scene, componentId),
    [doc, scene, componentId],
  );
  const isMultiple = multiple || Array.isArray(binding);
  return <div className="inspector-subsection">
    <label>
      Target {parameter}
      <select
        aria-label={`Target ${parameter} for ${componentId}`}
        multiple={isMultiple}
        value={isMultiple ? selection : selection[0] ?? ''}
        onChange={event => {
          setError(null);
          setSelection(Array.from(event.currentTarget.selectedOptions, option => option.value).filter(Boolean));
        }}
      >
        {!isMultiple && <option value="">Choose a target</option>}
        {candidates.map(id => <option key={id} value={id}>{id}</option>)}
      </select>
    </label>
    <button type="button" disabled={!selection.length}
      onClick={() => setError(onApply(componentId, parameter, isMultiple ? selection : selection[0]))}>
      Apply target
    </button>
    <span className="inspector-meta-hint">Updates the source binding. Placement stays unchanged.</span>
    {error && <span role="alert">{error}</span>}
  </div>;
}
