import { useEffect, useMemo, useRef, useState } from 'react';
import type { LengthUnit, RelGeoDocument } from '@relgeo/core';
import {
  createParameterMetadata,
  parameterInputOverride,
  parameterInputValue,
  validateParameterDraft,
  type ParameterMetadata,
  type ParameterOverride,
  type ParameterOverrides,
} from '../../parameter-controls';

interface LeafParam extends ParameterMetadata {
  path: string;
  label: string;
  customLabel?: string;
}

function extractLeaves(
  key: string,
  val: unknown,
  minVal: unknown,
  maxVal: unknown,
  stepVal: unknown,
  typeVal: unknown,
  path: string,
  leaves: LeafParam[],
  sceneUnit: LengthUnit,
  customLabel?: string,
) {
  if (val && typeof val === 'object' && !Array.isArray(val) && 'default' in val) {
    const pObj = val as Record<string, unknown>;
    const actualType = pObj.type !== undefined ? pObj.type : typeVal;
    const actualVal = pObj.default;
    const actualMin = pObj.min !== undefined ? pObj.min : minVal;
    const actualMax = pObj.max !== undefined ? pObj.max : maxVal;
    const actualStep = pObj.step !== undefined ? pObj.step : stepVal;
    const actualLabel = typeof pObj.label === 'string' ? pObj.label : customLabel;

    extractLeaves(key, actualVal, actualMin, actualMax, actualStep, actualType, path, leaves, sceneUnit, actualLabel);
    return;
  }

  if (Array.isArray(val)) {
    val.forEach((item: unknown, idx: number) => {
      const itemMin = Array.isArray(minVal) ? (minVal as unknown[])[idx] : undefined;
      const itemMax = Array.isArray(maxVal) ? (maxVal as unknown[])[idx] : undefined;
      const itemStep = Array.isArray(stepVal) ? (stepVal as unknown[])[idx] : undefined;
      extractLeaves(
        `${key}[${idx}]`,
        item,
        itemMin,
        itemMax,
        itemStep,
        typeVal,
        `${path}[${idx}]`,
        leaves,
        sceneUnit,
        customLabel,
      );
    });
    return;
  }

  if (val && typeof val === 'object') {
    Object.entries(val as Record<string, unknown>).forEach(([childKey, childValue]) => {
      const childMin = minVal && typeof minVal === 'object' ? (minVal as Record<string, unknown>)[childKey] : undefined;
      const childMax = maxVal && typeof maxVal === 'object' ? (maxVal as Record<string, unknown>)[childKey] : undefined;
      const childStep = stepVal && typeof stepVal === 'object' ? (stepVal as Record<string, unknown>)[childKey] : undefined;
      extractLeaves(
        `${key}.${childKey}`,
        childValue,
        childMin,
        childMax,
        childStep,
        typeVal,
        `${path}.${childKey}`,
        leaves,
        sceneUnit,
        customLabel,
      );
    });
    return;
  }

  const metadata = createParameterMetadata(val, typeVal, minVal, maxVal, stepVal, sceneUnit);
  if (!metadata) return;
  leaves.push({ path, label: key, customLabel, ...metadata });
}

function getLeaves(doc: RelGeoDocument | null | undefined, sceneUnit: LengthUnit): LeafParam[] {
  if (!doc?.parameters) return [];

  const leaves: LeafParam[] = [];
  Object.entries(doc.parameters).forEach(([key, param]) => {
    let val: unknown = param;
    let minVal: unknown = undefined;
    let maxVal: unknown = undefined;
    let stepVal: unknown = undefined;
    let typeVal: unknown = undefined;

    if (param && typeof param === 'object' && !Array.isArray(param) && ('default' in param || 'type' in param)) {
      const pObj = param as Record<string, unknown>;
      val = pObj.default;
      minVal = pObj.min;
      maxVal = pObj.max;
      stepVal = pObj.step;
      typeVal = pObj.type;
      const customLabel = typeof pObj.label === 'string' ? pObj.label : undefined;
      extractLeaves(key, val, minVal, maxVal, stepVal, typeVal, key, leaves, sceneUnit, customLabel);
      return;
    }

    extractLeaves(key, val, minVal, maxVal, stepVal, typeVal, key, leaves, sceneUnit);
  });
  return leaves;
}

interface ParametersCardProps {
  doc: RelGeoDocument | null | undefined;
  paramOverrides: ParameterOverrides;
  onParamChange: (key: string, value: ParameterOverride) => void;
  baselineOverrides: ParameterOverrides;
  resetSignal: number;
  onResetStateChange?: (state: {
    hasValueChanges: boolean;
    hasDraftChanges: boolean;
    hasInvalidDrafts: boolean;
  }) => void;
  baselineKey: string;
}

export function ParametersCard({
  doc,
  paramOverrides,
  onParamChange,
  baselineOverrides,
  resetSignal,
  onResetStateChange,
  baselineKey,
}: ParametersCardProps) {
  const sceneUnit = doc?.scene?.unit ?? 'px';
  const leaves = useMemo(() => getLeaves(doc, sceneUnit), [doc, sceneUnit]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const initializedBaseline = useRef<string | null>(null);
  const appliedResetSignal = useRef(resetSignal);
  const leafSignature = leaves
    .map((leaf) => `${leaf.path}:${leaf.defaultValue}:${leaf.inputUnit ?? ''}:${leaf.min ?? ''}:${leaf.max ?? ''}:${leaf.step}`)
    .join('|');
  const baselineSignature = `${baselineKey}|${leafSignature}`;

  useEffect(() => {
    if (initializedBaseline.current === baselineSignature) return;
    initializedBaseline.current = baselineSignature;
    setDrafts(Object.fromEntries(leaves.map((leaf) => [
      leaf.path,
      String(parameterInputValue(paramOverrides[leaf.path], leaf, sceneUnit)),
    ])));
    setErrors({});
  }, [baselineSignature, leaves, paramOverrides, sceneUnit]);

  useEffect(() => {
    if (appliedResetSignal.current === resetSignal) return;
    appliedResetSignal.current = resetSignal;
    setDrafts(Object.fromEntries(leaves.map((leaf) => [
      leaf.path,
      String(parameterInputValue(paramOverrides[leaf.path], leaf, sceneUnit)),
    ])));
    setErrors({});
  }, [leaves, paramOverrides, resetSignal, sceneUnit]);

  const resetState = useMemo(() => {
    const hasValueChanges = leaves.some((leaf) => {
      const currentValue = parameterInputValue(paramOverrides[leaf.path], leaf, sceneUnit);
      const baselineValue = parameterInputValue(baselineOverrides[leaf.path], leaf, sceneUnit);
      return currentValue !== baselineValue;
    });
    const hasDraftChanges = leaves.some((leaf) => {
      const currentValue = parameterInputValue(paramOverrides[leaf.path], leaf, sceneUnit);
      return drafts[leaf.path] !== undefined && drafts[leaf.path] !== String(currentValue);
    });
    return {
      hasValueChanges,
      hasDraftChanges,
      hasInvalidDrafts: Object.keys(errors).length > 0,
    };
  }, [baselineOverrides, drafts, errors, leaves, paramOverrides, sceneUnit]);

  useEffect(() => {
    onResetStateChange?.(resetState);
  }, [onResetStateChange, resetState]);

  if (!doc?.parameters || Object.keys(doc.parameters).length === 0 || leaves.length === 0) return null;

  return (
    <div className="parameters-list">
      {leaves.map((leaf) => {
        const value = parameterInputValue(paramOverrides[leaf.path], leaf, sceneUnit);
        const label = leaf.customLabel ?? leaf.label;
        const inputId = `parameter-input-${leaf.path.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
        const errorId = `${inputId}-error`;
        const error = errors[leaf.path];

        return (
          <div key={leaf.path} className="param-item">
            <div className="param-row">
              <label className="param-name" htmlFor={inputId}>{label}</label>
            </div>
            <div className="param-input-wrap">
              <input
                id={inputId}
                type="number"
                inputMode="decimal"
                aria-label={label}
                aria-invalid={error ? 'true' : 'false'}
                aria-describedby={[leaf.inputUnit ? `${inputId}-unit` : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined}
                min={leaf.min}
                max={leaf.max}
                step={leaf.step}
                value={drafts[leaf.path] ?? String(value)}
                onChange={(event) => {
                  const nextDraft = event.currentTarget.value;
                  setDrafts((previous) => ({ ...previous, [leaf.path]: nextDraft }));
                  const validation = validateParameterDraft(nextDraft, leaf);
                  if (!validation.valid || validation.value === undefined) {
                    setErrors((previous) => ({ ...previous, [leaf.path]: validation.message ?? 'Enter a valid number.' }));
                    return;
                  }
                  setErrors((previous) => {
                    const next = { ...previous };
                    delete next[leaf.path];
                    return next;
                  });
                  onParamChange(leaf.path, parameterInputOverride(validation.value, leaf));
                }}
              />
              {leaf.inputUnit && <span id={`${inputId}-unit`} className="param-input-unit">{leaf.inputUnit}</span>}
            </div>
            {error && <p id={errorId} className="param-error" role="alert">{error}</p>}
          </div>
        );
      })}
    </div>
  );
}
