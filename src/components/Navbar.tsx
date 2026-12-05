import { useState } from 'react';
import { ICONS } from './Icons';
import type { ViewMode, SidebarPosition } from '../types';
import type { ThemeMode } from '../theme';
import { FileWorkspacePicker, type FileSourceValue } from './FileWorkspacePicker';
import type { LocalDocument } from '../persistence';
import type { WorkspaceStorageStats } from '../persistence';
import { PreviewDisplaySettings } from './PreviewDisplaySettings';
import type { DisplayModePreferences, DisplayPreferences, PlaygroundMode, PreviewTarget } from '../display-policy';

import type { RelGeoDocument } from '@relgeo/core';

function formatZoomLabel(zoom: number): string {
  if (zoom >= 100) return `${Math.round(zoom)}%`;
  if (zoom >= 10) return `${zoom.toFixed(1).replace(/\.0$/, '')}%`;
  if (zoom >= 1) return `${zoom.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
  return `${zoom.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

function formatStorageBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

interface NavbarProps {
  activeSource: FileSourceValue;
  localDocuments: LocalDocument[];
  onSourceChange: (source: FileSourceValue) => void;
  onNewFile: () => void;
  onSaveAsFile: () => void;
  onRenameFile: () => void;
  onDeleteFile: () => void;
  onBackupWorkspace: () => void;
  onRestoreWorkspace: (file: File) => void | Promise<void>;
  onImportFile: (file: File) => void | Promise<void>;
  onDownloadFile: () => void;
  activeSourceName: string;
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  sidebarVisible: boolean;
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  onOpenSidebar: () => void;
  onCloseSidebar: () => void;
  sidebarPosition: SidebarPosition;
  setSidebarPosition: (pos: SidebarPosition) => void;
  status: 'error' | 'ready' | 'empty' | 'resolving' | 'loading';
  statusLabel: string;
  statusDetail?: string | null;
  // Editor actions
  onCopy: () => void | Promise<boolean>;
  onReset: () => void;
  onShareLink: () => void | Promise<boolean>;
  // Preview actions
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onRecenter: () => void;
  onResetViewport: () => void;
  onExport: () => void;
  // Sheet actions
  doc: RelGeoDocument | null;
  selectedSheetId: string | null;
  onSheetChange: (sheetId: string | null) => void;
  isPrintMode: boolean;
  previewTarget: PreviewTarget;
  onPreviewTargetChange: (target: PreviewTarget) => void;
  availableViewIds: string[];
  visualMode: PlaygroundMode;
  onVisualModeChange: (mode: PlaygroundMode) => void;
  displayPreferences: DisplayPreferences;
  onModeSettingsChange: (mode: PlaygroundMode, patch: Partial<DisplayModePreferences>) => void;
  onResetDisplaySettings: (mode: PlaygroundMode) => void;
  actionFeedback?: { tone: 'success' | 'error'; message: string } | null;
  isDirty: boolean;
  persistenceStatus: 'saved' | 'saving' | 'error';
  workspaceStats: WorkspaceStorageStats;
  storageEstimate: { usageBytes: number; quotaBytes: number } | null;
  interactionsBlocked?: boolean;
}

export function Navbar({
  activeSource,
  localDocuments,
  onSourceChange,
  onNewFile,
  onSaveAsFile,
  onRenameFile,
  onDeleteFile,
  onBackupWorkspace,
  onRestoreWorkspace,
  onImportFile,
  onDownloadFile,
  activeSourceName,
  viewMode,
  setViewMode,
  sidebarVisible,
  themeMode,
  setThemeMode,
  onOpenSidebar,
  onCloseSidebar,
  sidebarPosition,
  setSidebarPosition,
  status,
  statusLabel,
  statusDetail,
  onCopy,
  onReset,
  onShareLink,
  zoom,
  onZoomIn,
  onZoomOut,
  onRecenter,
  onResetViewport,
  onExport,
  doc,
  selectedSheetId,
  onSheetChange,
  isPrintMode,
  previewTarget,
  onPreviewTargetChange,
  availableViewIds,
  visualMode,
  onVisualModeChange,
  displayPreferences,
  onModeSettingsChange,
  onResetDisplaySettings,
  actionFeedback,
  isDirty,
  persistenceStatus,
  workspaceStats,
  storageEstimate,
  interactionsBlocked = false,
}: NavbarProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const hasSheets = !!doc?.sheets && Object.keys(doc.sheets).length > 0;
  const statusHint = statusDetail ? `${statusLabel} — ${statusDetail}` : statusLabel;

  const handleCopyCode = async () => {
    const copied = await onCopy();
    if (copied === false) return;
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleShareLink = async () => {
    const copied = await onShareLink();
    if (copied === false) return;
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <nav
      className="navbar"
      aria-label="Playground navigation"
      aria-busy={interactionsBlocked}
      aria-disabled={interactionsBlocked || undefined}
      data-interaction-state={interactionsBlocked ? 'blocked' : 'ready'}
      inert={interactionsBlocked || undefined}
    >
      <div className="navbar-left">
        <div className="navbar-brand">
          <span className="navbar-brand-accent">Rel</span><span>Geo</span>
        </div>
        <div className="navbar-divider" />
        <FileWorkspacePicker
          activeSource={activeSource}
          localDocuments={localDocuments}
          onSourceChange={onSourceChange}
          onNewFile={onNewFile}
          onSaveAsFile={onSaveAsFile}
          onRenameFile={onRenameFile}
          onDeleteFile={onDeleteFile}
          onBackupWorkspace={onBackupWorkspace}
          onRestoreWorkspace={onRestoreWorkspace}
          onImportFile={onImportFile}
          onDownloadFile={onDownloadFile}
        />

        {hasSheets && (
          <>
            <div className="navbar-divider" />
            <select
              className="sheet-select"
              aria-label="Choose preview surface"
              value={selectedSheetId || ""}
              onChange={(e) => onSheetChange(e.target.value || null)}
              title="Choose model preview or a sheet/view print-oriented surface"
            >
              <option value="">Model Preview</option>
              {Object.keys(doc.sheets).map(sheetId => (
                <option key={sheetId} value={sheetId}>Sheet/View: {sheetId}</option>
              ))}
            </select>
          </>
        )}
      </div>

      <div className="navbar-center">
        <div
          className={`status-indicator status-${status}`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-label={statusHint}
          title={statusHint}
        >
          <div className="status-dot" aria-hidden="true" />
        </div>

        {/* Preview Toolbar (Visible if Preview is not collapsed) */}
        {viewMode !== 'editor-only' && (
          <>
            <div className="navbar-divider" />
            <div
              className="control-group preview-global-controls"
              role="group"
              aria-label="Global preview controls"
              aria-controls="relgeo-preview"
              data-preview-mode={isPrintMode ? 'physical' : 'model'}
            >
              <select
                className="preview-global-select preview-global-target"
                aria-label="Preview target"
                title="Choose scene or view to preview"
                value={previewTarget.kind === 'view' && previewTarget.id ? `view:${previewTarget.id}` : 'scene'}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === 'scene') onPreviewTargetChange({ kind: 'scene', id: null });
                  else if (value.startsWith('view:')) onPreviewTargetChange({ kind: 'view', id: value.slice(5) });
                }}
              >
                <option value="scene">Scene</option>
                {availableViewIds.map((viewId) => <option key={viewId} value={`view:${viewId}`}>View: {viewId}</option>)}
              </select>
              <select
                className="preview-global-select preview-global-mode"
                aria-label="Visual mode"
                title="Choose preview rendering mode"
                value={visualMode}
                onChange={(event) => onVisualModeChange(event.target.value as PlaygroundMode)}
              >
                <option value="Linework">Linework</option>
                <option value="ShadedView">ShadedView</option>
                <option value="RenderedView">RenderedView</option>
              </select>
              <PreviewDisplaySettings
                activeMode={visualMode}
                modes={displayPreferences.modes}
                onModeChange={onModeSettingsChange}
                onReset={onResetDisplaySettings}
              />
              <div className="navbar-divider navbar-divider-compact" />
              <button type="button" onClick={onZoomOut} title="Zoom Out" aria-label="Zoom out">{ICONS.ZoomOut}</button>
              <span className="zoom-readout" aria-live="polite" aria-label={`Zoom ${formatZoomLabel(zoom)}`}>{formatZoomLabel(zoom)}</span>
              <button type="button" onClick={onZoomIn} title="Zoom In" aria-label="Zoom in">{ICONS.ZoomIn}</button>
              <button type="button" onClick={onRecenter} title="Fit and recenter active preview" aria-label="Fit and recenter active preview" aria-keyshortcuts="Control+Alt+F Meta+Alt+F">{ICONS.Recenter}</button>
              <button type="button" onClick={onResetViewport} title="Reset viewport camera" aria-label="Reset viewport" aria-keyshortcuts="Control+Alt+0 Meta+Alt+0">{ICONS.Reset}</button>
              <button type="button" onClick={onExport} title="Export SVG" aria-label="Export SVG" aria-keyshortcuts="Control+Alt+E Meta+Alt+E">{ICONS.Export}</button>
            </div>
          </>
        )}

      </div>

      <div className="navbar-right">
        <details className="navbar-secondary-actions">
          <summary>More</summary>
          <div className="navbar-secondary-menu">
            <div className="navbar-menu-section">
              <span className="navbar-menu-label">Draft state</span>
              <div className="navbar-persistence-note" role="status" aria-live="polite">
                <strong>
                  {persistenceStatus === 'saving'
                    ? 'Saving locally…'
                    : persistenceStatus === 'error'
                      ? 'Could not save locally'
                      : isDirty
                        ? 'Modified draft'
                        : `Saved locally: ${activeSourceName}`}
                </strong>
                <span>
                  Drafts are saved only in this browser. Share links include the source in the URL hash.
                </span>
                <span>
                  {workspaceStats.documentCount} local file{workspaceStats.documentCount === 1 ? '' : 's'} · {workspaceStats.serializedKilobytes} KB workspace
                </span>
                {storageEstimate && (
                  <span>
                    Browser storage estimate: {formatStorageBytes(storageEstimate.usageBytes)} / {formatStorageBytes(storageEstimate.quotaBytes)}
                  </span>
                )}
              </div>
            </div>
            {viewMode !== 'preview-only' && (
              <div className="navbar-menu-section">
                <span className="navbar-menu-label">Source actions</span>
                <div className="control-group" role="group" aria-label="Source actions">
                  <button type="button" onClick={handleCopyCode} title="Copy Code" aria-label="Copy source code">
                    {ICONS.Copy}
                    {copiedCode && <span className="navbar-action-confirmation">Copied!</span>}
                  </button>
                  <button type="button" onClick={handleShareLink} title="Copy Share Link" aria-label="Copy share link">
                    {ICONS.Share}
                    {copiedLink && <span className="navbar-action-confirmation">Link copied!</span>}
                  </button>
                  <button type="button" onClick={onReset} title="Reset Code" aria-label="Reset source code">{ICONS.Reset}</button>
                </div>
              </div>
            )}

            <div className="navbar-menu-section">
              <span className="navbar-menu-label">Theme</span>
              <label className="theme-control">
                <span>Color mode</span>
                <select
                  aria-label="Theme"
                  value={themeMode}
                  onChange={(event) => setThemeMode(event.target.value as ThemeMode)}
                >
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </label>
              <span className="navbar-menu-help">System follows your browser or OS preference.</span>
            </div>

            <div className="navbar-menu-section">
              <span className="navbar-menu-label">Sidebar placement</span>
              <div className="control-group" role="group" aria-label="Sidebar placement">
                <button
                  type="button"
                  className={sidebarVisible && sidebarPosition === 'left' ? 'active' : ''}
                  onClick={() => {
                    setSidebarPosition('left');
                    if (!sidebarVisible) onOpenSidebar();
                  }}
                  title="Sidebar Left"
                  aria-label="Show sidebar on left"
                  aria-pressed={sidebarVisible && sidebarPosition === 'left'}
                >
                  {ICONS.SidebarLeft}
                </button>
                <button
                  type="button"
                  className={sidebarVisible && sidebarPosition === 'right' ? 'active' : ''}
                  onClick={() => {
                    setSidebarPosition('right');
                    if (!sidebarVisible) onOpenSidebar();
                  }}
                  title="Sidebar Right"
                  aria-label="Show sidebar on right"
                  aria-pressed={sidebarVisible && sidebarPosition === 'right'}
                >
                  {ICONS.SidebarRight}
                </button>
                <button
                  type="button"
                  className={!sidebarVisible ? 'active' : ''}
                  onClick={onCloseSidebar}
                  title="Hide Sidebar"
                  aria-label="Hide sidebar"
                  aria-pressed={!sidebarVisible}
                >
                  {ICONS.SidebarHide}
                </button>
              </div>
            </div>
          </div>
        </details>

        {/* Layout Toggles */}
        <div className="control-group navbar-layout-group" role="group" aria-label="Workspace layout">
          <button
            type="button"
            className={viewMode === 'split-h' ? 'active' : ''}
            onClick={() => setViewMode('split-h')}
            title="Horizontal Split"
            aria-label="Horizontal split"
            aria-pressed={viewMode === 'split-h'}
          >
            {ICONS.LayoutH}
          </button>
          <button
            type="button"
            className={viewMode === 'split-v' ? 'active' : ''}
            onClick={() => setViewMode('split-v')}
            title="Vertical Split"
            aria-label="Vertical split"
            aria-pressed={viewMode === 'split-v'}
          >
            {ICONS.LayoutV}
          </button>
          <button
            type="button"
            className={viewMode === 'editor-only' ? 'active' : ''}
            onClick={() => setViewMode('editor-only')}
            title="Editor Only"
            aria-label="Editor only"
            aria-pressed={viewMode === 'editor-only'}
          >
            {ICONS.ModeEditor}
          </button>
          <button
            type="button"
            className={viewMode === 'preview-only' ? 'active' : ''}
            onClick={() => setViewMode('preview-only')}
            title="Preview Only"
            aria-label="Preview only"
            aria-pressed={viewMode === 'preview-only'}
          >
            {ICONS.ModePreview}
          </button>
        </div>

      </div>
      <div className="mobile-surface-switcher" role="group" aria-label="Mobile workspace surface">
        <button
          type="button"
          className={viewMode === 'split-h' || viewMode === 'split-v' ? 'active' : ''}
          onClick={() => setViewMode('split-h')}
          aria-pressed={viewMode === 'split-h' || viewMode === 'split-v'}
        >
          Both
        </button>
        <button
          type="button"
          className={viewMode === 'editor-only' ? 'active' : ''}
          onClick={() => setViewMode('editor-only')}
          aria-pressed={viewMode === 'editor-only'}
        >
          Source
        </button>
        <button
          type="button"
          className={viewMode === 'preview-only' ? 'active' : ''}
          onClick={() => setViewMode('preview-only')}
          aria-pressed={viewMode === 'preview-only'}
        >
          Preview
        </button>
      </div>
      <div className="action-feedback" role="status" aria-live="polite" aria-atomic="true">
        {actionFeedback?.tone === 'error' ? actionFeedback.message : null}
      </div>
    </nav>
  );
}
