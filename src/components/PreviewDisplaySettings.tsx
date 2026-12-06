import { useState } from 'react';
import { TECHNICAL_ROLES } from '@relgeo/core';
import type { DisplayModePreferences, PlaygroundMode } from '../display-policy';
import { ICONS } from './Icons';

interface PreviewDisplaySettingsProps {
  activeMode: PlaygroundMode;
  modes: Record<PlaygroundMode, DisplayModePreferences>;
  onModeChange: (mode: PlaygroundMode, patch: Partial<DisplayModePreferences>) => void;
  onReset: (mode: PlaygroundMode) => void;
}

const DISPLAY_MODES: PlaygroundMode[] = ['Linework', 'ShadedView', 'RenderedView'];
const DISPLAY_ROLES = ['point', ...TECHNICAL_ROLES] as const;
const WORK_PREVIEW_OVERLAY_ROLES = new Set(['dimension', 'annotation']);
const NUMBER_SETTINGS = [
  ['geometryStrokeWidth', 'Geometry stroke', 0.5, 12, 0.5, 'px'],
  ['helperStrokeWidth', 'Helper stroke', 0.5, 12, 0.5, 'px'],
  ['pointSize', 'Point diameter', 1, 24, 1, 'px'],
  ['arrowheadSize', 'Arrowhead size', 1, 32, 1, 'px'],
  ['markerSize', 'Marker size', 1, 24, 1, 'px'],
  ['nonObjectTextSize', 'Auxiliary text size', 1, 32, 1, 'pt'],
] as const;

export function PreviewDisplaySettings({ activeMode, modes, onModeChange, onReset }: PreviewDisplaySettingsProps) {
  const [selectedModeOverride, setSelectedModeOverride] = useState<PlaygroundMode | null>(null);
  const selectedMode = selectedModeOverride ?? activeMode;
  const settings = modes[selectedMode];
  const visibleRoles = selectedMode === 'RenderedView'
    ? DISPLAY_ROLES
    : DISPLAY_ROLES.filter((role) => !WORK_PREVIEW_OVERLAY_ROLES.has(role));

  const updateRole = (role: string, visible: boolean) => {
    onModeChange(selectedMode, { documentRoles: { ...settings.documentRoles, [role]: visible } });
  };

  const updateOverlay = (key: 'anchors' | 'labels' | 'bounds', visible: boolean) => {
    const overlays = { ...settings.overlays, [key]: visible };
    onModeChange(selectedMode, {
      overlays: { ...overlays, enabled: overlays.anchors || overlays.labels || overlays.bounds || overlays.diagnostics },
    });
  };

  const updateExportStyle = (key: keyof DisplayModePreferences['exportStyle'], value: string | number) => {
    onModeChange(selectedMode, { exportStyle: { ...settings.exportStyle, [key]: value } });
  };

  const clearExportStyle = (key: keyof DisplayModePreferences['exportStyle']) => {
    const exportStyle = { ...settings.exportStyle };
    delete exportStyle[key];
    onModeChange(selectedMode, { exportStyle });
  };

  const updateNumericExportStyle = (
    key: 'opacity' | 'strokeWidth' | 'helperStrokeWidth' | 'pointDiameter' | 'arrowheadSize' | 'markerSize' | 'fontSize',
    rawValue: string,
    min: number,
    max = Number.POSITIVE_INFINITY,
  ) => {
    if (!rawValue) {
      clearExportStyle(key);
      return;
    }
    const value = Number(rawValue);
    if (Number.isFinite(value) && value >= min && value <= max) updateExportStyle(key, value);
  };

  return (
    <details
      className="preview-display-settings"
      onToggle={(event) => {
        if (event.currentTarget.open) setSelectedModeOverride(null);
      }}
    >
      <summary title="Display settings" aria-label="Display settings">{ICONS.Settings}</summary>
      <div className="preview-display-settings-panel" aria-label="Display settings">
        <div className="preview-display-settings-heading">
          <h2>Display settings</h2>
          <button type="button" className="preview-display-reset" onClick={() => onReset(selectedMode)} title={`Reset ${selectedMode} settings`} aria-label={`Reset ${selectedMode} settings`}>
            {ICONS.Reset}
          </button>
        </div>

        <div className="preview-display-tabs" role="tablist" aria-label="Display mode settings">
          {DISPLAY_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={selectedMode === mode}
              aria-controls="preview-display-tabpanel"
              id={`preview-display-tab-${mode}`}
              className={selectedMode === mode ? 'active' : ''}
              onClick={() => setSelectedModeOverride(mode)}
            >
              {mode}
            </button>
          ))}
        </div>

        <div id="preview-display-tabpanel" role="tabpanel" aria-labelledby={`preview-display-tab-${selectedMode}`} className="preview-display-tabpanel">
          <fieldset className="preview-display-settings-section">
            <legend>Object roles</legend>
            <div className="preview-display-check-grid">
              {visibleRoles.map((role) => (
                <label key={role} className="preview-display-check">
                  <input
                    type="checkbox"
                    aria-label={`Show ${role}`}
                    checked={settings.documentRoles[role] ?? true}
                    onChange={(event) => updateRole(role, event.target.checked)}
                  />
                  <span>{role.charAt(0).toUpperCase() + role.slice(1)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {selectedMode !== 'RenderedView' && (
          <fieldset className="preview-display-settings-section">
            <legend>Editor preview overlays</legend>
            <div className="preview-display-check-grid">
              <label className="preview-display-check">
                <input type="checkbox" aria-label="Show indices" checked={settings.showSegments} onChange={(event) => onModeChange(selectedMode, { showSegments: event.target.checked })} />
                <span>Indices</span>
              </label>
              <label className="preview-display-check">
                <input type="checkbox" aria-label="Show anchor points" checked={settings.overlays.anchors} onChange={(event) => updateOverlay('anchors', event.target.checked)} />
                <span>Anchor points</span>
              </label>
              <label className="preview-display-check">
                <input type="checkbox" aria-label="Show bounding boxes" checked={settings.overlays.bounds} onChange={(event) => updateOverlay('bounds', event.target.checked)} />
                <span>Bounding boxes</span>
              </label>
              <label className="preview-display-check">
                <input type="checkbox" aria-label="Show labels" checked={settings.overlays.labels} onChange={(event) => updateOverlay('labels', event.target.checked)} />
                <span>Labels</span>
              </label>
              <label className="preview-display-check">
                <input type="checkbox" aria-label="Show dimensions" checked={settings.showDimensions} onChange={(event) => onModeChange(selectedMode, { showDimensions: event.target.checked })} />
                <span>Dimensions</span>
              </label>
              <label className="preview-display-check">
                <input type="checkbox" aria-label="Show annotations" checked={settings.showAnnotations} onChange={(event) => onModeChange(selectedMode, { showAnnotations: event.target.checked })} />
                <span>Annotations</span>
              </label>
              <label className="preview-display-check">
                <input type="checkbox" aria-label="Show grid" checked={settings.showGrid} onChange={(event) => onModeChange(selectedMode, { showGrid: event.target.checked })} />
                <span>Grid</span>
              </label>
            </div>
          </fieldset>
          )}

          {selectedMode !== 'RenderedView' && (
            <fieldset className="preview-display-settings-section">
              <legend>Work view sizing</legend>
              <div className="preview-display-settings-grid">
                <label className="preview-display-setting">
                  <span>Line rendering</span>
                  <select aria-label="Line rendering" value={settings.screenSpacePolicy} onChange={(event) => onModeChange(selectedMode, { screenSpacePolicy: event.target.value as DisplayModePreferences['screenSpacePolicy'] })}>
                    <option value="Static">Static</option>
                    <option value="Relative">Relative</option>
                  </select>
                </label>
                {NUMBER_SETTINGS.map(([key, label, min, max, step, unit]) => (
                  <label key={key} className="preview-display-setting">
                    <span>{label}</span>
                    <span className="preview-display-number-input">
                      <input
                        type="number"
                        aria-label={label}
                        min={min}
                        max={max}
                        step={step}
                        value={settings[key]}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          if (Number.isFinite(value) && value >= min && value <= max) onModeChange(selectedMode, { [key]: value });
                        }}
                      />
                      <span className="preview-display-unit" aria-hidden="true">{unit}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {selectedMode === 'Linework' && (
            <fieldset className="preview-display-settings-section">
              <legend>Linework style</legend>
              <div className="preview-display-settings-grid">
                <label className="preview-display-setting">
                  <span>Fill opacity</span>
                  <input type="range" aria-label="Fill opacity" min="0" max="1" step="0.05" value={settings.lineworkFillOpacity} onChange={(event) => onModeChange(selectedMode, { lineworkFillOpacity: Number(event.target.value) })} />
                </label>
              </div>
            </fieldset>
          )}
          {selectedMode === 'RenderedView' && (
            <fieldset className="preview-display-settings-section preview-export-style-settings">
              <legend>RenderedView style</legend>
              <p>Used by the RenderedView preview and SVG export when the DSL does not define a value.</p>
              <p>Sizes are physical millimeters; font size is points. Point diameter sizes round point shapes, while marker size sizes plus/cross point shapes.</p>
              <div className="preview-display-settings-grid">
                <label className="preview-display-setting">
                  <span>Stroke</span>
                  <input type="text" aria-label="RenderedView stroke" placeholder="Use DSL/default" value={settings.exportStyle.stroke ?? ''} onChange={(event) => event.target.value ? updateExportStyle('stroke', event.target.value) : clearExportStyle('stroke')} />
                </label>
                <label className="preview-display-setting">
                  <span>Fill</span>
                  <input type="text" aria-label="RenderedView fill" placeholder="Use DSL/default" value={settings.exportStyle.fill ?? ''} onChange={(event) => event.target.value ? updateExportStyle('fill', event.target.value) : clearExportStyle('fill')} />
                </label>
                <label className="preview-display-setting">
                  <span>Opacity</span>
                  <input type="number" aria-label="RenderedView opacity" min="0" max="1" step="0.05" placeholder="Use DSL/default" value={settings.exportStyle.opacity ?? ''} onChange={(event) => updateNumericExportStyle('opacity', event.target.value, 0, 1)} />
                </label>
                <label className="preview-display-setting">
                  <span>Stroke width</span>
                  <span className="preview-display-number-input">
                    <input type="number" aria-label="RenderedView stroke width" min="0.01" step="0.1" placeholder="Use DSL/default" value={settings.exportStyle.strokeWidth ?? ''} onChange={(event) => updateNumericExportStyle('strokeWidth', event.target.value, 0.01)} />
                    <span className="preview-display-unit" aria-hidden="true">mm</span>
                  </span>
                </label>
                <label className="preview-display-setting">
                  <span>Helper stroke</span>
                  <span className="preview-display-number-input">
                    <input type="number" aria-label="RenderedView helper stroke" min="0.01" step="0.1" placeholder="Use DSL/default" value={settings.exportStyle.helperStrokeWidth ?? ''} onChange={(event) => updateNumericExportStyle('helperStrokeWidth', event.target.value, 0.01)} />
                    <span className="preview-display-unit" aria-hidden="true">mm</span>
                  </span>
                </label>
                <label className="preview-display-setting">
                  <span>Point diameter</span>
                  <span className="preview-display-number-input">
                    <input type="number" aria-label="RenderedView point diameter" min="0.01" step="0.1" placeholder="Use DSL/default" value={settings.exportStyle.pointDiameter ?? ''} onChange={(event) => updateNumericExportStyle('pointDiameter', event.target.value, 0.01)} />
                    <span className="preview-display-unit" aria-hidden="true">mm</span>
                  </span>
                </label>
                <label className="preview-display-setting">
                  <span>Arrowhead size</span>
                  <span className="preview-display-number-input">
                    <input type="number" aria-label="RenderedView arrowhead size" min="0.01" step="0.1" placeholder="Use DSL/default" value={settings.exportStyle.arrowheadSize ?? ''} onChange={(event) => updateNumericExportStyle('arrowheadSize', event.target.value, 0.01)} />
                    <span className="preview-display-unit" aria-hidden="true">mm</span>
                  </span>
                </label>
                <label className="preview-display-setting">
                  <span>Marker size</span>
                  <span className="preview-display-number-input">
                    <input type="number" aria-label="RenderedView marker size" min="0.01" step="0.1" placeholder="Use DSL/default" value={settings.exportStyle.markerSize ?? ''} onChange={(event) => updateNumericExportStyle('markerSize', event.target.value, 0.01)} />
                    <span className="preview-display-unit" aria-hidden="true">mm</span>
                  </span>
                </label>
                <label className="preview-display-setting">
                  <span>Dash pattern</span>
                  <input type="text" aria-label="RenderedView dash pattern" placeholder="Use DSL/default" value={settings.exportStyle.dash ?? ''} onChange={(event) => event.target.value ? updateExportStyle('dash', event.target.value) : clearExportStyle('dash')} />
                </label>
                <label className="preview-display-setting">
                  <span>Font size</span>
                  <span className="preview-display-number-input">
                    <input type="number" aria-label="RenderedView font size" min="0.01" step="0.5" placeholder="Use DSL/default" value={settings.exportStyle.fontSize ?? ''} onChange={(event) => updateNumericExportStyle('fontSize', event.target.value, 0.01)} />
                    <span className="preview-display-unit" aria-hidden="true">pt</span>
                  </span>
                </label>
              </div>
            </fieldset>
          )}
        </div>
      </div>
    </details>
  );
}
