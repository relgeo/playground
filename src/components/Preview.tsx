import { useCallback, useMemo, useRef, useEffect, useLayoutEffect, useState, type PointerEventHandler, type WheelEventHandler } from 'react';
import { applyTransformPipeline, getObjectBoundingBox, calculateBoundingBox } from '@relgeo/core';
import type { ConstraintViolation, RelGeoError, ResolvedScene, ResolvedObject, ResolvedPath, ResolvedPolygon, ResolvedDimension, ResolvedAnnotation, ResolvedTransform } from '@relgeo/core';
import type { DragState, OverlayConfig, PreviewLineMode } from '../types';
import type { PlaygroundMode } from '../display-policy';
import { ICONS } from './Icons';
import {
  getPreviewStageHint,
  getPreviewToolbarAriaLabel,
  getPreviewToolbarHint,
  getPreviewToolbarLabel,
  getPreviewToolbarMode,
} from '../preview-toolbar';
import {
  computePreviewScreenScale,
  computeFitZoomPercent,
  formatPreviewFrameCssLength,
  getPreviewFrameCssSize,
  getPreviewFrameSize,
  getPreviewPresentationGeometry,
  getPreviewDimensionOffset,
  getPreviewSceneForView,
} from '../preview-geometry';
import { computePinchPan, computePinchZoom, getPointerCenter, getPointerDistance, type PointerPosition } from '../preview-gestures';

interface PreviewProps {
  svgContent: string;
  zoom: number;
  setZoom: (zoom: number) => void;
  pan: { x: number; y: number };
  setPan: (pan: { x: number; y: number }) => void;
  onExport: () => void;
  exampleName: string;
  objectCount: number;
  valueCount: number;
  unit: string;
  error: string | null;
  errorPath: string | null;
  errorHint?: string | null;
  fullError?: RelGeoError | null;
  onJumpToObject?: (objectId: string) => void;
  onJumpToPath?: (path: string) => void;
  isShowingFallback?: boolean;
  onRestoreLastSuccessful?: () => void;
  onReset?: () => void;
  violations?: ConstraintViolation[];
  dragState: DragState;
  setDragState: (state: DragState) => void;
  resolvedData?: ResolvedScene;
  showDimensions: boolean;
  setShowDimensions: (val: boolean) => void;
  showAnnotations: boolean;
  setShowAnnotations: (val: boolean) => void;
  showAnchors: boolean;
  setShowAnchors: (val: boolean) => void;
  showLabels: boolean;
  setShowLabels: (val: boolean) => void;
  showBoundingBox: boolean;
  setShowBoundingBox: (val: boolean) => void;
  overlay: OverlayConfig;
  setOverlay: (updater: (current: OverlayConfig) => OverlayConfig) => void;
  isPrintMode: boolean;
  previewLineMode: PreviewLineMode;
  setPreviewLineMode: (mode: PreviewLineMode) => void;
  geometryStrokeWidth: number;
  helperStrokeWidth: number;
  hiddenRoles?: Set<string>;
  fitAllTrigger: number;
  selectedSheetId: string | null;
  selectedViewId?: string | null;
  showGrid?: boolean;
  markerSize?: number;
  pointSize?: number;
  nonObjectTextSize?: number;
  visualMode?: PlaygroundMode;
  lineworkColor?: string;
  selectedObjectId?: string | null;
  relatedObjectIds?: string[];
  onSelectObject?: (objectId: string | null) => void;
}

export function Preview({
  svgContent,
  zoom,
  setZoom,
  pan,
  setPan,
  error,
  errorPath,
  errorHint,
  fullError,
  onJumpToObject,
  onJumpToPath,
  isShowingFallback = false,
  onRestoreLastSuccessful,
  onReset,
  dragState,
  setDragState,
  resolvedData,
  showDimensions,
  setShowDimensions,
  showAnnotations,
  setShowAnnotations,
  showAnchors,
  setShowAnchors,
  showLabels,
  setShowLabels,
  showBoundingBox,
  setShowBoundingBox,
  overlay,
  setOverlay,
  isPrintMode,
  previewLineMode,
  setPreviewLineMode,
  geometryStrokeWidth,
  helperStrokeWidth,
  hiddenRoles,
  fitAllTrigger,
  selectedSheetId,
  selectedViewId,
  showGrid = true,
  markerSize = 5,
  pointSize = 8,
  nonObjectTextSize = 12,
  visualMode = 'RenderedView',
  lineworkColor = 'var(--ink)',
  selectedObjectId = null,
  relatedObjectIds = [],
  onSelectObject,
}: PreviewProps) {
  const presentationData = useMemo(
    () => getPreviewSceneForView(resolvedData, selectedSheetId ? null : selectedViewId),
    [resolvedData, selectedSheetId, selectedViewId],
  );
  const stageRef = useRef<HTMLDivElement>(null);
  const activePointersRef = useRef(new Map<number, PointerPosition>());
  const pinchStateRef = useRef<{
    distance: number;
    zoom: number;
    center: PointerPosition;
    pan: { x: number; y: number };
    stageOrigin: PointerPosition;
  } | null>(null);
  const toolbarMode = getPreviewToolbarMode(isPrintMode);
  const previewLabel = getPreviewToolbarLabel(toolbarMode);
  const previewToolbarAriaLabel = getPreviewToolbarAriaLabel(toolbarMode);
  const previewHint = getPreviewToolbarHint(toolbarMode, selectedSheetId);
  const previewStageHint = getPreviewStageHint(toolbarMode);
  
  // State to track hovered anchor/object
  const [hoveredAnchor, setHoveredAnchor] = useState<{ objectId: string; name: string; x: number; y: number } | null>(null);

  const setZoomClamped = (nextZoom: number) => {
    const clamped = Math.min(10000, Math.max(0.01, Math.round(nextZoom * 100) / 100));
    setZoom(clamped);
  };

  const handleWheelZoom: WheelEventHandler<HTMLDivElement> = (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setZoomClamped(zoom + (event.deltaY < 0 ? 10 : -10));
  };

  const handlePointerDown: PointerEventHandler<HTMLDivElement> = (event) => {
    // Prevent dragging if clicking overlay elements
    const target = event.target as SVGElement;
    if (target.closest('.overlay-interactive, .overlay-hover')) return;

    if (!svgContent) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointersRef.current.size >= 2) {
      const [first, second] = Array.from(activePointersRef.current.values());
      const stageRect = event.currentTarget.getBoundingClientRect();
      pinchStateRef.current = {
        distance: getPointerDistance(first, second),
        zoom,
        center: getPointerCenter(first, second),
        pan: {
          x: event.currentTarget.scrollLeft,
          y: event.currentTarget.scrollTop,
        },
        stageOrigin: {
          x: stageRect.left,
          y: stageRect.top,
        },
      };
      setDragState(null);
      return;
    }

    setDragState({
      startX: event.clientX,
      startY: event.clientY,
      originX: pan.x,
      originY: pan.y,
    });
  };

  const handlePointerMove: PointerEventHandler<HTMLDivElement> = (event) => {
    if (!activePointersRef.current.has(event.pointerId)) return;
    activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointersRef.current.size >= 2 && pinchStateRef.current) {
      const [first, second] = Array.from(activePointersRef.current.values());
      const distance = getPointerDistance(first, second);
      const currentCenter = getPointerCenter(first, second);
      const nextZoom = computePinchZoom(
        pinchStateRef.current.zoom,
        pinchStateRef.current.distance,
        distance,
      );
      setZoomClamped(nextZoom);
      const stageRect = event.currentTarget.getBoundingClientRect();
      setPan(computePinchPan(
        pinchStateRef.current.pan,
        pinchStateRef.current.center,
        currentCenter,
        pinchStateRef.current.zoom,
        nextZoom,
        {
          x: stageRect.left,
          y: stageRect.top,
        },
      ));
      return;
    }

    if (!dragState) return;
    setPan({
      x: dragState.originX - (event.clientX - dragState.startX),
      y: dragState.originY - (event.clientY - dragState.startY),
    });
  };

  const handlePointerUp: PointerEventHandler<HTMLDivElement> = (event) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    activePointersRef.current.delete(event.pointerId);
    pinchStateRef.current = null;

    const remainingPointer = Array.from(activePointersRef.current.values())[0];
    if (remainingPointer) {
      const stage = stageRef.current;
      setDragState({
        startX: remainingPointer.x,
        startY: remainingPointer.y,
        originX: stage?.scrollLeft ?? pan.x,
        originY: stage?.scrollTop ?? pan.y,
      });
    } else {
      setDragState(null);
    }
  };

  useEffect(() => () => {
    activePointersRef.current.clear();
    pinchStateRef.current = null;
  }, []);

  // Sync pan with scroll
  useEffect(() => {
    if (stageRef.current) {
      stageRef.current.scrollLeft = pan.x;
      stageRef.current.scrollTop = pan.y;
    }
  }, [pan.x, pan.y]);

  useEffect(() => {
    if (isPrintMode || visualMode === 'RenderedView' || !stageRef.current || !resolvedData || !svgContent) return;

    const stage = stageRef.current;
    const strokeNodes = Array.from(
      stage.querySelectorAll<SVGElement>('.svg-inner-wrapper [data-preview-stroke="visible"]')
    );

    if (strokeNodes.length === 0) return;

    const logicalFrame = getPreviewFrameSize(presentationData, selectedSheetId, 'logical');
    const physicalFrame = getPreviewFrameSize(presentationData, selectedSheetId, 'physical');
    const screenScale = computePreviewScreenScale(logicalFrame, physicalFrame, 100);
    if (!screenScale) return;

    const sceneUnitToCssPxAt100 = screenScale.pxPerSceneUnit;
    const isHelperRole = (role: string | null) => (
      role === 'construction'
      || role === 'guide'
      || role === 'centerline'
      || role === 'hidden'
      || role === 'dimension'
      || role === 'annotation'
    );

    for (const node of strokeNodes) {
      const source = node.getAttribute('data-preview-stroke-source');
      const baseStrokeWidth = Number(node.getAttribute('data-preview-stroke-width') ?? '0');

      const role = node.getAttribute('data-role');
      const helperRole = isHelperRole(role);
      const configuredWidth = helperRole ? helperStrokeWidth : geometryStrokeWidth;
      let targetScreenPx = configuredWidth > 0 ? configuredWidth : 1;
      if (!helperRole && previewLineMode === 'physical-relative' && source === 'explicit' && baseStrokeWidth > 0) {
        targetScreenPx = baseStrokeWidth * sceneUnitToCssPxAt100;
      }

      node.style.strokeWidth = `${targetScreenPx}px`;
      node.style.vectorEffect = 'non-scaling-stroke';
    }
  }, [geometryStrokeWidth, helperStrokeWidth, isPrintMode, previewLineMode, presentationData, resolvedData, selectedSheetId, svgContent, visualMode, zoom]);

  useLayoutEffect(() => {
    if (isPrintMode || visualMode === 'RenderedView' || !stageRef.current || !svgContent) return;

    const stage = stageRef.current;
    let frame = 0;
    const syncScreenSpaceSize = () => {
      frame = 0;
      // data-role describes a semantic drawing role (final, guide, etc.); it
      // does not identify the geometry type. Resolve authored point ids from
      // the scene model so their configured display size also works when a
      // point uses a role such as `final` or `guide`.
      const pointObjectIds = new Set<string>();
      const collectPointIds = (objects: Record<string, ResolvedObject> | undefined) => {
        for (const [id, object] of Object.entries(objects ?? {})) {
          if (object.type === 'point') pointObjectIds.add(id);
        }
      };
      collectPointIds(resolvedData?.objects);
      for (const view of Object.values(resolvedData?.views ?? {})) {
        collectPointIds(view.objects);
      }

      const svg = stage.querySelector('.svg-inner-wrapper > svg');
      const authoredPointNodes = svg
        ? Array.from(svg.querySelectorAll<SVGGraphicsElement>('[id]')).filter((node) => pointObjectIds.has(node.id))
        : [];
      const screenSpaceElements = Array.from(new Set([
        ...authoredPointNodes,
        ...stage.querySelectorAll<SVGGraphicsElement>('[data-role="anchor-point"], [data-screen-space-size]'),
      ]));

      for (const screenSpaceElement of screenSpaceElements) {
        let wrapper = screenSpaceElement.parentElement as SVGGElement | null;
        if (!wrapper?.hasAttribute('data-screen-space-wrapper')) {
          const parent = screenSpaceElement.parentNode;
          if (!parent) continue;
          wrapper = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          wrapper.setAttribute('data-screen-space-wrapper', 'true');
          parent.insertBefore(wrapper, screenSpaceElement);
          wrapper.appendChild(screenSpaceElement);
        }

        // Clear the prior compensation before measuring the element's actual
        // transform from the scene/view and current viewport zoom.
        wrapper.removeAttribute('transform');
        const matrix = screenSpaceElement.getScreenCTM();
        if (!matrix) continue;
        let bounds: DOMRect;
        try {
          bounds = screenSpaceElement.getBBox();
        } catch {
          continue;
        }
        const screenBounds = screenSpaceElement.getBoundingClientRect();
        const isAnchorPoint = screenSpaceElement.getAttribute('data-role') === 'anchor-point';
        const isAuthoredPoint = !isAnchorPoint && pointObjectIds.has(screenSpaceElement.id);
        const currentPointSize = Math.max(screenBounds.width, screenBounds.height);
        const targetPointSize = isAnchorPoint ? markerSize : pointSize;
        const pointCompensation = (isAuthoredPoint || isAnchorPoint) && currentPointSize > 0
          ? targetPointSize / currentPointSize
          : null;
        const matrixScale = Math.hypot(matrix.a, matrix.b);
        // Project the local box through the element's full SVG matrix before
        // comparing it with its viewport box. Comparing the unrotated local
        // width/height directly to the rotated viewport bounds makes vertical
        // captions appear tiny because those axes have exchanged lengths.
        const projectedWidth = Math.abs(matrix.a) * bounds.width
          + Math.abs(matrix.c) * bounds.height;
        const projectedHeight = Math.abs(matrix.b) * bounds.width
          + Math.abs(matrix.d) * bounds.height;
        // getScreenCTM() omits CSS transforms applied by the HTML camera
        // wrapper in some browsers. The ratios below recover that additional
        // viewport scale after accounting for SVG rotation and transforms.
        const cameraScale = Math.max(
          projectedWidth > 0 ? screenBounds.width / projectedWidth : 0,
          projectedHeight > 0 ? screenBounds.height / projectedHeight : 0,
        );
        const screenScale = matrixScale * (cameraScale > 0 ? cameraScale : 1);
        if (!Number.isFinite(screenScale) || screenScale <= 0) continue;
        const compensationScale = pointCompensation ?? (1 / screenScale);
        const centerX = bounds.x + bounds.width / 2;
        const centerY = bounds.y + bounds.height / 2;
        wrapper.setAttribute(
          'transform',
          `translate(${centerX} ${centerY}) scale(${compensationScale}) translate(${-centerX} ${-centerY})`,
        );
      }
    };
    const scheduleSync = () => {
      if (!frame) frame = window.requestAnimationFrame(syncScreenSpaceSize);
    };

    syncScreenSpaceSize();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleSync);
    observer?.observe(stage);
    const svg = stage.querySelector('.svg-inner-wrapper > svg');
    if (svg) observer?.observe(svg);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [isPrintMode, lineworkColor, markerSize, nonObjectTextSize, pointSize, resolvedData, selectedSheetId, svgContent, visualMode, zoom]);

  useEffect(() => {
    if (!selectedObjectId || !stageRef.current || !svgContent) return;

    const stage = stageRef.current;
    let frame1 = 0;
    let frame2 = 0;

    const focusSelectedObject = () => {
      const overlayNodes = Array.from(
        stage.querySelectorAll<SVGGElement>('[data-overlay-object-id]')
      );
      const targetNode = overlayNodes.find(
        (node) => node.getAttribute('data-overlay-object-id') === selectedObjectId
      );
      if (!targetNode) return;

      const stageRect = stage.getBoundingClientRect();
      const targetRect = targetNode.getBoundingClientRect();
      if (targetRect.width === 0 && targetRect.height === 0) return;

      const targetCenterX = targetRect.left - stageRect.left + stage.scrollLeft + targetRect.width / 2;
      const targetCenterY = targetRect.top - stageRect.top + stage.scrollTop + targetRect.height / 2;

      const maxPanX = Math.max(0, stage.scrollWidth - stage.clientWidth);
      const maxPanY = Math.max(0, stage.scrollHeight - stage.clientHeight);
      const nextPanX = Math.min(maxPanX, Math.max(0, targetCenterX - stage.clientWidth / 2));
      const nextPanY = Math.min(maxPanY, Math.max(0, targetCenterY - stage.clientHeight / 2));

      if (Math.abs(nextPanX - stage.scrollLeft) > 2 || Math.abs(nextPanY - stage.scrollTop) > 2) {
        setPan({ x: nextPanX, y: nextPanY });
      }
    };

    frame1 = window.requestAnimationFrame(() => {
      frame2 = window.requestAnimationFrame(focusSelectedObject);
    });

    return () => {
      window.cancelAnimationFrame(frame1);
      window.cancelAnimationFrame(frame2);
    };
  }, [selectedObjectId, selectedSheetId, setPan, svgContent, zoom]);

  const fitPreviewToStage = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const viewport = stage.querySelector<HTMLElement>('.preview-viewport');
    const viewportStyles = viewport ? window.getComputedStyle(viewport) : null;
    const horizontalPadding = viewportStyles
      ? (Number.parseFloat(viewportStyles.paddingLeft) || 0) + (Number.parseFloat(viewportStyles.paddingRight) || 0)
      : 40;
    const verticalPadding = viewportStyles
      ? (Number.parseFloat(viewportStyles.paddingTop) || 0) + (Number.parseFloat(viewportStyles.paddingBottom) || 0)
      : 40;
    const containerWidth = stage.clientWidth - horizontalPadding;
    const containerHeight = stage.clientHeight - verticalPadding;
    // Both model preview and print-oriented preview fit against the physical
    // frame; their difference is in presentation policy, not geometry basis.
    const frame = getPreviewFrameSize(presentationData, selectedSheetId, 'physical');
    const fitZoom = computeFitZoomPercent(frame, containerWidth, containerHeight);

    if (fitZoom === null) return;

    setZoom(fitZoom);
    setPan({ x: 0, y: 0 });
    stage.scrollLeft = 0;
    stage.scrollTop = 0;
  }, [presentationData, selectedSheetId, setPan, setZoom]);

  // Handle explicit "fit all" requests from the toolbar and initial render.
  useEffect(() => {
    fitPreviewToStage();
  }, [fitAllTrigger, fitPreviewToStage, isPrintMode]);

  // Keep the camera usable when a split panel, sidebar, or handset viewport
  // changes the stage dimensions. ResizeObserver also covers drag-resizing a
  // panel, which a window resize listener alone would miss.
  useEffect(() => {
    const stage = stageRef.current;
    if (isPrintMode || !stage || !resolvedData || !svgContent || typeof ResizeObserver === 'undefined') return;

    let frame = 0;
    const observer = new ResizeObserver(() => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        fitPreviewToStage();
      });
    });

    observer.observe(stage);
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [fitPreviewToStage, isPrintMode, resolvedData, svgContent]);

  const getBoundingBox = (id: string, obj: ResolvedObject, parentMap?: Map<string, string>) => {
    if (!obj || !obj.type) return null;
    if (obj.type === 'dimension' || obj.type === 'annotation') return null;
    try {
      const bbox = getObjectBoundingBox(id, resolvedData!.objects, { ignoreRoles: hiddenRoles ? Array.from(hiddenRoles) : undefined }, parentMap);
      if (obj.type === 'point') {
        return { x: bbox.x - 2, y: bbox.y - 2, width: 4, height: 4 };
      }
      return bbox;
    } catch {
      return null;
    }
  };

  const getLabelPosition = (obj: ResolvedObject) => {
    if (!obj) return null;

    if (obj.type === 'point') {
      if (typeof obj.x !== 'number' || typeof obj.y !== 'number') return null;
      return { x: obj.x, y: obj.y };
    }
    if (obj.type === 'circle' || obj.type === 'rect' || obj.type === 'arc') {
      if (!obj.center || typeof obj.center.x !== 'number' || typeof obj.center.y !== 'number') return null;
      return { x: obj.center.x, y: obj.center.y };
    }
    if (obj.type === 'line') {
      if (!obj.start || !obj.end || typeof obj.start.x !== 'number' || typeof obj.start.y !== 'number' || typeof obj.end.x !== 'number' || typeof obj.end.y !== 'number') return null;
      return { x: (obj.start.x + obj.end.x) / 2, y: (obj.start.y + obj.end.y) / 2 };
    }
    if (obj.type === 'path' || obj.type === 'polygon') {
      if (obj.segments && obj.segments.length > 0 && obj.segments[0] && typeof obj.segments[0].x2 === 'number' && typeof obj.segments[0].y2 === 'number') {
        return { x: obj.segments[0].x2, y: obj.segments[0].y2 };
      }
    }
    return null;
  };

  const getAbsoluteLabelPosition = (id: string, obj: ResolvedObject, objectsMap: Record<string, ResolvedObject>, parentMap: Map<string, string>, gapSceneUnits: number, orientationSign: number) => {
    const localPos = getLabelPosition(obj);
    if (!localPos) return null;
    
    let currentId: string | undefined = id;
    const accumulated: ResolvedTransform = [];
    while (currentId) {
      const currentObj = objectsMap[currentId];
      if (currentObj && currentObj.transform && currentObj.transform.length > 0) {
        accumulated.push(...currentObj.transform);
      }
      currentId = parentMap.get(currentId);
    }
    
    const absolutePos = accumulated.length === 0
      ? localPos
      : applyTransformPipeline(localPos, accumulated);
    return { x: absolutePos.x, y: absolutePos.y - gapSceneUnits * orientationSign };
  };

  const getObjectAnchors = (obj: ResolvedObject): Record<string, { x: number, y: number }> => {
    const anchors: Record<string, { x: number, y: number }> = {};
    if (obj.type === "rect") {
      anchors["topLeft"] = { x: obj.x as number, y: obj.y as number };
      anchors["topRight"] = { x: (obj.x as number) + (obj.width as number), y: obj.y as number };
      anchors["bottomLeft"] = { x: obj.x as number, y: (obj.y as number) + (obj.height as number) };
      anchors["bottomRight"] = { x: (obj.x as number) + (obj.width as number), y: (obj.y as number) + (obj.height as number) };
      anchors["center"] = { x: (obj.x as number) + (obj.width as number) / 2, y: (obj.y as number) + (obj.height as number) / 2 };
    } else if (obj.type === "line") {
      anchors["start"] = { x: obj.x1 as number, y: obj.y1 as number };
      anchors["end"] = { x: obj.x2 as number, y: obj.y2 as number };
      anchors["center"] = { x: ((obj.x1 as number) + (obj.x2 as number)) / 2, y: ((obj.y1 as number) + (obj.y2 as number)) / 2 };
    } else if (obj.type === "circle" || obj.type === "arc") {
      if (typeof obj.cx === 'number' && typeof obj.cy === 'number') {
        anchors["center"] = { x: obj.cx, y: obj.cy };
      }
    } else if (obj.type === "point") {
      anchors["center"] = { x: obj.x as number, y: obj.y as number };
    }

    if (obj.anchors) {
      for (const [name, pos] of Object.entries(obj.anchors)) {
        if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
          anchors[name] = { x: pos.x, y: pos.y };
        }
      }
    }
    return anchors;
  };

  // Helper to render visual overlay SVG
  const renderOverlayLayer = () => {
    const rData = presentationData;
    if (!rData || !rData.bbox || !rData.objects) return null;

    if (isPrintMode || visualMode === 'RenderedView') return null;

    const presentation = getPreviewPresentationGeometry(rData);

    const logicalFrame = getPreviewFrameSize(rData, selectedSheetId, 'logical');
    const physicalFrame = getPreviewFrameSize(rData, selectedSheetId, 'physical');
    const screenScale = computePreviewScreenScale(logicalFrame, physicalFrame, zoom);
    if (!screenScale) return null;

    // Overlay primitives are authored in screen pixels and converted to scene
    // units. The presentation transform applies scene.scaleFactor afterward, so
    // include its inverse here to keep strokes and markers stable on screen.
    const sceneScaleFactor = Math.max(rData.scaleFactor ?? 1, 0.0001);
    const s = screenScale.sceneUnitsPerPx / sceneScaleFactor;
    const auxiliaryTextSizePx = nonObjectTextSize * (96 / 72);

    const parentMap = new Map<string, string>();
    if (rData.objects) {
      for (const [id, obj] of Object.entries(rData.objects)) {
        if (obj.children && Array.isArray(obj.children)) {
          for (const childId of obj.children) {
            parentMap.set(childId, id);
          }
        }
      }
    }

    const renderObjects = (objectsMap: Record<string, ResolvedObject>, groupTransform: string, presentationScale = sceneScaleFactor) => (
      <g transform={groupTransform}>
        {Object.entries(objectsMap).map(([id, obj]: [string, ResolvedObject]) => {
            const s = screenScale.sceneUnitsPerPx / presentationScale;
            if (obj.meta?.visible === false) return null;
            const isRelated = relatedObjectIds.includes(id);

            // Pass parentMap to getBoundingBox so it uses the world-space bounding box
            const bbox = getBoundingBox(id, obj, parentMap);
            // Convert the 5 CSS-pixel label gap back into pre-presentation scene
            // units. The outer presentation transform applies scene.scaleFactor,
            // so compensate for it here. Apply the gap after object transforms so
            // zoom, scene scale, and object scale don't change its screen spacing.
            const labelGapSceneUnits = ['point', 'line', 'path', 'polygon'].includes(obj.type)
              ? 5 * s
              : 0;
            const orientationSign = rData.orientation === 'y-up' ? -1 : 1;
            const labelPos = getAbsoluteLabelPosition(id, obj, objectsMap, parentMap, labelGapSceneUnits, orientationSign);

            return (
              <g key={id} data-overlay-object-id={id}>
                {/* Bounding box layer */}
                {overlay.showBoundingBoxes && bbox && (
                  <rect
                    x={bbox.x}
                    y={bbox.y}
                    width={bbox.width}
                    height={bbox.height}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth={0.75 * s}
                    strokeDasharray={`${2 * s},${2 * s}`}
                    opacity="0.6"
                  />
                )}

                {(selectedObjectId === id || isRelated) && bbox && (
                  <g className="overlay-passive">
                    <rect
                      x={bbox.x}
                      y={bbox.y}
                      width={bbox.width}
                      height={bbox.height}
                      fill="rgba(251, 191, 36, 0.08)"
                      stroke={selectedObjectId === id ? 'var(--brand)' : 'var(--accent)'}
                      strokeWidth={(selectedObjectId === id ? 1.4 : 0.85) * s}
                      strokeDasharray={selectedObjectId === id ? `${3 * s},${2 * s}` : `${1.5 * s},${2 * s}`}
                      opacity={selectedObjectId === id ? '0.95' : '0.62'}
                    />
                    {selectedObjectId === id && (
                      <circle
                        cx={bbox.x + bbox.width / 2}
                        cy={bbox.y + bbox.height / 2}
                        r={1.8 * s}
                        fill="var(--brand)"
                        opacity="0.95"
                      />
                    )}
                  </g>
                )}

                {/* Path Segment indices */}
                {overlay.showSegments && (obj.type === 'path' || obj.type === 'polygon') && (obj as ResolvedPath | ResolvedPolygon).segments && (
                  <g>
                    {((obj as ResolvedPath | ResolvedPolygon).segments || []).map((seg, idx) => {
                      const x1 = seg.x1;
                      const y1 = seg.y1;
                      const x2 = seg.x2;
                      const y2 = seg.y2;

                      if (typeof x1 !== 'number' || typeof y1 !== 'number' || typeof x2 !== 'number' || typeof y2 !== 'number') {
                        return null;
                      }

                      const midX = (x1 + x2) / 2;
                      const midY = (y1 + y2) / 2;
                      
                      return (
                        <g key={idx} transform={`translate(${midX}, ${midY}) scale(${s})`}>
                          <circle
                            cx={0}
                            cy={0}
                            r="7"
                            fill="var(--ink)"
                            data-screen-space-size="marker"
                          />
                          <g transform={rData.orientation === 'y-up' ? 'scale(1, -1)' : ''}>
                            <text
                              x={0}
                              y={1.2}
                              fontSize={auxiliaryTextSizePx}
                              fontFamily="var(--font-mono)"
                              fill="white"
                              fontWeight="bold"
                              textAnchor="middle"
                              data-screen-space-size="text"
                            >
                              {idx}
                            </text>
                          </g>
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* Anchors layer */}
                {overlay.showAnchors && (
                  <g>
                    {Object.entries(getObjectAnchors(obj)).map(([anchorName, anchorVal]) => {
                      if (!anchorVal || typeof anchorVal !== 'object') return null;
                      let { x, y } = anchorVal;
                      
                      let currentId: string | undefined = id;
                      const accumulated: ResolvedTransform = [];
                      while (currentId) {
                        const currentObj = objectsMap[currentId];
                        if (currentObj && currentObj.transform && currentObj.transform.length > 0) {
                          accumulated.push(...currentObj.transform);
                        }
                        currentId = parentMap.get(currentId);
                      }
                      
                      if (accumulated.length > 0) {
                        const worldPos = applyTransformPipeline({ x, y }, accumulated);
                        x = worldPos.x;
                        y = worldPos.y;
                      }

                      return (
                        <g
                          key={anchorName}
                          className="overlay-interactive overlay-anchor"
                          role="button"
                          tabIndex={0}
                          aria-label={`${anchorName} anchor point for ${id} at ${x.toFixed(1)}, ${y.toFixed(1)}`}
                          aria-pressed={selectedObjectId === id}
                          onPointerEnter={() => setHoveredAnchor({ objectId: id, name: anchorName, x, y })}
                          onPointerLeave={() => setHoveredAnchor(null)}
                          onFocus={() => setHoveredAnchor({ objectId: id, name: anchorName, x, y })}
                          onBlur={() => setHoveredAnchor(null)}
                          onClick={() => onSelectObject?.(id)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              onSelectObject?.(id);
                            }
                          }}
                          transform={`translate(${x}, ${y}) scale(${s})`}
                        >
                          {/* Crosshairs & Center target */}
                          <line x1={-markerSize * 0.5} y1={0} x2={markerSize * 0.5} y2={0} stroke="var(--brand)" strokeWidth={0.5} />
                          <line x1={0} y1={-markerSize * 0.5} x2={0} y2={markerSize * 0.5} stroke="var(--brand)" strokeWidth={0.5} />
                          <circle cx={0} cy={0} r={markerSize * 0.2} fill="white" stroke="var(--brand)" strokeWidth={0.4} />
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* Text labels layer */}
                {overlay.showLabels && labelPos && (
                  <g
                    transform={`translate(${labelPos.x}, ${labelPos.y})${rData.orientation === 'y-up' ? ' scale(1, -1)' : ''} scale(${s})`}
                    className="overlay-interactive"
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      onSelectObject?.(id);
                    }}
                  >
                    <text
                      x={0}
                      y={0}
                      fontSize={auxiliaryTextSizePx}
                      fontFamily="var(--font-mono)"
                      fill={visualMode === 'Linework' ? lineworkColor : 'var(--ink)'}
                      fontWeight="600"
                      textAnchor="middle"
                      data-screen-space-size="text"
                    >
                      {id}
                    </text>
                  </g>
                )}

                {/* Dimensions Overlay */}
                {showDimensions && obj.type === 'dimension' && (
                  <g className="overlay-passive">
                    {(() => {
                      const dim = obj as ResolvedDimension;
                      if (dim.kind === 'linear' && dim.from && dim.to) {
                        const from = dim.from;
                        const to = dim.to;
                        const offset = getPreviewDimensionOffset(dim.offset, presentationScale);
                        
                        const dx = to.x - from.x;
                        const dy = to.y - from.y;
                        const len = Math.sqrt(dx * dx + dy * dy) || 1;
                        const nx = -dy / len;
                        const ny = dx / len;
                        
                        const p1 = { x: from.x + nx * offset, y: from.y + ny * offset };
                        const p2 = { x: to.x + nx * offset, y: to.y + ny * offset };
                        
                        let angle = Math.atan2(dy, dx) * 180 / Math.PI;
                        if (rData.orientation === 'y-up') angle = -angle; // Flip text rotation for y-up
                        
                        const textRot = angle > 90 || angle < -90 ? angle + 180 : angle;
                        const textDY = angle > 90 || angle < -90 ? 2 * s : -1 * s;
                        
                        const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
                        
                        return (
                          <g stroke={visualMode === 'Linework' ? lineworkColor : 'var(--brand)'} fill={visualMode === 'Linework' ? lineworkColor : 'var(--brand)'} strokeWidth={helperStrokeWidth * s}>
                            <line x1={from.x} y1={from.y} x2={p1.x + nx * 2 * s} y2={p1.y + ny * 2 * s} strokeDasharray={`${s},${s}`} />
                            <line x1={to.x} y1={to.y} x2={p2.x + nx * 2 * s} y2={p2.y + ny * 2 * s} strokeDasharray={`${s},${s}`} />
                            <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} />
                            <circle cx={p1.x} cy={p1.y} r={0.8 * s} />
                            <circle cx={p2.x} cy={p2.y} r={0.8 * s} />
                            <g transform={`translate(${mid.x}, ${mid.y})${rData.orientation === 'y-up' ? ' scale(1, -1)' : ''} rotate(${textRot}) scale(${s})`}>
                              <text
                                x={0} y={textDY / s}
                                textAnchor="middle"
                                fontSize={auxiliaryTextSizePx}
                                fontFamily="var(--font-mono)"
                                fontWeight="600"
                                fill={visualMode === 'Linework' ? lineworkColor : 'var(--brand)'}
                                stroke="var(--panel-strong)"
                                strokeWidth="0.8"
                                paintOrder="stroke"
                                data-screen-space-size="text"
                              >
                                {dim.text}
                              </text>
                            </g>
                          </g>
                        );
                      } else if ((dim.kind === 'radius' || dim.kind === 'diameter') && dim.target && rData.objects[dim.target]) {
                        const targetObj = rData.objects[dim.target] as ResolvedObject & {
                          cx?: number;
                          cy?: number;
                          radius?: number;
                          r?: number;
                          center?: { x: number; y: number };
                        };
                        const cx = targetObj.cx ?? targetObj.center?.x ?? 0;
                        const cy = targetObj.cy ?? targetObj.center?.y ?? 0;
                        const r = targetObj.radius ?? targetObj.r ?? 20;

                        const angleRad = 45 * Math.PI / 180;
                        const ux = Math.cos(angleRad);
                        const uy = Math.sin(angleRad);
                        
                        const px = cx + r * ux;
                        const py = cy + r * uy;
                        const textX = px + 10 * ux;
                        const textY = py + 10 * uy;
                        const elbowX = textX + 15 * s;

                        return (
                          <g stroke={visualMode === 'Linework' ? lineworkColor : 'var(--brand)'} fill={visualMode === 'Linework' ? lineworkColor : 'var(--brand)'} strokeWidth={helperStrokeWidth * s}>
                            <line x1={dim.kind === 'radius' ? cx : cx - r * ux} y1={dim.kind === 'radius' ? cy : cy - r * uy} x2={px} y2={py} />
                            <circle cx={px} cy={py} r={0.8 * s} />
                            {dim.kind === 'diameter' && <circle cx={cx - r * ux} cy={cy - r * uy} r={0.8 * s} />}
                            <path d={`M ${px} ${py} L ${textX} ${textY} L ${elbowX} ${textY}`} fill="none" />
                            <g transform={`translate(${elbowX + 2*s}, ${textY})${rData.orientation === 'y-up' ? ' scale(1, -1)' : ''} scale(${s})`}>
                              <text x={0} y={0} textAnchor="start" alignmentBaseline="middle" fontSize={auxiliaryTextSizePx} fontFamily="var(--font-mono)" fontWeight="600" fill={visualMode === 'Linework' ? lineworkColor : 'var(--brand)'} stroke="var(--panel-strong)" strokeWidth="0.8" paintOrder="stroke" data-screen-space-size="text">{dim.text}</text>
                            </g>
                          </g>
                        );
                      }
                      return null;
                    })()}
                  </g>
                )}

                {/* Annotations Overlay */}
                {showAnnotations && obj.type === 'annotation' && (
                  <g className="overlay-passive">
                    {(() => {
                      const ann = obj as ResolvedAnnotation;
                      if (!ann.leader) return null;
                      
                      const { from, to } = ann.leader;
                      
                      return (
                        <g stroke={visualMode === 'Linework' ? lineworkColor : 'var(--accent)'} fill={visualMode === 'Linework' ? lineworkColor : 'var(--accent)'} strokeWidth={helperStrokeWidth * s}>
                          <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
                          <circle cx={from.x} cy={from.y} r={0.8 * s} />
                          <g transform={`translate(${to.x}, ${to.y})${rData.orientation === 'y-up' ? ' scale(1, -1)' : ''} scale(${s})`}>
                            <text
                              x={to.x > from.x ? 2 : -2}
                              y={0}
                              textAnchor={to.x > from.x ? "start" : "end"}
                              alignmentBaseline="middle"
                              fontSize={auxiliaryTextSizePx}
                              fontFamily="var(--font-sans)"
                              fontWeight="600"
                              fill={visualMode === 'Linework' ? lineworkColor : 'var(--accent)'}
                              stroke="var(--panel-strong)"
                              strokeWidth="0.8"
                              paintOrder="stroke"
                              data-screen-space-size="text"
                            >
                              {ann.text}
                            </text>
                          </g>
                        </g>
                      );
                    })()}
                  </g>
                )}
              </g>
            );
          })}

        {hoveredAnchor && (
          <g className="overlay-passive" transform={`translate(${hoveredAnchor.x}, ${hoveredAnchor.y})${rData.orientation === 'y-up' ? ' scale(1, -1)' : ''} scale(${s})`}>
            <rect x={4} y={-8} width={55} height={10} rx="1.5" fill="rgba(15, 23, 42, 0.95)" stroke="var(--brand)" strokeWidth="0.4" />
            <text x={6} y={-4.5} fontSize={auxiliaryTextSizePx} fontFamily="var(--font-mono)" fill="var(--brand-soft)" fontWeight="bold">{hoveredAnchor.objectId}.{hoveredAnchor.name}</text>
            <text x={6} y={-1} fontSize={auxiliaryTextSizePx * 0.75} fontFamily="var(--font-mono)" fill="white" opacity="0.9">({hoveredAnchor.x.toFixed(1)}, {hoveredAnchor.y.toFixed(1)})</text>
          </g>
        )}
      </g>
    );

    if (selectedSheetId && rData.sheets?.[selectedSheetId]) {
      const sheet = rData.sheets[selectedSheetId];
      return (
        <svg className="canvas-overlay" viewBox={`0 0 ${sheet.width} ${sheet.height}`}>
          {sheet.views.map((vPlacement, idx) => {
            const view = rData.views?.[vPlacement.use];
            if (!view) return null;
            const viewBbox = calculateBoundingBox(view.objects, new Map());
            const scale = view.scaleFactor ?? 1;
            const tform = `translate(${vPlacement.x}, ${vPlacement.y}) scale(${scale}) translate(${-viewBbox.x}, ${-viewBbox.y})`;
            return <g key={idx}>{renderObjects(view.objects, tform, Math.max(scale, 0.0001))}</g>;
          })}
        </svg>
      );
    }

    return (
      <svg className="canvas-overlay" viewBox={presentation.viewBox}>
        {renderObjects(rData.objects, presentation.transform)}
      </svg>
    );
  };

    const logicalPreviewFrame = presentationData && !selectedSheetId && presentationData.bbox
      ? getPreviewFrameSize(presentationData, selectedSheetId, 'logical')
      : null;
    const physicalPreviewFrame = presentationData && !selectedSheetId && presentationData.bbox
      ? getPreviewFrameSize(presentationData, selectedSheetId, 'physical')
      : null;
    const cssPreviewFrame = presentationData && !selectedSheetId && presentationData.bbox
      ? getPreviewFrameCssSize(presentationData, selectedSheetId)
      : null;
    const modelPreviewDisplayFrame = !isPrintMode && logicalPreviewFrame && physicalPreviewFrame
      ? {
          width: physicalPreviewFrame.width * (zoom / 100),
          height: physicalPreviewFrame.height * (zoom / 100),
        }
      : null;
    const fluidWidth: string | number = !isPrintMode
      ? (modelPreviewDisplayFrame ? `${modelPreviewDisplayFrame.width}px` : 'auto')
      : (resolvedData && cssPreviewFrame
        ? formatPreviewFrameCssLength(resolvedData, cssPreviewFrame.width)
        : 'auto');
    const fluidHeight: string | number = !isPrintMode
      ? (modelPreviewDisplayFrame ? `${modelPreviewDisplayFrame.height}px` : 'auto')
      : (resolvedData && cssPreviewFrame
        ? formatPreviewFrameCssLength(resolvedData, cssPreviewFrame.height)
        : 'auto');
    const modelPreviewSurfaceCss = !isPrintMode
      ? `
          .svg-wrapper .svg-inner-wrapper > svg {
            width: 100% !important;
            height: 100% !important;
          }
        `
      : '';

  return (
    <section className="canvas-panel preview-shell">
      {/* Dynamic Overlay Control Bar */}
      <div
        className={`overlay-toolbar preview-toolbar preview-toolbar-${toolbarMode}`}
        role="group"
        aria-label={previewToolbarAriaLabel}
        aria-describedby="preview-toolbar-hint"
        data-preview-mode={toolbarMode}
      >
        <div className="preview-toolbar-heading">
          <span className="preview-toolbar-label" id="preview-toolbar-label">
            {previewLabel}
          </span>
          <span className="preview-toolbar-hint" id="preview-toolbar-hint">
            {previewHint}
          </span>
        </div>
        {visualMode !== 'RenderedView' && (
        <div className="preview-overlay-groups" role="group" aria-label="Preview overlays and line mode">
          {toolbarMode === 'model' && (
            <>
              <div className="preview-toolset" role="group" aria-label="Model overlays">
              <button
                type="button"
                onClick={() => setOverlay(p => ({ ...p, showSegments: !p.showSegments }))}
                className={`preview-overlay-button ${overlay.showSegments ? 'active' : ''}`}
                title="Toggle Indices"
                aria-label="Toggle indices"
                aria-pressed={overlay.showSegments}
              >
                {ICONS.Indices}
              </button>
              <button
                type="button"
                onClick={() => setOverlay(p => ({ ...p, showAnchors: !p.showAnchors }))}
                className={`preview-overlay-button ${overlay.showAnchors ? 'active' : ''}`}
                title="Toggle anchor points"
                aria-label="Toggle anchor points"
                aria-pressed={overlay.showAnchors}
              >
                {ICONS.Anchors}
              </button>
              <button
                type="button"
                onClick={() => setOverlay(p => ({ ...p, showBoundingBoxes: !p.showBoundingBoxes }))}
                className={`preview-overlay-button ${overlay.showBoundingBoxes ? 'active' : ''}`}
                title="Toggle Bounds"
                aria-label="Toggle bounds"
                aria-pressed={overlay.showBoundingBoxes}
              >
                {ICONS.Bounds}
              </button>
              <button
                type="button"
                onClick={() => setOverlay(p => ({ ...p, showLabels: !p.showLabels }))}
                className={`preview-overlay-button ${overlay.showLabels ? 'active' : ''}`}
                title="Toggle Labels"
                aria-label="Toggle labels"
                aria-pressed={overlay.showLabels}
              >
                {ICONS.Labels}
              </button>
              </div>
              <div className="preview-toolset" role="group" aria-label="Line rendering">
              <button
                type="button"
                onClick={() => setPreviewLineMode('static')}
                className={`preview-line-mode-button ${previewLineMode === 'static' ? 'active' : ''}`}
                title="Static Screen Line Preview"
                aria-label="Static screen line preview"
                aria-pressed={previewLineMode === 'static'}
              >
                Static
              </button>
              <button
                type="button"
                onClick={() => setPreviewLineMode('physical-relative')}
                className={`preview-line-mode-button ${previewLineMode === 'physical-relative' ? 'active' : ''}`}
                title="Physical Relative Line Preview"
                aria-label="Physical relative line preview"
                aria-pressed={previewLineMode === 'physical-relative'}
              >
                Relative
              </button>
              </div>
            </>
          )}
          {toolbarMode === 'physical' && (
            <>
              <div className="preview-toolset" role="group" aria-label="Physical drawing overlays">
              <button
                type="button"
                onClick={() => setShowAnchors(!showAnchors)}
                className={`preview-overlay-button ${showAnchors ? 'active' : ''}`}
                title="Toggle anchor points"
                aria-label="Toggle anchor points"
                aria-pressed={showAnchors}
              >
                {ICONS.Anchors}
              </button>
              <button
                type="button"
                onClick={() => setShowBoundingBox(!showBoundingBox)}
                className={`preview-overlay-button ${showBoundingBox ? 'active' : ''}`}
                title="Toggle Bounds"
                aria-label="Toggle bounds"
                aria-pressed={showBoundingBox}
              >
                {ICONS.Bounds}
              </button>
              <button
                type="button"
                onClick={() => setShowLabels(!showLabels)}
                className={`preview-overlay-button ${showLabels ? 'active' : ''}`}
                title="Toggle Labels"
                aria-label="Toggle labels"
                aria-pressed={showLabels}
              >
                {ICONS.Labels}
              </button>
              <button
                type="button"
                onClick={() => setShowDimensions(!showDimensions)}
                className={`preview-overlay-button ${showDimensions ? 'active' : ''}`}
                title="Toggle Dimensions"
                aria-label="Toggle dimensions"
                aria-pressed={showDimensions}
              >
                {ICONS.Dimensions}
              </button>
              <button
                type="button"
                onClick={() => setShowAnnotations(!showAnnotations)}
                className={`preview-overlay-button ${showAnnotations ? 'active' : ''}`}
                title="Toggle Annotations"
                aria-label="Toggle annotations"
                aria-pressed={showAnnotations}
              >
                {ICONS.Annotations}
              </button>
              </div>
            </>
          )}
        </div>
        )}
      </div>

      <div
        ref={stageRef}
        className={`preview-stage ${dragState ? 'is-dragging' : ''}`}
        role="region"
        aria-labelledby="preview-stage-label"
        aria-describedby="preview-stage-hint"
        data-preview-mode={toolbarMode}
        onWheel={handleWheelZoom}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <span className="visually-hidden" id="preview-stage-label">
          {previewLabel} canvas
        </span>
        <span className="visually-hidden" id="preview-stage-hint">
          {previewStageHint}
        </span>
        <div className="preview-viewport">
          <div
            className="svg-wrapper-container"
            style={{
              zoom: isPrintMode ? zoom / 100 : 1,
            }}
          >
            {svgContent ? (
              <div
                className={`svg-wrapper is-fluid${showGrid && visualMode !== 'RenderedView' ? '' : ' grid-hidden'}${visualMode === 'RenderedView' ? ' rendered-view-paper' : ''}`}
                style={{
                  width: fluidWidth,
                  height: fluidHeight,
                }}
              >
                <div
                  className="svg-inner-wrapper"
                  dangerouslySetInnerHTML={{ __html: svgContent }}
                />
                {modelPreviewSurfaceCss && (
                  <style>
                    {modelPreviewSurfaceCss}
                  </style>
                )}
                {hiddenRoles && hiddenRoles.size > 0 && (
                  <style>
                    {Array.from(hiddenRoles).map(role => `.role-${role} { display: none !important; }`).join('\n')}
                  </style>
                )}
                {renderOverlayLayer()}
              </div>
            ) : (
              <div className="empty-state">
                <h3>Preview belum tersedia</h3>
                <p>Perbaiki DSL atau tambahkan objek untuk melihat hasil.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="error-banner" role="alert" aria-live="assertive">
          <div className="error-message-box">
            <div className="error-title">
              <strong>{fullError?.code || 'Error'}</strong>
              {fullError?.objectId && <span className="error-object-id">[{fullError.objectId}]</span>}
              {errorPath && <code className="error-path">{errorPath}</code>}
            </div>
            <p className="error-text">{error}</p>
            {errorHint && (
              <p className="error-text error-hint">
                {errorHint}
              </p>
            )}
            {fullError?.dependencyChain && (
              <div className="dependency-chain">
                <span className="chain-label">Chain:</span>
                <code>{fullError.dependencyChain.join(' → ')}</code>
              </div>
            )}
            {fullError?.objectId && onJumpToObject && (
              <button
                type="button"
                className="error-action"
                onClick={() => onJumpToObject(fullError.objectId!)}
              >
                Go to source definition
              </button>
            )}
            {!fullError?.objectId && errorPath && onJumpToPath && (
              <button
                type="button"
                className="error-action"
                onClick={() => onJumpToPath(errorPath)}
              >
                Go to error location
              </button>
            )}
            {isShowingFallback && onRestoreLastSuccessful && (
              <button
                type="button"
                className="error-action"
                onClick={onRestoreLastSuccessful}
              >
                Restore last successful draft
              </button>
            )}
            {!isShowingFallback && onReset && (
              <button
                type="button"
                className="error-action"
                onClick={onReset}
              >
                Reset to selected example
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
