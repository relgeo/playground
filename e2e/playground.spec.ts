import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    __RELGeoPlaygroundTestHooks?: {
      bootstrapDelayMs?: number;
    };
  }
}

const runtimeDiagnosticSource = `version: 0.5

meta:
  name: RelGeo v0.5 Runtime Align Diagnostic

objects:
  first:
    type: point
    at: [0, 0]

  second:
    type: point
    at: [10, 10]

constraints:
  - align:
      target: first
      with: second
`;

async function waitForReady(page: Page) {
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible({ timeout: 20_000 });
}

async function openPlayground(page: Page) {
  await page.goto('./');
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' })).toBeVisible();
  await waitForReady(page);
  await expect(page.locator('main[data-bootstrap-state="ready"]')).toHaveAttribute('aria-busy', 'false');
}

test('stays ready after resolving unchanged source', async ({ page }) => {
  await openPlayground(page);
  await page.waitForTimeout(1_000);
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible();
});

async function openPlaygroundWithoutRequiringReady(page: Page) {
  await page.goto('./');
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' })).toBeVisible();
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true', { timeout: 20_000 });
}

async function openFileActions(page: Page) {
  const menu = page.locator('.file-actions-menu');
  if (!(await menu.getAttribute('open'))) {
    await page.locator('.file-actions-menu > summary').click();
  }
  await expect(menu).toHaveAttribute('open', '');
}

async function goToDocumentStart(page: Page) {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home');
}

async function readEditorSource(page: Page) {
  return page.locator('.cm-content').evaluate((content) => Array.from(content.querySelectorAll('.cm-line'))
    .map((line) => line.textContent ?? '')
    .join('\n'));
}

test('changes a component target from the inspector without rewriting the document', async ({ page }) => {
  await openPlayground(page);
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
  clamp1:
    type: component
    use: clamp
    params: { host: plate } # preserve this comment
`;
  await page.getByRole('textbox', { name: 'RelGeo DSL source editor' }).fill(source);
  await waitForReady(page);
  await page.getByRole('button', { name: 'Expand object clamp1', exact: true }).click();
  await page.getByRole('combobox', { name: 'Target host for clamp1' }).selectOption('other');
  await page.getByRole('button', { name: 'Apply target' }).click();
  await expect.poll(() => readEditorSource(page)).toContain('params: { host: "other" } # preserve this comment');
  await waitForReady(page);
});

async function hasIndexedDbDocument(page: Page, documentId: string, contentFragment: string) {
  return page.evaluate(async ({ documentId: expectedId, contentFragment: expectedContent }) => {
    return new Promise<boolean>((resolve) => {
      const request = indexedDB.open('relgeo-playground', 1);
      request.onerror = () => resolve(false);
      request.onsuccess = () => {
        const database = request.result;
        const transaction = database.transaction('workspaces', 'readonly');
        const getRequest = transaction.objectStore('workspaces').get('current');
        getRequest.onerror = () => {
          database.close();
          resolve(false);
        };
        getRequest.onsuccess = () => {
          const workspace = getRequest.result as {
            documents?: Array<{ id?: string; content?: string }>;
          } | undefined;
          database.close();
          resolve(Boolean(workspace?.documents?.some((document) =>
            document.id === expectedId && document.content?.includes(expectedContent),
          )));
        };
      };
    });
  }, { documentId, contentFragment });
}

test('exposes the keyboard command surface and camera-only viewport reset', async ({ page }) => {
  await openPlayground(page);

  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  const sourceBeforeReset = await editor.textContent();

  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.locator('.zoom-readout')).not.toHaveAttribute('aria-label', 'Zoom 100%');
  await page.keyboard.press('Control+Alt+0');
  await expect(page.locator('.action-feedback')).toBeEmpty();
  await expect(page.locator('.zoom-readout')).toHaveAttribute('aria-label', 'Zoom 100%');
  await expect(editor).toHaveText(sourceBeforeReset ?? '');
  await expect(page.getByRole('button', { name: 'Reset viewport' })).toHaveAttribute(
    'aria-keyshortcuts',
    'Control+Alt+0 Meta+Alt+0',
  );

  await page.keyboard.press('Control+Alt+D');
  await expect(page.getByRole('tab', { name: 'Errors' })).toHaveAttribute('aria-selected', 'true');

  await page.keyboard.press('Control+Alt+2');
  await expect(page.locator('.editor-side')).toBeVisible();
  await expect(page.locator('.preview-side')).toHaveCount(0);
});

test('gates the workspace while bootstrap is loading and releases it at the first interactive point', async ({ page }) => {
  await page.addInitScript(() => {
    // Keep the bootstrap phase observable after page.goto() has completed.
    // A shorter delay can elapse while Vite loads the application bundle.
    window.__RELGeoPlaygroundTestHooks = { bootstrapDelayMs: 5_000 };
  });

  await page.goto('./');

  const main = page.getByRole('main', { name: 'Playground workspace' });
  const navigation = page.getByRole('navigation', { name: 'Playground navigation' });
  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });

  await expect(main).toHaveAttribute('data-bootstrap-state', /opening|restoring/);
  await expect(main).toHaveAttribute('aria-busy', 'true');
  await expect(main).toHaveAttribute('inert', '');
  await expect(navigation).toHaveAttribute('aria-busy', 'true');
  await expect(navigation).toHaveAttribute('inert', '');
  await expect(page.getByRole('status', { name: /LOADING/ })).toBeVisible();
  await expect(editor).toHaveAttribute('aria-readonly', 'true');

  await page.keyboard.press('Control+Alt+3');
  await expect(page.locator('.editor-side')).toHaveCount(1);
  await expect(page.locator('.preview-side')).toHaveCount(1);

  await expect(main).toHaveAttribute('data-bootstrap-state', /empty|ready/);
  await expect(main).toHaveAttribute('aria-busy', 'false');
  await expect(main).not.toHaveAttribute('inert');
  await expect(navigation).not.toHaveAttribute('inert');
  await expect(editor).toHaveAttribute('aria-readonly', 'false');
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible();
});

test('follows system theme by default and persists explicit light/dark overrides', async ({ page }) => {
  await page.addInitScript(() => {
    // Init scripts run on every navigation, including reload. Clear the
    // preference only for the first document so reload can test persistence.
    if (sessionStorage.getItem('relgeo_theme_test_initialized') !== '1') {
      localStorage.removeItem('relgeo_playground_theme');
      sessionStorage.setItem('relgeo_theme_test_initialized', '1');
    }
  });
  await openPlayground(page);

  await page.getByText('More', { exact: true }).click();
  const theme = page.getByRole('combobox', { name: 'Theme' });
  await expect(theme).toHaveValue('system');

  await theme.selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('relgeo_playground_theme')))
    .toBe('dark');

  await page.reload();
  await page.getByText('More', { exact: true }).click();
  await expect(theme).toHaveValue('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await theme.selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('relgeo_playground_theme')))
    .toBe('light');
});

test('applies the browser system preference while system mode is selected', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.removeItem('relgeo_playground_theme'));
  await openPlayground(page);

  await page.getByText('More', { exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Theme' })).toHaveValue('system');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement)
    .getPropertyValue('--bg').trim())).toBe('#101820');

  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement)
    .getPropertyValue('--bg').trim())).toBe('#efe8d8');
});

test('resolves source, keeps preview visible, and exposes runtime diagnostics', async ({ page }) => {
  await openPlayground(page);

  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await editor.fill(runtimeDiagnosticSource);

  await waitForReady(page);
  await expect(page.getByRole('region', { name: 'Model Preview canvas' })).toBeVisible();
  await expect(page.locator('.svg-inner-wrapper svg')).toBeVisible();

  await page.getByRole('tab', { name: 'Errors' }).click();
  await expect(page.getByRole('tab', { name: 'Errors' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Points are not aligned. Distance: 14.1421', { exact: true })).toBeVisible();

  const diagnosticSummary = page.getByRole('status', { name: /diagnostic found/ });
  await expect(diagnosticSummary).toHaveAttribute('aria-live', 'polite');
  await expect(diagnosticSummary).toHaveAttribute('aria-atomic', 'true');
  await expect(page.getByRole('button', { name: 'Jump to first error' })).toBeVisible();

  await editor.fill('version: 0.5\nobjects:\n  broken:\n    type: rect\n    size: [missingWidth, 80mm]\n');
  await expect(page.getByRole('status', { name: /^ERROR/ })).toBeVisible();
  await expect(page.getByRole('alert', { name: /Error Code: UNKNOWN_IDENTIFIER/ })).toBeVisible();

  await editor.fill(runtimeDiagnosticSource);
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible();
});

test('exposes Boolean pick errors accessibly and recovers after an edit', async ({ page }) => {
  await openPlayground(page);
  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  const source = `version: 0.5
scene:
  unit: mm
objects:
  left:
    type: rect
    size: [10, 10]
    place: { topLeft: [0, 0] }
  right:
    type: rect
    size: [10, 10]
    place: { topLeft: [20, 0] }
  picked:
    type: boolean
    operation: union
    shapes: [left, right]
    result: { mode: single, pick: 99 }
`;
  await editor.fill(source);
  await expect(page.getByRole('status', { name: /^ERROR/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Errors' }).click();
  await expect(page.getByRole('alert', { name: /Error Code: INVALID_COLLECTION_ACCESS/ })).toBeVisible();
  await editor.fill(source.replace('pick: 99', 'pick: -1'));
  await expect(page.getByRole('status', { name: /^READY/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Model Preview canvas' })).toBeVisible();
});

test('exposes named landmarks, state semantics, and source-preview keyboard navigation', async ({ page }) => {
  await openPlayground(page);

  await expect(page.getByRole('navigation', { name: 'Playground navigation' })).toBeVisible();
  await expect(page.getByRole('main', { name: 'Playground workspace' }))
    .toHaveAttribute('aria-busy', 'false');

  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await expect(editor).toHaveAttribute('aria-multiline', 'true');
  await expect(editor).toHaveAttribute('aria-readonly', 'false');

  const previewTarget = page.getByRole('combobox', { name: 'Preview target' });
  await expect(previewTarget).toHaveValue('scene');
  await expect(previewTarget.locator('option').first()).toHaveText('Scene');

  const inspectorToggle = page.getByRole('button', { name: 'Inspector' });
  const inspectorRegion = page.getByRole('region', { name: 'Inspector' });
  await expect(inspectorToggle).toHaveAttribute('aria-expanded', 'true');
  await inspectorToggle.click();
  await expect(inspectorToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(inspectorRegion).toBeHidden();
  await inspectorToggle.click();
  await expect(inspectorRegion).toBeVisible();

  const splitResizer = page.getByRole('separator', { name: 'Resize editor and preview horizontally' });
  await expect(splitResizer).toHaveAttribute('aria-valuemin', '10');
  await expect(splitResizer).toHaveAttribute('aria-valuemax', '90');
  await expect(splitResizer).toHaveAttribute('aria-valuenow', '50');

  const tablist = page.getByRole('tablist', { name: 'Inspector views' });
  await expect(tablist).toBeVisible();
  await expect(tablist.getByRole('tab')).toHaveCount(5);
  const objectsTab = page.getByRole('tab', { name: 'Objects' });
  await objectsTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Values' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'BOM' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'BOM' })).toHaveAttribute('aria-selected', 'true');

  const skipPreview = page.getByRole('link', { name: 'Skip to preview' });
  await skipPreview.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#relgeo-preview')).toBeFocused();
  const skipEditor = page.getByRole('link', { name: 'Skip to editor' });
  await skipEditor.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#relgeo-editor')).toBeFocused();
});

test('creates a local file and restores it after reload', async ({ page }) => {
  await openPlayground(page);

  const sourcePicker = page.getByRole('combobox', { name: 'Choose source file' });
  await openFileActions(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(sourcePicker).toHaveValue(/^local:/);
  await waitForReady(page);

  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await editor.fill(runtimeDiagnosticSource);
  await waitForReady(page);

  const activeSource = await sourcePicker.inputValue();
  await expect.poll(
    () => hasIndexedDbDocument(
      page,
      activeSource.slice('local:'.length),
      'RelGeo v0.5 Runtime Align Diagnostic',
    ),
    { timeout: 5_000 },
  ).toBe(true);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Choose source file' })).toHaveValue(activeSource);
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' }))
    .toContainText('RelGeo v0.5 Runtime Align Diagnostic');

  page.once('dialog', async (dialog) => {
    expect(dialog.type()).toBe('prompt');
    await dialog.accept('Renamed diagnostic');
  });
  await openFileActions(page);
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(page.locator('select[aria-label="Choose source file"] option', { hasText: 'Renamed diagnostic' }))
    .toHaveCount(1);

  await openFileActions(page);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete file', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Choose source file' })).toHaveValue('example:architectural_plan');
  await expect(page.locator('select[aria-label="Choose source file"] option', { hasText: 'Renamed diagnostic' }))
    .toHaveCount(0);
});

test('starts fresh and ignores pre-adoption localStorage data', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('relgeo_playground_workspace_v1', JSON.stringify({
      schemaVersion: 1,
      activeDocumentId: 'legacy-doc',
      documents: [{
        id: 'legacy-doc',
        name: 'Legacy proof',
        content: 'legacy: true',
        createdAt: 100,
        updatedAt: 100,
        source: 'imported',
      }],
    }));
    localStorage.setItem('relgeo_editor_draft', 'legacy draft');
  });

  await openPlayground(page);
  await expect(page.getByRole('combobox', { name: 'Choose source file' }))
    .toHaveValue('example:architectural_plan');
  await expect(page.locator('select[aria-label="Choose source file"] option', { hasText: 'Legacy proof' }))
    .toHaveCount(0);
});

test('imports a YAML file into My Files', async ({ page }) => {
  await openPlayground(page);

  await page.getByLabel('Import YAML file').setInputFiles({
    name: 'imported-plan.yaml',
    mimeType: 'application/yaml',
    buffer: Buffer.from(runtimeDiagnosticSource),
  });

  await expect(page.getByRole('combobox', { name: 'Choose source file' })).toHaveValue(/^local:/);
  await expect(page.locator('select[aria-label="Choose source file"] option', { hasText: 'imported-plan' }))
    .toHaveCount(1);

  await openFileActions(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('imported-plan.yaml');
});

test('uses the renamed local file name for SVG export', async ({ page }) => {
  await openPlayground(page);

  await openFileActions(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await waitForReady(page);

  await openFileActions(page);
  page.once('dialog', (dialog) => dialog.accept('Pola Dasa Busana Wan'));
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(page.locator('select[aria-label="Choose source file"] option:checked'))
    .toHaveText('Pola Dasa Busana Wan');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export SVG' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('relgeo-Pola-Dasa-Busana-Wan.svg');
});

test('keeps a new file in memory when workspace storage fails', async ({ page }) => {
  await page.addInitScript(() => {
    const nativeTransaction = IDBDatabase.prototype.transaction;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    IDBDatabase.prototype.transaction = function transaction(this: IDBDatabase, ...args: any[]) {
      if (this.name === 'relgeo-playground') {
        throw new DOMException('quota exceeded', 'QuotaExceededError');
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return nativeTransaction.apply(this, args as any);
    };
  });
  await openPlaygroundWithoutRequiringReady(page);

  await openFileActions(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Choose source file' })).toHaveValue(/^local:/);
  await expect(page.locator('.action-feedback')).toContainText('could not be saved locally');
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' })).toBeVisible();
});

test('keeps the editor available when an IndexedDB transaction aborts', async ({ page }) => {
  await page.addInitScript(() => {
    const nativeTransaction = IDBDatabase.prototype.transaction;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    IDBDatabase.prototype.transaction = function transaction(this: IDBDatabase, ...args: any[]) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = nativeTransaction.apply(this, args as any);
      if (this.name === 'relgeo-playground' && args[1] === 'readwrite') {
        window.setTimeout(() => {
          try {
            result.abort();
          } catch {
            // The transaction may already have completed.
          }
        }, 0);
      }
      return result;
    };
  });
  await openPlaygroundWithoutRequiringReady(page);

  await openFileActions(page);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Choose source file' })).toHaveValue(/^local:/);
  await expect(page.locator('.action-feedback')).toContainText('could not be saved locally');
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' })).toBeVisible();
});

test('keeps the editor available when the IndexedDB record is corrupt', async ({ page }) => {
  await page.goto('./favicon.svg');
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('relgeo-playground', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('workspaces')) {
          request.result.createObjectStore('workspaces');
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const transaction = database.transaction('workspaces', 'readwrite');
        transaction.objectStore('workspaces').put({ schemaVersion: 999, invalid: true }, 'current');
        transaction.oncomplete = () => {
          database.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  });

  await openPlaygroundWithoutRequiringReady(page);
  await expect(page.locator('.action-feedback'))
    .toContainText('Could not open browser file storage');
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' })).toBeVisible();
});

test('reports a blocked upgrade when another tab holds the old IndexedDB connection', async ({ page }) => {
  await openPlayground(page);
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('relgeo-playground', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const scopedWindow = window as typeof window & { __relgeoBlockedConnection?: IDBDatabase };
        scopedWindow.__relgeoBlockedConnection = request.result;
        resolve();
      };
    });
  });

  const secondPage = await page.context().newPage();
  await secondPage.addInitScript(() => {
    const nativeOpen = IDBFactory.prototype.open;
    Object.defineProperty(indexedDB, 'open', {
      configurable: true,
      writable: true,
      value: function open(this: IDBFactory, name: string, version?: number) {
        if (name === 'relgeo-playground' && version === 1) {
          return nativeOpen.call(this, name, 2);
        }
        return version === undefined
          ? nativeOpen.call(this, name)
          : nativeOpen.call(this, name, version);
      },
    });
  });

  try {
    await openPlaygroundWithoutRequiringReady(secondPage);
    await expect(secondPage.locator('.action-feedback'))
      .toContainText('Could not open browser file storage');
  } finally {
    await page.evaluate(() => {
      const scopedWindow = window as typeof window & { __relgeoBlockedConnection?: IDBDatabase };
      scopedWindow.__relgeoBlockedConnection?.close();
    });
    await secondPage.close();
  }
});

test('restores a workspace backup and downloads a new backup', async ({ page }) => {
  await openPlayground(page);

  const backup = JSON.stringify({
    format: 'relgeo-playground-workspace',
    schemaVersion: 1,
    exportedAt: 100,
    workspace: {
      schemaVersion: 1,
      activeDocumentId: 'doc-backup-proof',
      documents: [{
        id: 'doc-backup-proof',
        name: 'Backup proof',
        content: 'version: 0.5\nmeta:\n  name: Backup restore proof\n',
        createdAt: 100,
        updatedAt: 100,
        source: 'imported',
      }],
    },
  });

  await page.getByLabel('Restore workspace backup').setInputFiles({
    name: 'relgeo-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Restore workspace', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Choose source file' })).toHaveValue('local:doc-backup-proof');
  await expect(page.locator('select[aria-label="Choose source file"] option', { hasText: 'Backup proof' }))
    .toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' }))
    .toContainText('Backup restore proof');

  await openFileActions(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Backup', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^relgeo-playground-workspace-\d{4}-\d{2}-\d{2}\.json$/);
});

test('treats a shared hash draft as transient until it is saved locally', async ({ page }) => {
  await openPlayground(page);

  await page.getByRole('textbox', { name: 'RelGeo DSL source editor' }).fill(runtimeDiagnosticSource);
  await expect.poll(() => page.evaluate(() => {
    try {
      const normalized = window.location.hash.slice(1).replace(/-/g, '+').replace(/_/g, '/');
      const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
      return atob(`${normalized}${padding}`).includes('RelGeo v0.5 Runtime Align Diagnostic');
    } catch {
      return false;
    }
  }), { timeout: 5_000 }).toBe(true);
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  await expect(page.getByRole('combobox', { name: 'Choose source file' })).toHaveValue('shared:hash');
  await expect(page.locator('select[aria-label="Choose source file"] option', { hasText: 'Shared draft' }))
    .toHaveCount(1);
  await openFileActions(page);
  await page.getByRole('button', { name: 'Save as', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Choose source file' })).toHaveValue(/^local:/);
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' }))
    .toContainText('RelGeo v0.5 Runtime Align Diagnostic');
});

test('keeps file actions keyboard reachable and traps delete confirmation focus', async ({ page }) => {
  await openPlayground(page);

  const picker = page.getByRole('combobox', { name: 'Choose source file' });
  const actionNames = ['New', 'Import', 'Save as', 'Download', 'Backup', 'Restore'];
  await picker.focus();
  await page.keyboard.press('Tab');
  const menu = page.locator('.file-actions-menu');
  const summary = page.locator('.file-actions-menu > summary');
  await expect(summary).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveAttribute('open', '');
  for (const name of actionNames) {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name, exact: true })).toBeFocused();
  }

  await page.getByRole('button', { name: 'New', exact: true }).click();
  await openFileActions(page);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeFocused();
});

test('supports two-space editor indentation for single and multiple selections', async ({ page }) => {
  await openPlayground(page);

  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await editor.fill('first:\nsecond:\nthird:');
  await editor.focus();
  await goToDocumentStart(page);
  await page.keyboard.press('Tab');
  await expect.poll(() => readEditorSource(page)).toBe('  first:\nsecond:\nthird:');

  await goToDocumentStart(page);
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Tab');
  await expect.poll(() => readEditorSource(page)).toBe('    first:\n  second:\nthird:');

  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => readEditorSource(page)).toBe('  first:\nsecond:\nthird:');
});

test('toggles word wrap without changing source and keeps the narrow editor within the viewport', async ({ page }) => {
  await openPlayground(page);

  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  const toggle = page.getByRole('button', { name: 'Toggle word wrap' });
  const sourceBeforeToggle = await editor.textContent();

  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.cm-content')).not.toHaveClass(/cm-lineWrapping/);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cm-content')).toHaveClass(/cm-lineWrapping/);
  await expect(editor).toHaveText(sourceBeforeToggle ?? '');

  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }))).toEqual({ documentWidth: 360, viewportWidth: 360 });

  await page.reload();
  await expect(page.getByRole('textbox', { name: 'RelGeo DSL source editor' })).toBeVisible();
  await waitForReady(page);
  await expect(page.getByRole('button', { name: 'Toggle word wrap' })).toHaveAttribute('aria-pressed', 'false');
  const persistedWordWrap = await page.evaluate(() => localStorage.getItem('relgeo_playground_word_wrap'));
  expect(persistedWordWrap).toBeNull();
});

test('renders numeric parameter metadata and preserves invalid drafts outside preview state', async ({ page }) => {
  await openPlayground(page);

  const sourcePicker = page.getByRole('combobox', { name: 'Choose source file' });
  const widthInput = page.getByRole('spinbutton', { name: 'Building Width (m)' });
  await expect(widthInput).not.toHaveAttribute('min');
  await expect(widthInput).not.toHaveAttribute('max');
  await expect(widthInput).toHaveAttribute('step', '0.1');

  await sourcePicker.selectOption('example:v04_flange');
  await waitForReady(page);

  const radiusInput = page.getByRole('spinbutton', { name: 'Bolt Hole Radius' });
  await expect(radiusInput).toHaveAttribute('min', '1');
  await expect(radiusInput).toHaveAttribute('max', '6');
  await expect(radiusInput).toHaveAttribute('step', '0.5');

  await radiusInput.fill('3.7');
  await expect(radiusInput).toHaveValue('3.7');
  await expect(radiusInput).toHaveAttribute('aria-invalid', 'false');

  await expect(radiusInput).toHaveValue('3.7');

  await radiusInput.fill('');
  await expect(radiusInput).toHaveAttribute('aria-invalid', 'true');
  await expect(radiusInput).toHaveAttribute('aria-describedby', /-error$/);
  await expect(radiusInput.locator('../..').getByRole('alert')).toHaveText('Enter a value.');
  await expect(radiusInput).toHaveValue('');
});

test('resets parameter drafts to the active profile and keeps the panel controls accessible', async ({ page }) => {
  await openPlayground(page);

  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await editor.fill(`version: "0.5"
parameters:
  width: { default: 10, min: 1, max: 20, step: 1 }
profiles:
  wide:
    width: 15
objects:
  box:
    type: rect
    size: [width, width]`);
  await waitForReady(page);

  await page.getByRole('button', { name: 'Parameter Profiles' }).click();
  await page.getByRole('button', { name: 'wide', exact: true }).click();

  const widthInput = page.getByRole('spinbutton', { name: 'width' });
  await expect(widthInput).toHaveValue('15');
  const reset = page.getByRole('button', { name: 'Reset parameters' });
  await expect(reset).toBeDisabled();

  await widthInput.fill('');
  await expect(widthInput).toHaveAttribute('aria-invalid', 'true');
  await expect(reset).toBeEnabled();
  await reset.click();
  await expect(widthInput).toHaveValue('15');
  await expect(widthInput).toHaveAttribute('aria-invalid', 'false');
  await expect(reset).toBeDisabled();

  await page.getByRole('button', { name: 'Default', exact: true }).click();
  await widthInput.fill('12');
  await expect(reset).toBeEnabled();
  await reset.click();
  await expect(widthInput).toHaveValue('10');
  await expect(reset).toBeDisabled();
});

test('keeps the declared length unit through edits, profiles and reset', async ({ page }) => {
  await openPlayground(page);
  await page.getByRole('textbox', { name: 'RelGeo DSL source editor' }).fill(`version: 0.5
scene: { unit: mm }
parameters:
  wall: { type: length, default: 0.15m, min: 10mm, max: 30cm, step: 5mm }
profiles:
  thick: { wall: 200mm }
objects:
  box: { type: rect, size: [wall, 100mm] }
`);
  await waitForReady(page);

  const input = page.getByRole('spinbutton', { name: 'wall', exact: true });
  await expect(input).toHaveValue('0.15');
  await expect(input).toHaveAttribute('min', '0.01');
  await expect(input).toHaveAttribute('max', '0.3');
  await expect(input).toHaveAttribute('step', '0.005');
  await expect(input.locator('..').getByText('m', { exact: true })).toBeVisible();
  await expect(input.locator('../..').locator('.param-value')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Values' }).click();
  const resolvedWall = page.locator('.inspector-value-card').filter({ hasText: 'wall' }).locator('.inspector-value-result');
  await expect(resolvedWall).toHaveText('150');
  await input.fill('0.2');
  await expect(input).toHaveAttribute('aria-invalid', 'false');
  await expect(resolvedWall).toHaveText('200');
  await input.fill('0.005');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(resolvedWall).toHaveText('200');

  await page.getByRole('button', { name: 'Parameter Profiles' }).click();
  await page.getByRole('button', { name: 'thick', exact: true }).click();
  await expect(input).toHaveValue('0.2');
  await input.fill('0.25');
  await expect(resolvedWall).toHaveText('250');
  await page.getByRole('button', { name: 'Reset parameters' }).click();
  await expect(input).toHaveValue('0.2');
  await expect(resolvedWall).toHaveText('200');
  await page.getByRole('button', { name: 'Default', exact: true }).click();
  await expect(input).toHaveValue('0.15');
  await expect(resolvedWall).toHaveText('150');
});

test('keeps read-only source unchanged and gives Escape two stages', async ({ page }) => {
  await page.addInitScript(() => {
    window.__RELGeoPlaygroundTestHooks = { bootstrapDelayMs: 5_000 };
  });
  await page.goto('./');

  const editor = page.getByRole('textbox', { name: 'RelGeo DSL source editor' });
  await expect(editor).toHaveAttribute('aria-readonly', 'true');
  const source = await editor.textContent();
  await editor.focus();
  await page.keyboard.press('Tab');
  await expect(editor).toHaveText(source ?? '');

  await waitForReady(page);
  await expect(editor).toHaveAttribute('aria-readonly', 'false');
  await editor.focus();
  await page.keyboard.press('Control+Space');
  const autocomplete = page.locator('.cm-tooltip-autocomplete');
  await expect(autocomplete).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(autocomplete).toBeHidden();
  await expect(editor).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('separator', { name: 'Resize editor and preview horizontally' })).toBeFocused();
});
