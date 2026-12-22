import { describe, expect, it } from 'vitest';
import {
  createParameterMetadata,
  getProfileOverrides,
  getParameterStep,
  hasParameterValueChanges,
  normalizeParameterBounds,
  parameterInputOverride,
  parameterInputValue,
  validateParameterDraft,
} from '../parameter-controls';

describe('numeric parameter metadata', () => {
  it('preserves declared bounds and explicit spinner steps', () => {
    expect(createParameterMetadata('2.5cm', 'length', '1cm', '5cm', '0.5cm', 'mm')).toEqual({
      defaultValue: 2.5,
      type: 'length',
      inputUnit: 'cm',
      min: 1,
      max: 5,
      step: 0.5,
    });
  });

  it('keeps the default length unit for input and converts bounds into it', () => {
    const metadata = createParameterMetadata('0.15m', 'length', '10mm', '30cm', '5mm', 'mm')!;
    expect(metadata).toEqual({ defaultValue: 0.15, type: 'length', inputUnit: 'm', min: 0.01, max: 0.3, step: 0.005 });
    expect(parameterInputValue('150mm', metadata, 'mm')).toBe(0.15);
    expect(parameterInputValue(200, metadata, 'mm')).toBe(0.2);
    expect(parameterInputOverride(0.2, metadata)).toBe('0.2m');
    expect(validateParameterDraft('0.005', metadata).valid).toBe(false);
  });

  it('uses the scene unit for unitless length defaults and infers length shorthand', () => {
    expect(createParameterMetadata(150, 'length', undefined, undefined, undefined, 'mm')).toMatchObject({
      defaultValue: 150, inputUnit: 'mm',
    });
    expect(createParameterMetadata('0.15m', undefined, undefined, undefined, undefined, 'mm')).toMatchObject({
      defaultValue: 0.15, type: 'length', inputUnit: 'm',
    });
    expect(createParameterMetadata(3, 'number', undefined, undefined, undefined, 'mm')?.inputUnit).toBeUndefined();
  });

  it('uses the documented 1, 2, 5 step rounding for valid ranges', () => {
    expect(getParameterStep(0, 100)).toBe(1);
    expect(getParameterStep(0, 250)).toBe(5);
    expect(getParameterStep(undefined, 100)).toBe(0.1);
  });

  it('omits invalid bounds instead of inventing a 0–100 range', () => {
    expect(normalizeParameterBounds('not-a-number', Infinity)).toEqual({});
    expect(createParameterMetadata(12, undefined, 'not-a-number', undefined, undefined)).toEqual({
      defaultValue: 12,
      type: undefined,
      step: 0.1,
    });
  });

  it('does not expose non-numeric parameters as number fields', () => {
    expect(createParameterMetadata(true, 'boolean', undefined, undefined, undefined)).toBeUndefined();
  });
});

describe('numeric parameter drafts', () => {
  const bounds = { min: 1, max: 10 };

  it('keeps empty and incomplete drafts invalid without producing NaN', () => {
    expect(validateParameterDraft('', bounds)).toEqual({ valid: false, message: 'Enter a value.' });
    expect(validateParameterDraft('-', bounds)).toEqual({ valid: false, message: 'Enter a finite number.' });
    expect(validateParameterDraft('1e', bounds)).toEqual({ valid: false, message: 'Enter a finite number.' });
  });

  it('reports explicit range errors but accepts manual values between steps', () => {
    expect(validateParameterDraft('0', bounds)).toEqual({ valid: false, message: 'Value must be at least 1.' });
    expect(validateParameterDraft('11', bounds)).toEqual({ valid: false, message: 'Value must be at most 10.' });
    expect(validateParameterDraft('3.7', bounds)).toEqual({ valid: true, value: 3.7 });
  });

  it('rejects non-finite values before they can reach preview state', () => {
    expect(validateParameterDraft('Infinity', bounds).valid).toBe(false);
    expect(validateParameterDraft('NaN', bounds).valid).toBe(false);
  });

  it('normalizes direct and wrapped profile values into parameter paths', () => {
    expect(getProfileOverrides({ width: 15, nested: { height: '2cm' } })).toEqual({
      width: 15,
      'nested.height': '2cm',
    });
    expect(getProfileOverrides({ overrides: { width: 20 } })).toEqual({ width: 20 });
  });

  it('detects changes against the active profile or document baseline', () => {
    expect(hasParameterValueChanges({ width: 12 }, { width: 10 })).toBe(true);
    expect(hasParameterValueChanges({ width: 10 }, { width: 10 })).toBe(false);
    expect(hasParameterValueChanges({}, { width: 10 })).toBe(true);
  });
});
