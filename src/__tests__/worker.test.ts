import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { processWorkerRequest } from '../worker';
import { EXAMPLES } from '../examples';

const validDoc = `version: 0.5
objects:
  panel:
    type: rect
    size: [120mm, 80mm]
`;

const invalidDoc = `version: 0.5
objects:
  broken:
    type: rect
    size: [missingWidth, 80mm]
`;

const constructionDoc = `version: 0.5
objects:
  buildLine:
    type: line
    from: [0, 0]
    to: [100, 0]
    meta:
      role: construction
`;

const targetOnlyAnnotationDoc = `version: 0.5
objects:
  hole:
    type: circle
    center: [50, 50]
    radius: 10
  note:
    type: annotation
    target: hole
    text: M6 clearance
`;

const scaledSheetDoc = `version: 0.5
objects:
  panel:
    type: rect
    size: [100, 50]
    place:
      topLeft: [100, 20]

views:
  front:
    target: panel
    scale: "1:2"

sheets:
  drawing1:
    size: A4
    views:
      - use: front
        place:
          topLeft: [20, 30]
`;

const titleBlockMetaDoc = `version: 0.5
meta:
  version: DOC-2026.07
  date: "2026-07-13"

objects:
  panel:
    type: rect
    size: [100, 50]

views:
  front:
    target: panel
    scale: 1

sheets:
  drawing1:
    size: A4
    meta:
      title: Assembly Sheet
      sheetSize: A4 Landscape
    views:
      - use: front
        place:
          topLeft: [20, 30]
  drawing2:
    size: A4
    meta:
      title: Detail Sheet
      version: DOC-DET-02
      date: "2026-07-14"
      sheetSize: A4 Landscape
    views:
      - use: front
        place:
          topLeft: [40, 45]
`;

const multilineTextDoc = `version: 0.5
objects:
  title:
    type: text
    at: [80, 40]
    anchor: center
    content: "Short\\nMuch longer line\\nMid"
    meta:
      fontSize: 12
      lineHeight: 1.2
`;

const previewStrokeDoc = `version: 0.5
scene:
  unit: m
  autoSize: true
  padding: 2

objects:
  frame:
    type: rect
    size: [10, 10]
    place:
      left: 0
      top: 0
    meta:
      stroke: "#111827"
`;

describe('playground worker contract', () => {
  it('previews offset and sweep results with their holes and dependencies', () => {
    const result = processWorkerRequest({ code: `version: 0.5
objects:
  room: { type: rect, size: [100, 80] }
  wall: { type: sweep, of: room, width: 4, side: center, result: { mode: single } }
  inset: { type: offset, of: room, distance: 5, side: inside }` });
    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.svgContent).toContain('fill-rule="evenodd"');
      expect(result.data.dependencyGraph).toBeDefined();
      expect(result.data.resolvedData.objects.wall.type).toBe('path');
    }
  });

  it('contains malformed host messages as typed errors instead of throwing', () => {
    const result = processWorkerRequest({
      documentId: null as unknown as string,
      version: -1,
      requestId: Number.NaN,
      code: null as unknown as string,
    });

    expect(result).toMatchObject({
      type: 'ERROR',
      code: 'INVALID_WORKER_REQUEST',
      readiness: 'invalid',
      recoveryState: 'invalid',
    });
  });

  it('echoes document identity and serializes the language-service analysis envelope', () => {
    const result = processWorkerRequest({
      documentId: 'local:contract-proof',
      version: 4,
      requestId: 12,
      code: invalidDoc,
      sourceRevision: 'sha256:contract-proof',
      provenance: [{ source: 'host', specVersion: '0.5', revision: 'playground-test' }],
      overrides: {},
      hiddenRoles: [],
    });

    expect(result).toMatchObject({
      documentId: 'local:contract-proof',
      version: 4,
      requestId: 12,
      type: 'ERROR',
    });
    expect(result.analysis).toMatchObject({
      protocolVersion: '0.2',
      resultKind: 'analysis',
      specVersion: '0.5',
      documentId: 'local:contract-proof',
      version: 4,
      requestId: '12',
      positionEncoding: 'utf-16',
      sourceRevision: 'sha256:contract-proof',
      provenance: [{ source: 'host', specVersion: '0.5', revision: 'playground-test' }],
      readiness: 'invalid',
      recoveryState: 'invalid',
      provenance: [{ source: 'host', specVersion: '0.5', revision: 'playground-test' }],
    });
    expect(result.analysis.diagnostics[0]?.range).toEqual(expect.objectContaining({
      start: expect.objectContaining({ line: expect.any(Number), character: expect.any(Number) }),
      end: expect.objectContaining({ line: expect.any(Number), character: expect.any(Number) }),
    }));

    const roundTrip = JSON.parse(JSON.stringify(result));
    expect(roundTrip.analysis).toMatchObject({
      documentId: 'local:contract-proof',
      version: 4,
      requestId: '12',
      positionEncoding: 'utf-16',
      sourceRevision: 'sha256:contract-proof',
      provenance: [{ source: 'host', specVersion: '0.5', revision: 'playground-test' }],
    });
  });

  it('propagates a same-document invalid-to-recovered analysis sequence', () => {
    const invalid = processWorkerRequest({
      documentId: 'local:recovery-proof',
      version: 1,
      requestId: 1,
      code: invalidDoc,
      overrides: {},
      hiddenRoles: [],
    });
    const recovered = processWorkerRequest({
      documentId: 'local:recovery-proof',
      version: 2,
      requestId: 2,
      code: validDoc,
      overrides: {},
      hiddenRoles: [],
      previousRecoveryState: invalid.recoveryState,
      previousAnalysis: invalid.analysis,
    });

    expect(recovered.type).toBe('SUCCESS');
    expect(recovered.analysis.readiness).toBe('structurally-valid');
    expect(recovered.analysis.recoveryState).toBe('recovered');
    expect(recovered.recoveryState).toBe('recovered');
  });

  it('returns SUCCESS for valid input', () => {
    const result = processWorkerRequest({
      code: validDoc,
      overrides: {},
      hiddenRoles: [],
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.readiness).toBe('resolve-ready');
      expect(result.recoveryState).toBe('stable');
      expect(result.data.doc.objects.panel).toBeDefined();
      expect(result.data.resolvedData.objects.panel).toBeDefined();
      expect(result.data.svgContent).toContain('<svg');
    }
  });

  it('processes the split example through the playground worker', () => {
    const result = processWorkerRequest({
      code: EXAMPLES.split.code,
      overrides: {},
      hiddenRoles: [],
    });

    if (result.type === 'ERROR') {
      throw new Error(result.error);
    }
    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.resolvedData.objects.split_outline).toBeDefined();
      expect(result.data.resolvedData.objects['split_outline[0]']).toBeDefined();
      expect(result.data.resolvedData.objects['split_outline[1]']).toBeDefined();
      expect(result.data.svgContent).toContain('first(split_outline)');
      expect(result.data.svgContent).toContain('last(split_outline)');
    }
  });

  it('previews all active v0.5 Boolean operations in the Playground worker', () => {
    const result = processWorkerRequest({
      code: EXAMPLES.boolean_csg.code,
      overrides: {},
      hiddenRoles: [],
    });

    if (result.type === 'ERROR') {
      throw new Error(result.error);
    }
    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      for (const id of ['shape_subtract', 'shape_union', 'shape_intersect', 'shape_xor']) {
        expect(result.data.resolvedData.objects[id]).toBeDefined();
        expect(result.data.svgContent).toContain(`id="${id}"`);
      }
      expect(result.data.doc.version).toBe(0.5);
    }
  });

  it('preserves explicit Boolean selection errors in the worker', () => {
    const code = JSON.stringify({
      version: 0.5,
      scene: { unit: 'mm' },
      objects: {
        left: { type: 'rect', size: [10, 10], place: { topLeft: [0, 0] } },
        right: { type: 'rect', size: [10, 10], place: { topLeft: [20, 0] } },
        empty: { type: 'boolean', operation: 'intersect', shapes: ['left', 'right'], result: { mode: 'single' } },
      },
    });
    const result = processWorkerRequest({ code });
    expect(result.type).toBe('ERROR');
    if (result.type === 'ERROR') {
      expect(result.code).toBe('BOOLEAN_EMPTY_RESULT');
      expect(result.path).toBe('objects.empty');
    }
  });

  // Workspace fixtures are tested only when the workspace gate supplies a coherent graph.
  const matrixPath = fileURLToPath(new URL('../../../fixtures/boolean-matrix/cases.json', import.meta.url));
  it.skipIf(process.env.RELGEO_WORKSPACE_FIXTURES !== '1')('projects shared Boolean diagnostics through the worker', () => {
    const matrix = JSON.parse(readFileSync(matrixPath, 'utf8')) as {
      unit: string;
      validation: { operation: string; id: string; relation: string; result: unknown; code: string; field: string; phase: string }[];
    };
    for (const item of matrix.validation) {
      const toolX = item.relation === 'identical' ? 0 : item.relation === 'disjoint' ? 30 : 5;
      const operands = item.operation === 'subtract'
        ? { base: 'base', tools: ['tool'] }
        : { shapes: ['base', 'tool'] };
      const code = JSON.stringify({
        version: 0.5,
        scene: { unit: matrix.unit },
        objects: {
          base: { type: 'rect', size: [10, 10], place: { center: [0, 0] } },
          tool: { type: 'rect', size: [10, 10], place: { center: [toolX, 0] } },
          result: { type: 'boolean', operation: item.operation, ...operands, result: item.result },
        },
      });
      const result = processWorkerRequest({ code });
      const label = `${item.operation}.${item.id}`;
      expect(result.type, label).toBe('ERROR');
      if (result.type === 'ERROR') {
        expect(result.code, label).toBe(item.code);
        // The worker parses strictly before resolution, so structural errors
        // detected in validation of a raw document are reported by the parser.
        expect(result.phase, label).toBe(item.phase === 'validate' ? 'parse' : item.phase);
        expect(result.path, label).toBe(`objects.result${item.field ? `.${item.field}` : ''}`);
      }
    }
  });

  const manifestUrl = new URL('../../../fixtures/manifest.json', import.meta.url);
  it.skipIf(process.env.RELGEO_WORKSPACE_FIXTURES !== '1')('preserves canonical Boolean runtime diagnostics through the worker', () => {
    const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8')) as {
      fixtures: { id: string; path: string; status: string; expectedResolutionError?: string;
        expectedResolutionErrorPath?: string; expectedResolutionErrorPhase?: string }[];
    };
    const fixtures = manifest.fixtures.filter((item) => item.status === 'runtime-error' && item.id.includes('boolean'));
    expect(fixtures.length).toBeGreaterThan(0);
    for (const fixture of fixtures) {
      const code = readFileSync(new URL(fixture.path, manifestUrl), 'utf8');
      const result = processWorkerRequest({ code });
      expect(result.type, fixture.id).toBe('ERROR');
      if (result.type === 'ERROR') {
        expect(result.code, fixture.id).toBe(fixture.expectedResolutionError);
        expect(result.path, fixture.id).toBe(fixture.expectedResolutionErrorPath);
        expect(result.phase, fixture.id).toBe(fixture.expectedResolutionErrorPhase ?? 'resolve');
      }
    }
  });

  it('returns ERROR for invalid input', () => {
    const result = processWorkerRequest({
      code: invalidDoc,
      overrides: {},
      hiddenRoles: [],
    });

    expect(result.type).toBe('ERROR');
    if (result.type === 'ERROR') {
      expect(result.readiness).toBe('invalid');
      expect(result.recoveryState).toBe('invalid');
      expect(result.error.length).toBeGreaterThan(0);
    }
  });

  it('returns partial readiness for an empty document', () => {
    const result = processWorkerRequest({
      code: '',
      overrides: {},
      hiddenRoles: [],
    });

    expect(result.type).toBe('ERROR');
    if (result.type === 'ERROR') {
      expect(result.readiness).toBe('partial');
      expect(result.recoveryState).toBe('partial');
    }
  });

  it('marks a successful render as recovered after an invalid or partial response', () => {
    const result = processWorkerRequest({
      code: validDoc,
      overrides: {},
      hiddenRoles: [],
      previousRecoveryState: 'partial',
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.readiness).toBe('resolve-ready');
      expect(result.recoveryState).toBe('recovered');
    }
  });

  it('hides construction by default when hiddenRoles is not provided', () => {
    const result = processWorkerRequest({
      code: constructionDoc,
      overrides: {},
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.svgContent).not.toContain('role-construction');
      expect(result.data.svgContent).not.toContain('id="buildLine"');
    }
  });

  it('allows construction to be shown when hiddenRoles is explicitly empty', () => {
    const result = processWorkerRequest({
      code: constructionDoc,
      overrides: {},
      hiddenRoles: [],
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.svgContent).toContain('role-construction');
      expect(result.data.svgContent).toContain('id="buildLine"');
    }
  });

  it('renders target-only annotation with fallback placement in playground worker output', () => {
    const result = processWorkerRequest({
      code: targetOnlyAnnotationDoc,
      overrides: {},
      hiddenRoles: [],
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.svgContent).toContain('dominant-baseline="hanging"');
      expect(result.data.svgContent).toContain('M6 clearance');
      expect(result.data.svgContent).toContain('<text x="');
    }
  });

  it('uses resolved view bbox framing for scaled sheet rendering in playground worker output', () => {
    const result = processWorkerRequest({
      code: scaledSheetDoc,
      overrides: {},
      selectedSheetId: 'drawing1',
      hiddenRoles: [],
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.svgContent).toContain(
        'transform="translate(20, 30) scale(0.5) translate(-100, -20)"'
      );
    }
  });

  it('renders sheet title block metadata and supports multiple sheets in playground worker output', () => {
    const firstSheet = processWorkerRequest({
      code: titleBlockMetaDoc,
      overrides: {},
      selectedSheetId: 'drawing1',
      hiddenRoles: [],
    });

    expect(firstSheet.type).toBe('SUCCESS');
    if (firstSheet.type === 'SUCCESS') {
      expect(firstSheet.data.svgContent).toContain('SHEET: Assembly Sheet');
      expect(firstSheet.data.svgContent).toContain('RELGEO: v0.5');
      expect(firstSheet.data.svgContent).toContain('DATE: 2026-07-13');
      expect(firstSheet.data.svgContent).toContain('DOC VER: DOC-2026.07');
      expect(firstSheet.data.svgContent).toContain('SIZE: A4 Landscape');
    }

    const secondSheet = processWorkerRequest({
      code: titleBlockMetaDoc,
      overrides: {},
      selectedSheetId: 'drawing2',
      hiddenRoles: [],
    });

    expect(secondSheet.type).toBe('SUCCESS');
    if (secondSheet.type === 'SUCCESS') {
      expect(secondSheet.data.svgContent).toContain('SHEET: Detail Sheet');
      expect(secondSheet.data.svgContent).toContain('RELGEO: v0.5');
      expect(secondSheet.data.svgContent).toContain('DATE: 2026-07-14');
      expect(secondSheet.data.svgContent).toContain('DOC VER: DOC-DET-02');
      expect(secondSheet.data.svgContent).toContain('SIZE: A4 Landscape');
      expect(secondSheet.data.svgContent).toContain('transform="translate(40, 45) scale(1) translate(0, 0)"');
    }
  });

  it('measures multiline text by longest line in playground worker resolution', () => {
    const result = processWorkerRequest({
      code: multilineTextDoc,
      overrides: {},
      hiddenRoles: [],
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      const title = result.data.resolvedData.objects.title as {
        x: number;
        y: number;
        width: number;
        height: number;
      };

      expect(title.width).toBeGreaterThan(100);
      expect(title.height).toBeCloseTo(43.2, 6);
      expect(title.x).toBeCloseTo(80 - title.width / 2, 6);
      expect(title.y).toBeCloseTo(40 - title.height / 2, 6);
    }
  });

  it('supports active v0.5 docs with metaPresets and repeat.along in playground worker output', () => {
    const v05Doc = `version: 0.5
metaPresets:
  finalStroke:
    role: final
    stroke: "#111827"
    strokeWidth: 1.2
  guideStroke:
    role: guide
    stroke: "#94a3b8"
    dash: "4 2"

objects:
  guide:
    type: path
    points:
      - [0, 0]
      - [40, 0]
      - [80, 20]
    metaPreset: guideStroke

  marks:
    type: repeat
    along:
      target: guide
      count: 3
      spacing: uniform-length
    item:
      type: circle
      radius: 2
      center: item.point
      meta:
        intent: inspection-mark
        inherit: finalStroke
`;

    const result = processWorkerRequest({
      code: v05Doc,
      overrides: {},
      hiddenRoles: [],
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.doc.metaPresets?.finalStroke).toBeDefined();
      expect(result.data.resolvedData.objects['marks[1]']).toBeDefined();
      expect(result.data.svgContent).toContain('<svg');
    }
  });

  it('propagates nested metadata inheritance and the styles alias through worker resolution', () => {
    const result = processWorkerRequest({
      code: `version: 0.5
styles:
  baseGuide:
    role: guide
    stroke: "#334155"
    strokeWidth: 1
  dashedGuide:
    inherit: baseGuide
    dash: "4 2"
metaPresets:
  inspectionGuide:
    inherit: dashedGuide
    opacity: 0.7
objects:
  canonical:
    type: line
    from: [0, 0]
    to: [40, 0]
    metaPreset: inspectionGuide
    meta:
      strokeWidth: 2
  alias:
    type: line
    from: [0, 10]
    to: [40, 10]
    style: dashedGuide
`,
      overrides: {},
      hiddenRoles: [],
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.resolvedData.objects.canonical.meta).toMatchObject({
        role: 'guide',
        stroke: '#334155',
        strokeWidth: 2,
        dash: '4 2',
        opacity: 0.7,
      });
      expect(result.data.resolvedData.objects.alias.meta).toMatchObject({
        role: 'guide',
        stroke: '#334155',
        strokeWidth: 1,
        dash: '4 2',
      });
    }
  });

  it('allows model preview worker output to disable non-scaling stroke for manual preview line handling', () => {
    const result = processWorkerRequest({
      code: previewStrokeDoc,
      overrides: {},
      hiddenRoles: [],
      nonScalingStroke: false,
    });

    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.svgContent).toContain('data-preview-stroke="visible"');
      expect(result.data.svgContent).not.toContain('vector-effect="non-scaling-stroke"');
    }
  });

  it('resolves the onboarding path_join example through the playground worker', () => {
    const result = processWorkerRequest({
      code: EXAMPLES.path_join.code,
      overrides: {},
      hiddenRoles: [],
    });

    if (result.type === 'ERROR') {
      throw new Error(result.error);
    }
    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.resolvedData.objects.outline).toBeDefined();
      expect(result.data.resolvedData.objects.panel).toBeDefined();
      expect(result.data.resolvedData.values.outlineLength).toBeGreaterThan(0);
      expect(result.data.resolvedData.values.panelArea).toBeGreaterThan(0);
      expect(result.data.svgContent).toContain('Path Join + Reverse + closeWith');
    }
  });

  it('resolves the joined bracket detail example through the playground worker', () => {
    const result = processWorkerRequest({
      code: EXAMPLES.v05_joined_bracket_detail.code,
      overrides: {},
      hiddenRoles: [],
    });

    if (result.type === 'ERROR') {
      throw new Error(result.error);
    }
    expect(result.type).toBe('SUCCESS');
    if (result.type === 'SUCCESS') {
      expect(result.data.resolvedData.objects.profile).toBeDefined();
      expect(result.data.resolvedData.objects.center_hole).toBeDefined();
      expect(result.data.resolvedData.values.profileLength).toBeGreaterThan(0);
      expect(result.data.resolvedData.values.profileArea).toBeGreaterThan(0);
      expect(result.data.svgContent).toContain('Joined Bracket Detail');
      expect(result.data.svgContent).toContain('Main fastener hole');
    }
  });
});
