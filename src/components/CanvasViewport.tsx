import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, Upload } from 'lucide-react';
import {
  bresenhamLine,
  brushOffsets,
  buildWandSelection,
  combineMasks,
  constrainShapeEndpoint,
  ellipseMask,
  ellipsePoints,
  expandTargetCoords,
  filterPixelPerfect,
  floodFillIndices,
  passesDither,
  polygonMask,
  rectPoints,
  snapLineEndpoint,
} from '../engine/algorithms';
import {
  bufferToCanvas,
  buildOnionSkinBuffer,
  cloneBuffer,
  compositeFrame,
  computeMaskBounds,
  createEmptyBuffer,
  translateBuffer,
} from '../engine/compositor';
import type { EditorStore } from '../store/useEditorStore';
import { celKey, type CanvasBgMode, type Point, type RGBA, type SelectionMask } from '../types/pixel';
import { adjustColorValue, blendOver, rgbaToHex } from '../utils/color';
import { TOOL_HINTS } from '../utils/constants';

export interface CanvasViewportHandle {
  fitToViewport: () => void;
}

interface CanvasViewportProps {
  store: EditorStore;
  spaceHeld: boolean;
}

interface StrokeState {
  mode: 'draw' | 'shape' | 'marquee' | 'move' | 'pan';
  button: number;
  isSecondary: boolean;
  startPx: Point;
  lastPx: Point;
  rawPath: Point[];
  beforeCel: Uint8ClampedArray | null;
  workingCel: Uint8ClampedArray;
  shadedSet: Set<number>;
  startPanX: number;
  startPanY: number;
  startClientX: number;
  startClientY: number;
  startSelection: SelectionMask | null;
}

const RULER_SIZE = 20;

function drawCheckerPattern(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  w: number,
  h: number,
  tile: number,
  mode: CanvasBgMode,
  solidColor: string,
) {
  if (mode === 'solid') {
    ctx.fillStyle = solidColor;
    ctx.fillRect(ox, oy, w, h);
    return;
  }
  const c1 = mode === 'light' ? '#e5e7eb' : mode === 'gray' ? '#525866' : '#252a36';
  const c2 = mode === 'light' ? '#cbd5e1' : mode === 'gray' ? '#636a7a' : '#2f3646';
  ctx.fillStyle = c1;
  ctx.fillRect(ox, oy, w, h);
  ctx.fillStyle = c2;
  const cols = Math.ceil(w / tile);
  const rows = Math.ceil(h / tile);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (((r + c) & 1) === 0) {
        ctx.fillRect(ox + c * tile, oy + r * tile, tile, tile);
      }
    }
  }
}

export const CanvasViewport = React.forwardRef<CanvasViewportHandle, CanvasViewportProps>(
  ({ store, spaceHeld }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [viewportSize, setViewportSize] = useState({ w: 800, h: 520 });
    const [hoverPx, setHoverPx] = useState<Point | null>(null);
    const [isPanning, setIsPanning] = useState(false);
    const [dragOver, setDragOver] = useState(false);
    const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
    const zoomMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
      if (!zoomMenuOpen) return;
      const close = (e: MouseEvent) => {
        if (zoomMenuRef.current && !zoomMenuRef.current.contains(e.target as Node)) {
          setZoomMenuOpen(false);
        }
      };
      window.addEventListener('mousedown', close);
      return () => window.removeEventListener('mousedown', close);
    }, [zoomMenuOpen]);

    const strokeRef = useRef<StrokeState | null>(null);
    const previewBufferRef = useRef<Uint8ClampedArray | null>(null);
    const marqueeRectRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
    const lassoPointsRef = useRef<Point[]>([]);
    const marchOffsetRef = useRef<number>(0);
    const refImgRef = useRef<HTMLImageElement | null>(null);

    // Touch pinch-zoom & multi-finger tap undo/redo tracking
    const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const pinchRef = useRef<{ dist: number; zoom: number; midX: number; midY: number; panX: number; panY: number } | null>(
      null,
    );
    const multiTouchRef = useRef<{
      maxPointers: number;
      startTime: number;
      maxMove: number;
      starts: Map<number, { x: number; y: number }>;
    } | null>(null);

    // Cache decoded HTMLImageElement for reference overlay
    useEffect(() => {
      if (!store.referenceOverlay) {
        refImgRef.current = null;
        return;
      }
      const img = new Image();
      img.onload = () => {
        refImgRef.current = img;
        drawViewport();
      };
      img.src = store.referenceOverlay.dataUrl;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [store.referenceOverlay?.dataUrl]);

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setViewportSize({ w: Math.floor(rect.width), h: Math.floor(rect.height) });
        }
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    const fitToViewport = useCallback(() => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const rulerOffset = store.view.showRulers ? RULER_SIZE : 0;
      const mult = store.view.tilePreview3x3 ? 3 : 1;
      const padX = rect.width < 520 ? 24 : 64;
      const padY = rect.height < 520 ? 24 : 64;
      const availW = Math.max(120, rect.width - rulerOffset - padX);
      const availH = Math.max(120, rect.height - rulerOffset - padY);
      const ideal = Math.floor(
        Math.min(availW / (store.project.width * mult), availH / (store.project.height * mult)),
      );
      const clamped = Math.max(1, Math.min(32, ideal));
      store.setView((v) => ({ ...v, zoom: clamped, panX: 0, panY: 0 }));
    }, [store]);

    useImperativeHandle(ref, () => ({ fitToViewport }), [fitToViewport]);

    const autoFitSizeRef = useRef<{ w: number; h: number } | null>(null);
    useEffect(() => {
      if (viewportSize.w <= 100 || viewportSize.h <= 100) return;
      const prev = autoFitSizeRef.current;
      const majorResize =
        !prev || Math.abs(prev.w - viewportSize.w) > 100 || Math.abs(prev.h - viewportSize.h) > 160;
      if (majorResize && !strokeRef.current) {
        autoFitSizeRef.current = { w: viewportSize.w, h: viewportSize.h };
        fitToViewport();
      }
    }, [viewportSize, fitToViewport]);

    const getOrigin = useCallback(() => {
      const zoom = store.view.zoom;
      const rOff = store.view.showRulers ? RULER_SIZE : 0;
      const spriteW = store.project.width * zoom;
      const spriteH = store.project.height * zoom;
      const ox = Math.round(rOff + (viewportSize.w - rOff - spriteW) / 2 + store.view.panX);
      const oy = Math.round(rOff + (viewportSize.h - rOff - spriteH) / 2 + store.view.panY);
      return { ox, oy, spriteW, spriteH, rOff };
    }, [
      store.view.zoom,
      store.view.panX,
      store.view.panY,
      store.view.showRulers,
      store.project.width,
      store.project.height,
      viewportSize,
    ]);

    const clientToPixel = useCallback(
      (clientX: number, clientY: number): Point => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        const { ox, oy } = getOrigin();
        const lx = clientX - rect.left;
        const ly = clientY - rect.top;
        return {
          x: Math.floor((lx - ox) / store.view.zoom),
          y: Math.floor((ly - oy) / store.view.zoom),
        };
      },
      [getOrigin, store.view.zoom],
    );

    const drawViewport = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.max(1, Math.floor(viewportSize.w * dpr));
      const targetH = Math.max(1, Math.floor(viewportSize.h * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;

      // Soft radial studio desk backdrop
      const deskGrad = ctx.createRadialGradient(
        viewportSize.w * 0.5,
        viewportSize.h * 0.48,
        Math.min(viewportSize.w, viewportSize.h) * 0.08,
        viewportSize.w * 0.5,
        viewportSize.h * 0.5,
        Math.max(viewportSize.w, viewportSize.h) * 0.72,
      );
      deskGrad.addColorStop(0, '#171b25');
      deskGrad.addColorStop(1, '#0d0f15');
      ctx.fillStyle = deskGrad;
      ctx.fillRect(0, 0, viewportSize.w, viewportSize.h);

      const { ox, oy, spriteW, spriteH, rOff } = getOrigin();
      const { width, height } = store.project;
      const zoom = store.view.zoom;
      const tile = Math.max(4, Math.min(16, zoom >= 6 ? Math.floor(zoom) : 8));

      // Build current composited frame canvas once (reused for 3x3 tile preview)
      const frame = store.project.frames[Math.max(0, store.activeFrameIndex)];
      const frameCanvas = frame
        ? bufferToCanvas(
            compositeFrame(
              store.project,
              frame.id,
              previewBufferRef.current ? store.activeLayerId : undefined,
              previewBufferRef.current ?? undefined,
            ),
            width,
            height,
          )
        : null;

      // Clip drawing workspace to exclude rulers
      ctx.save();
      ctx.beginPath();
      ctx.rect(rOff, rOff, viewportSize.w - rOff, viewportSize.h - rOff);
      ctx.clip();

      // 3x3 Live Seamless Tile Preview (draws 8 surrounding ghosted copies)
      if (store.view.tilePreview3x3 && frameCanvas) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fillRect(ox - spriteW + 3, oy - spriteH + 4, spriteW * 3, spriteH * 3);
        for (let ty = -1; ty <= 1; ty++) {
          for (let tx = -1; tx <= 1; tx++) {
            if (tx === 0 && ty === 0) continue;
            const gx = ox + tx * spriteW;
            const gy = oy + ty * spriteH;
            drawCheckerPattern(ctx, gx, gy, spriteW, spriteH, tile, store.view.canvasBgMode, store.view.canvasBgColor);
            ctx.save();
            ctx.globalAlpha = 0.85;
            ctx.drawImage(frameCanvas, gx, gy, spriteW, spriteH);
            ctx.restore();
            ctx.strokeStyle = 'rgba(45, 52, 68, 0.6)';
            ctx.lineWidth = 1;
            ctx.strokeRect(gx + 0.5, gy + 0.5, spriteW - 1, spriteH - 1);
          }
        }
      } else {
        // Subtle canvas drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fillRect(ox + 3, oy + 4, spriteW, spriteH);
      }

      // Main sprite tile clipped
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, spriteW, spriteH);
      ctx.clip();

      drawCheckerPattern(ctx, ox, oy, spriteW, spriteH, tile, store.view.canvasBgMode, store.view.canvasBgColor);

      // Non-exported reference image overlay beneath sprite
      if (store.referenceOverlay?.visible && refImgRef.current) {
        ctx.save();
        ctx.globalAlpha = Math.max(0.05, Math.min(1, store.referenceOverlay.opacity / 100));
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(refImgRef.current, ox, oy, spriteW, spriteH);
        ctx.restore();
        ctx.imageSmoothingEnabled = false;
      }

      // Onion skin beneath active frame
      if (store.view.onionSkin && !store.isPlaying) {
        const onionBuf = buildOnionSkinBuffer(
          store.project,
          Math.max(0, store.activeFrameIndex),
          store.view.onionSkinPrevCount,
          store.view.onionSkinNextCount,
          store.view.onionSkinOpacity,
        );
        const onionCanvas = bufferToCanvas(onionBuf, width, height);
        ctx.drawImage(onionCanvas, ox, oy, spriteW, spriteH);
      }

      if (frameCanvas) {
        ctx.drawImage(frameCanvas, ox, oy, spriteW, spriteH);
      }

      // Crisp 1px pixel grid (auto-hides when zoomed out below 5x)
      if (store.view.showPixelGrid && zoom >= 5) {
        ctx.strokeStyle =
          store.view.canvasBgMode === 'light' ? 'rgba(17, 19, 24, 0.12)' : 'rgba(229, 233, 240, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 1; x < width; x++) {
          const sx = ox + x * zoom + 0.5;
          ctx.moveTo(sx, oy);
          ctx.lineTo(sx, oy + spriteH);
        }
        for (let y = 1; y < height; y++) {
          const sy = oy + y * zoom + 0.5;
          ctx.moveTo(ox, sy);
          ctx.lineTo(ox + spriteW, sy);
        }
        ctx.stroke();
      }

      // Optional chunk / tile grid
      const tg = store.view.tileGridSize;
      if (tg > 0) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = tg; x < width; x += tg) {
          const sx = ox + x * zoom + 0.5;
          ctx.moveTo(sx, oy);
          ctx.lineTo(sx, oy + spriteH);
        }
        for (let y = tg; y < height; y += tg) {
          const sy = oy + y * zoom + 0.5;
          ctx.moveTo(ox, sy);
          ctx.lineTo(ox + spriteW, sy);
        }
        ctx.stroke();
      }

      // Symmetry mirror guide overlays
      if (store.toolOptions.mirrorX) {
        const mx = ox + (width * zoom) / 2;
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(mx + 0.5, oy);
        ctx.lineTo(mx + 0.5, oy + spriteH);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (store.toolOptions.mirrorY) {
        const my = oy + (height * zoom) / 2;
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(ox, my + 0.5);
        ctx.lineTo(ox + spriteW, my + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();

      // Main tile border (amber dashed when 3x3 tile preview active to clarify editable center tile)
      if (store.view.tilePreview3x3) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(ox - 0.5, oy - 0.5, spriteW + 1, spriteH + 1);
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = '#3a4256';
        ctx.lineWidth = 1;
        ctx.strokeRect(ox - 0.5, oy - 0.5, spriteW + 1, spriteH + 1);
      }

      // Active marquee drag preview (rect, ellipse, or freehand lasso)
      const mq = marqueeRectRef.current;
      const lasso = lassoPointsRef.current;
      if (mq) {
        const x0 = Math.min(mq.x0, mq.x1);
        const y0 = Math.min(mq.y0, mq.y1);
        const x1 = Math.max(mq.x0, mq.x1) + 1;
        const y1 = Math.max(mq.y0, mq.y1) + 1;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        if (store.toolOptions.selectionShape === 'ellipse') {
          const rx = ((x1 - x0) * zoom) / 2;
          const ry = ((y1 - y0) * zoom) / 2;
          ctx.beginPath();
          ctx.ellipse(ox + x0 * zoom + rx, oy + y0 * zoom + ry, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.strokeRect(ox + x0 * zoom + 0.5, oy + y0 * zoom + 0.5, (x1 - x0) * zoom, (y1 - y0) * zoom);
        }
        ctx.setLineDash([]);
      } else if (lasso.length >= 2) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(ox + (lasso[0].x + 0.5) * zoom, oy + (lasso[0].y + 0.5) * zoom);
        for (let i = 1; i < lasso.length; i++) {
          ctx.lineTo(ox + (lasso[i].x + 0.5) * zoom, oy + (lasso[i].y + 0.5) * zoom);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Marching ants border around selection mask edges
      const sel = store.selection;
      if (sel && sel.width === width && sel.height === height) {
        ctx.lineWidth = 1;
        const drawEdges = () => {
          ctx.beginPath();
          const { x: bx, y: by, w: bw, h: bh } = sel.bounds;
          for (let y = by; y < by + bh; y++) {
            for (let x = bx; x < bx + bw; x++) {
              if (!sel.mask[y * width + x]) continue;
              const px = ox + x * zoom;
              const py = oy + y * zoom;
              if (y === 0 || !sel.mask[(y - 1) * width + x]) {
                ctx.moveTo(px, py + 0.5);
                ctx.lineTo(px + zoom, py + 0.5);
              }
              if (y === height - 1 || !sel.mask[(y + 1) * width + x]) {
                ctx.moveTo(px, py + zoom - 0.5);
                ctx.lineTo(px + zoom, py + zoom - 0.5);
              }
              if (x === 0 || !sel.mask[y * width + (x - 1)]) {
                ctx.moveTo(px + 0.5, py);
                ctx.lineTo(px + 0.5, py + zoom);
              }
              if (x === width - 1 || !sel.mask[y * width + (x + 1)]) {
                ctx.moveTo(px + zoom - 0.5, py);
                ctx.lineTo(px + zoom - 0.5, py + zoom);
              }
            }
          }
          ctx.stroke();
        };

        ctx.strokeStyle = '#111318';
        ctx.setLineDash([]);
        drawEdges();
        ctx.strokeStyle = '#fbbf24';
        ctx.setLineDash([4, 4]);
        ctx.lineDashOffset = -marchOffsetRef.current;
        drawEdges();
        ctx.setLineDash([]);
      }

      // Hover brush footprint preview
      if (
        hoverPx &&
        !isPanning &&
        !spaceHeld &&
        hoverPx.x >= 0 &&
        hoverPx.x < width &&
        hoverPx.y >= 0 &&
        hoverPx.y < height
      ) {
        const showFootprint =
          store.activeTool === 'pencil' || store.activeTool === 'eraser' || store.activeTool === 'shade';
        if (showFootprint) {
          const offsets = brushOffsets(store.toolOptions.brushSize, store.toolOptions.brushShape);
          ctx.strokeStyle =
            store.view.canvasBgMode === 'light' ? 'rgba(17, 19, 24, 0.7)' : 'rgba(255, 255, 255, 0.78)';
          ctx.lineWidth = 1;
          for (const off of offsets) {
            const cx = hoverPx.x + off.x;
            const cy = hoverPx.y + off.y;
            if (cx < 0 || cx >= width || cy < 0 || cy >= height) continue;
            ctx.strokeRect(
              ox + cx * zoom + 0.5,
              oy + cy * zoom + 0.5,
              Math.max(1, zoom - 1),
              Math.max(1, zoom - 1),
            );
          }
        } else {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.lineWidth = 1;
          ctx.strokeRect(
            ox + hoverPx.x * zoom + 0.5,
            oy + hoverPx.y * zoom + 0.5,
            Math.max(1, zoom - 1),
            Math.max(1, zoom - 1),
          );
        }
      }

      ctx.restore(); // End workspace clip

      // Crisp Pixel Rulers along top and left edges
      if (store.view.showRulers) {
        ctx.fillStyle = '#161922';
        ctx.fillRect(0, 0, viewportSize.w, RULER_SIZE);
        ctx.fillRect(0, 0, RULER_SIZE, viewportSize.h);
        ctx.strokeStyle = '#2d3444';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, RULER_SIZE - 0.5);
        ctx.lineTo(viewportSize.w, RULER_SIZE - 0.5);
        ctx.moveTo(RULER_SIZE - 0.5, 0);
        ctx.lineTo(RULER_SIZE - 0.5, viewportSize.h);
        ctx.stroke();

        // Pick sensible label step in sprite pixels so labels never collide
        const minLabelPx = 42;
        const stepCandidates = [1, 2, 4, 8, 16, 32, 64, 128];
        const step = stepCandidates.find((s) => s * zoom >= minLabelPx) ?? 128;
        ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = '#6f798d';
        ctx.strokeStyle = '#3a4256';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        // Horizontal ruler
        for (let x = 0; x <= width; x += step) {
          const sx = Math.round(ox + x * zoom);
          if (sx < RULER_SIZE || sx > viewportSize.w) continue;
          ctx.beginPath();
          ctx.moveTo(sx + 0.5, RULER_SIZE - 6);
          ctx.lineTo(sx + 0.5, RULER_SIZE - 1);
          ctx.stroke();
          ctx.fillText(String(x), sx + 3, 3);
        }
        // Vertical ruler
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let y = 0; y <= height; y += step) {
          const sy = Math.round(oy + y * zoom);
          if (sy < RULER_SIZE || sy > viewportSize.h) continue;
          ctx.beginPath();
          ctx.moveTo(RULER_SIZE - 6, sy + 0.5);
          ctx.lineTo(RULER_SIZE - 1, sy + 0.5);
          ctx.stroke();
          ctx.save();
          ctx.translate(7, sy + 10);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(String(y), 0, 0);
          ctx.restore();
        }

        // Amber live cursor ticks on rulers
        if (hoverPx && hoverPx.x >= 0 && hoverPx.x < width && hoverPx.y >= 0 && hoverPx.y < height) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
          const hx = Math.max(RULER_SIZE, ox + hoverPx.x * zoom);
          const hy = Math.max(RULER_SIZE, oy + hoverPx.y * zoom);
          ctx.fillRect(hx, 0, zoom, RULER_SIZE - 1);
          ctx.fillRect(0, hy, RULER_SIZE - 1, zoom);
        }

        // Corner cap square
        ctx.fillStyle = '#191c24';
        ctx.fillRect(0, 0, RULER_SIZE - 1, RULER_SIZE - 1);
        ctx.fillStyle = '#8c96a8';
        ctx.font = '8px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('px', RULER_SIZE / 2 - 1, RULER_SIZE / 2);
      }
    }, [
      viewportSize,
      getOrigin,
      store.project,
      store.view,
      store.activeFrameIndex,
      store.activeLayerId,
      store.toolOptions,
      store.selection,
      store.activeTool,
      store.isPlaying,
      store.referenceOverlay,
      hoverPx,
      isPanning,
      spaceHeld,
    ]);

    useEffect(() => {
      drawViewport();
    }, [drawViewport, store.canvasRevision]);

    useEffect(() => {
      if (!store.selection) return;
      let raf = 0;
      let last = performance.now();
      const tick = (now: number) => {
        if (now - last > 80) {
          marchOffsetRef.current = (marchOffsetRef.current + 1) % 8;
          last = now;
          drawViewport();
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }, [store.selection, drawViewport]);

    const applyPixelPlot = useCallback(
      (
        buf: Uint8ClampedArray,
        x: number,
        y: number,
        color: RGBA,
        isErase: boolean,
        applyDither: boolean,
        shadedSet?: Set<number>,
      ) => {
        const { width, height } = store.project;
        const { mirrorX, mirrorY, tileMode, ditherPattern, brushSize, brushShape, shadeMode, shadeStrength } =
          store.toolOptions;
        const sel = store.selection;
        const offsets = brushOffsets(brushSize, brushShape);

        for (const off of offsets) {
          const baseX = x + off.x;
          const baseY = y + off.y;
          const targets = expandTargetCoords(baseX, baseY, width, height, mirrorX, mirrorY, tileMode);
          for (const t of targets) {
            const idx = t.y * width + t.x;
            if (sel && sel.mask[idx] === 0) continue;
            if (applyDither && !passesDither(t.x, t.y, ditherPattern)) continue;
            const o = idx * 4;

            if (shadedSet) {
              if (shadedSet.has(idx)) continue;
              shadedSet.add(idx);
              const existing: RGBA = { r: buf[o], g: buf[o + 1], b: buf[o + 2], a: buf[o + 3] };
              const next = adjustColorValue(existing, shadeMode, shadeStrength);
              buf[o] = next.r;
              buf[o + 1] = next.g;
              buf[o + 2] = next.b;
              buf[o + 3] = next.a;
              continue;
            }

            if (isErase || color.a === 0) {
              buf[o] = 0;
              buf[o + 1] = 0;
              buf[o + 2] = 0;
              buf[o + 3] = 0;
            } else if (color.a === 255) {
              buf[o] = color.r;
              buf[o + 1] = color.g;
              buf[o + 2] = color.b;
              buf[o + 3] = 255;
            } else {
              const blended = blendOver(buf[o], buf[o + 1], buf[o + 2], buf[o + 3], color.r, color.g, color.b, color.a);
              buf[o] = blended.r;
              buf[o + 1] = blended.g;
              buf[o + 2] = blended.b;
              buf[o + 3] = blended.a;
            }
          }
        }
      },
      [store.project, store.toolOptions, store.selection],
    );

    const sampleColorAt = useCallback(
      (pt: Point, isSecondary: boolean) => {
        const { width, height } = store.project;
        if (pt.x < 0 || pt.x >= width || pt.y < 0 || pt.y >= height) return;
        const buf = store.toolOptions.sampleAllLayers
          ? compositeFrame(store.project, store.activeFrameId)
          : store.project.cels[celKey(store.activeLayerId, store.activeFrameId)];
        if (!buf) return;
        const o = (pt.y * width + pt.x) * 4;
        const sampled = buf[o + 3] === 0 ? 'transparent' : rgbaToHex(buf[o], buf[o + 1], buf[o + 2]);
        if (isSecondary) store.setSecondaryColor(sampled);
        else store.setPrimaryColor(sampled);
      },
      [store],
    );

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Multi-touch tracking: pinch-zoom/pan & 2/3-finger tap undo/redo
      if (e.pointerType === 'touch') {
        const count = activePointersRef.current.size;
        if (count === 1) {
          const starts = new Map<number, { x: number; y: number }>();
          starts.set(e.pointerId, { x: e.clientX, y: e.clientY });
          multiTouchRef.current = {
            maxPointers: 1,
            startTime: performance.now(),
            maxMove: 0,
            starts,
          };
        } else if (multiTouchRef.current) {
          multiTouchRef.current.maxPointers = Math.max(multiTouchRef.current.maxPointers, count);
          multiTouchRef.current.starts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }

        if (count === 2) {
          strokeRef.current = null;
          previewBufferRef.current = null;
          marqueeRectRef.current = null;
          lassoPointsRef.current = [];
          const pts = [...activePointersRef.current.values()];
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          pinchRef.current = {
            dist: Math.max(10, dist),
            zoom: store.view.zoom,
            midX: (pts[0].x + pts[1].x) / 2,
            midY: (pts[0].y + pts[1].y) / 2,
            panX: store.view.panX,
            panY: store.view.panY,
          };
          return;
        }
        if (count >= 3) {
          strokeRef.current = null;
          previewBufferRef.current = null;
          pinchRef.current = null;
          marqueeRectRef.current = null;
          lassoPointsRef.current = [];
          return;
        }
      }

      e.currentTarget.setPointerCapture(e.pointerId);
      const px = clientToPixel(e.clientX, e.clientY);
      const isMiddle = e.button === 1;
      const isRight = e.button === 2;

      if (isMiddle || (spaceHeld && e.button === 0)) {
        setIsPanning(true);
        strokeRef.current = {
          mode: 'pan',
          button: e.button,
          isSecondary: false,
          startPx: px,
          lastPx: px,
          rawPath: [],
          beforeCel: null,
          workingCel: createEmptyBuffer(1, 1),
          shadedSet: new Set(),
          startPanX: store.view.panX,
          startPanY: store.view.panY,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startSelection: null,
        };
        return;
      }

      if (store.activeTool === 'eyedropper' || e.altKey) {
        sampleColorAt(px, isRight);
        return;
      }

      const { width, height } = store.project;
      const layer = store.activeLayer;

      if (store.activeTool === 'marquee') {
        if (store.toolOptions.selectionShape === 'lasso') {
          marqueeRectRef.current = null;
          lassoPointsRef.current = [px];
        } else {
          lassoPointsRef.current = [];
          marqueeRectRef.current = { x0: px.x, y0: px.y, x1: px.x, y1: px.y };
        }
        strokeRef.current = {
          mode: 'marquee',
          button: e.button,
          isSecondary: false,
          startPx: px,
          lastPx: px,
          rawPath: [],
          beforeCel: null,
          workingCel: createEmptyBuffer(1, 1),
          shadedSet: new Set(),
          startPanX: 0,
          startPanY: 0,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startSelection: null,
        };
        drawViewport();
        return;
      }

      if (store.activeTool === 'wand') {
        const src = store.project.cels[celKey(store.activeLayerId, store.activeFrameId)] ?? createEmptyBuffer(width, height);
        const incoming = buildWandSelection(
          src,
          width,
          height,
          px.x,
          px.y,
          store.toolOptions.fillTolerance,
          store.toolOptions.fillContiguous,
        );
        const existing =
          store.selection && store.selection.width === width && store.selection.height === height
            ? store.selection.mask
            : null;
        const mask = combineMasks(existing, incoming, store.toolOptions.selectionCombineMode, width, height);
        const bounds = computeMaskBounds(mask, width, height);
        store.setSelection(bounds ? { width, height, mask, bounds } : null);
        return;
      }

      if (!layer || layer.locked) {
        store.showToast('Active layer is locked.', 'error');
        return;
      }

      const key = celKey(store.activeLayerId, store.activeFrameId);
      const existing = store.project.cels[key];
      const beforeCel = existing ? cloneBuffer(existing, width, height) : null;
      const workingCel = cloneBuffer(beforeCel, width, height);
      const color = isRight ? store.getSecondaryRgba() : store.getPrimaryRgba();
      const isErase = store.activeTool === 'eraser' || color.a === 0;

      if (store.activeTool === 'bucket') {
        const indices = floodFillIndices(
          workingCel,
          width,
          height,
          px.x,
          px.y,
          store.toolOptions.fillTolerance,
          store.toolOptions.fillContiguous,
          store.selection?.mask ?? null,
        );
        if (indices.length === 0) return;
        for (const idx of indices) {
          const o = idx * 4;
          if (isErase || color.a === 0) {
            workingCel[o] = 0;
            workingCel[o + 1] = 0;
            workingCel[o + 2] = 0;
            workingCel[o + 3] = 0;
          } else if (color.a === 255) {
            workingCel[o] = color.r;
            workingCel[o + 1] = color.g;
            workingCel[o + 2] = color.b;
            workingCel[o + 3] = 255;
          } else {
            const bl = blendOver(
              workingCel[o],
              workingCel[o + 1],
              workingCel[o + 2],
              workingCel[o + 3],
              color.r,
              color.g,
              color.b,
              color.a,
            );
            workingCel[o] = bl.r;
            workingCel[o + 1] = bl.g;
            workingCel[o + 2] = bl.b;
            workingCel[o + 3] = bl.a;
          }
        }
        store.commitCelEdit('Fill', store.activeLayerId, store.activeFrameId, beforeCel, workingCel);
        return;
      }

      if (store.activeTool === 'move') {
        strokeRef.current = {
          mode: 'move',
          button: e.button,
          isSecondary: false,
          startPx: px,
          lastPx: px,
          rawPath: [],
          beforeCel,
          workingCel,
          shadedSet: new Set(),
          startPanX: 0,
          startPanY: 0,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startSelection: store.selection ? { ...store.selection, mask: new Uint8Array(store.selection.mask) } : null,
        };
        previewBufferRef.current = workingCel;
        return;
      }

      if (store.activeTool === 'line' || store.activeTool === 'rect' || store.activeTool === 'ellipse') {
        strokeRef.current = {
          mode: 'shape',
          button: e.button,
          isSecondary: isRight,
          startPx: px,
          lastPx: px,
          rawPath: [],
          beforeCel,
          workingCel,
          shadedSet: new Set(),
          startPanX: 0,
          startPanY: 0,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startSelection: null,
        };
        applyPixelPlot(workingCel, px.x, px.y, color, isErase, false);
        previewBufferRef.current = workingCel;
        drawViewport();
        return;
      }

      const shadedSet = store.activeTool === 'shade' ? new Set<number>() : undefined;
      strokeRef.current = {
        mode: 'draw',
        button: e.button,
        isSecondary: isRight,
        startPx: px,
        lastPx: px,
        rawPath: [px],
        beforeCel,
        workingCel,
        shadedSet: shadedSet ?? new Set(),
        startPanX: 0,
        startPanY: 0,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startSelection: null,
      };
      applyPixelPlot(workingCel, px.x, px.y, color, isErase, store.activeTool === 'pencil', shadedSet);
      previewBufferRef.current = workingCel;
      drawViewport();
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (e.pointerType === 'touch' && multiTouchRef.current) {
        const origin = multiTouchRef.current.starts.get(e.pointerId);
        if (origin) {
          const dist = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
          if (dist > multiTouchRef.current.maxMove) {
            multiTouchRef.current.maxMove = dist;
          }
        }
      }

      if (pinchRef.current && activePointersRef.current.size === 2) {
        const pts = [...activePointersRef.current.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const nextZoom = Math.max(1, Math.min(48, Math.round(pinchRef.current.zoom * (dist / pinchRef.current.dist))));
        const dx = midX - pinchRef.current.midX;
        const dy = midY - pinchRef.current.midY;
        store.setView((v) => ({
          ...v,
          zoom: nextZoom,
          panX: Math.round(pinchRef.current!.panX + dx),
          panY: Math.round(pinchRef.current!.panY + dy),
        }));
        return;
      }

      const px = clientToPixel(e.clientX, e.clientY);
      setHoverPx(px);
      const st = strokeRef.current;
      if (!st) return;

      if (st.mode === 'pan') {
        const dx = e.clientX - st.startClientX;
        const dy = e.clientY - st.startClientY;
        store.setView((v) => ({ ...v, panX: Math.round(st.startPanX + dx), panY: Math.round(st.startPanY + dy) }));
        return;
      }

      if (st.mode === 'marquee') {
        if (store.toolOptions.selectionShape === 'lasso') {
          const pts = lassoPointsRef.current;
          const prev = pts[pts.length - 1];
          if (!prev || prev.x !== px.x || prev.y !== px.y) {
            pts.push(px);
          }
        } else {
          marqueeRectRef.current = { x0: st.startPx.x, y0: st.startPx.y, x1: px.x, y1: px.y };
        }
        drawViewport();
        return;
      }

      if (st.mode === 'move') {
        if (px.x === st.lastPx.x && px.y === st.lastPx.y) return;
        st.lastPx = px;
        const dx = px.x - st.startPx.x;
        const dy = px.y - st.startPx.y;
        const { width, height } = store.project;
        const moved = translateBuffer(
          st.beforeCel ?? createEmptyBuffer(width, height),
          width,
          height,
          dx,
          dy,
          st.startSelection,
        );
        st.workingCel = moved;
        previewBufferRef.current = moved;
        drawViewport();
        return;
      }

      const color = st.isSecondary ? store.getSecondaryRgba() : store.getPrimaryRgba();
      const isErase = store.activeTool === 'eraser' || color.a === 0;
      const { width, height } = store.project;

      if (st.mode === 'shape') {
        const end = e.shiftKey
          ? store.activeTool === 'line'
            ? snapLineEndpoint(st.startPx, px)
            : constrainShapeEndpoint(st.startPx, px)
          : px;
        const buf = cloneBuffer(st.beforeCel, width, height);
        const pts =
          store.activeTool === 'line'
            ? bresenhamLine(st.startPx.x, st.startPx.y, end.x, end.y)
            : store.activeTool === 'rect'
              ? rectPoints(st.startPx.x, st.startPx.y, end.x, end.y, store.toolOptions.shapeMode)
              : ellipsePoints(st.startPx.x, st.startPx.y, end.x, end.y, store.toolOptions.shapeMode);
        for (const p of pts) {
          applyPixelPlot(buf, p.x, p.y, color, isErase, false);
        }
        st.workingCel = buf;
        previewBufferRef.current = buf;
        drawViewport();
        return;
      }

      if (px.x === st.lastPx.x && px.y === st.lastPx.y) return;
      const seg = bresenhamLine(st.lastPx.x, st.lastPx.y, px.x, px.y);
      st.lastPx = px;

      if (store.activeTool === 'pencil' && store.toolOptions.pixelPerfect && store.toolOptions.brushSize === 1) {
        for (let i = 1; i < seg.length; i++) st.rawPath.push(seg[i]);
        const filtered = filterPixelPerfect(st.rawPath);
        const buf = cloneBuffer(st.beforeCel, width, height);
        for (const p of filtered) {
          applyPixelPlot(buf, p.x, p.y, color, isErase, true);
        }
        st.workingCel = buf;
        previewBufferRef.current = buf;
      } else {
        const shadedSet = store.activeTool === 'shade' ? st.shadedSet : undefined;
        for (let i = 1; i < seg.length; i++) {
          applyPixelPlot(st.workingCel, seg[i].x, seg[i].y, color, isErase, store.activeTool === 'pencil', shadedSet);
        }
        previewBufferRef.current = st.workingCel;
      }
      drawViewport();
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null;
      }
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      if (e.pointerType === 'touch' && activePointersRef.current.size === 0 && multiTouchRef.current) {
        const mt = multiTouchRef.current;
        multiTouchRef.current = null;
        const elapsed = performance.now() - mt.startTime;
        if (mt.maxPointers >= 2 && elapsed < 280 && mt.maxMove < 14) {
          strokeRef.current = null;
          previewBufferRef.current = null;
          marqueeRectRef.current = null;
          lassoPointsRef.current = [];
          if (mt.maxPointers === 2) {
            store.undo();
            store.showToast('Undone', 'info');
          } else {
            store.redo();
            store.showToast('Redone', 'info');
          }
          drawViewport();
          return;
        }
      }

      const st = strokeRef.current;
      if (!st) return;
      strokeRef.current = null;

      if (st.mode === 'pan') {
        setIsPanning(false);
        return;
      }

      if (st.mode === 'marquee') {
        const mq = marqueeRectRef.current;
        const lasso = lassoPointsRef.current;
        marqueeRectRef.current = null;
        lassoPointsRef.current = [];
        const { width, height } = store.project;
        const existing =
          store.selection && store.selection.width === width && store.selection.height === height
            ? store.selection.mask
            : null;
        const combineMode = store.toolOptions.selectionCombineMode;

        if (lasso.length > 0) {
          const incoming = polygonMask(lasso, width, height);
          const mask = combineMasks(existing, incoming, combineMode, width, height);
          const bounds = computeMaskBounds(mask, width, height);
          store.setSelection(bounds ? { width, height, mask, bounds } : null);
          drawViewport();
          return;
        }

        if (mq) {
          const x0 = Math.max(0, Math.min(mq.x0, mq.x1));
          const y0 = Math.max(0, Math.min(mq.y0, mq.y1));
          const x1 = Math.min(width - 1, Math.max(mq.x0, mq.x1));
          const y1 = Math.min(height - 1, Math.max(mq.y0, mq.y1));
          if (x1 < x0 || y1 < y0) {
            if (combineMode === 'replace') store.clearSelection();
          } else {
            let incoming: Uint8Array;
            if (store.toolOptions.selectionShape === 'ellipse') {
              incoming = ellipseMask(x0, y0, x1, y1, width, height);
            } else {
              incoming = new Uint8Array(width * height);
              for (let y = y0; y <= y1; y++) {
                for (let x = x0; x <= x1; x++) {
                  incoming[y * width + x] = 1;
                }
              }
            }
            const mask = combineMasks(existing, incoming, combineMode, width, height);
            const bounds = computeMaskBounds(mask, width, height);
            store.setSelection(bounds ? { width, height, mask, bounds } : null);
          }
        }
        drawViewport();
        return;
      }

      const finalCel = previewBufferRef.current ?? st.workingCel;
      previewBufferRef.current = null;

      if (st.mode === 'move' && st.startSelection) {
        const dx = st.lastPx.x - st.startPx.x;
        const dy = st.lastPx.y - st.startPx.y;
        const { width, height } = store.project;
        const newMask = new Uint8Array(width * height);
        for (let y = 0; y < height; y++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let x = 0; x < width; x++) {
            if (!st.startSelection.mask[y * width + x]) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            newMask[ny * width + nx] = 1;
          }
        }
        const bounds = computeMaskBounds(newMask, width, height);
        store.setSelection(bounds ? { width, height, mask: newMask, bounds } : null);
      }

      const label =
        st.mode === 'move'
          ? 'Move'
          : st.mode === 'shape'
            ? store.activeTool === 'line'
              ? 'Line'
              : store.activeTool === 'rect'
                ? 'Rectangle'
                : 'Ellipse'
            : store.activeTool === 'eraser'
              ? 'Erase'
              : store.activeTool === 'shade'
                ? 'Shade'
                : 'Brush Stroke';

      store.commitCelEdit(label, store.activeLayerId, store.activeFrameId, st.beforeCel, finalCel);
    };

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      store.setView((v) => {
        const factor = e.deltaY < 0 ? 1.25 : 0.8;
        const nextZoom = Math.max(1, Math.min(48, Math.round(v.zoom * factor)));
        if (nextZoom === v.zoom) return v;

        const rOff = v.showRulers ? RULER_SIZE : 0;
        const oldSpriteW = store.project.width * v.zoom;
        const oldSpriteH = store.project.height * v.zoom;
        const oldOx = rOff + (viewportSize.w - rOff - oldSpriteW) / 2 + v.panX;
        const oldOy = rOff + (viewportSize.h - rOff - oldSpriteH) / 2 + v.panY;

        const wx = (mx - oldOx) / v.zoom;
        const wy = (my - oldOy) / v.zoom;

        const newSpriteW = store.project.width * nextZoom;
        const newSpriteH = store.project.height * nextZoom;
        const nextPanX = mx - wx * nextZoom - rOff - (viewportSize.w - rOff - newSpriteW) / 2;
        const nextPanY = my - wy * nextZoom - rOff - (viewportSize.h - rOff - newSpriteH) / 2;

        return {
          ...v,
          zoom: nextZoom,
          panX: Math.round(nextPanX),
          panY: Math.round(nextPanY),
        };
      });
    };

    const cursorClass =
      isPanning || spaceHeld
        ? isPanning
          ? 'cursor-grabbing'
          : 'cursor-grab'
        : store.activeTool === 'move'
          ? 'cursor-move'
          : 'cursor-crosshair';

    return (
      <main
        className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#111318]"
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragOver) setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
            setDragOver(false);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void store.handleDroppedFile(file);
        }}
      >
        <div ref={containerRef} className="relative flex-1 min-w-0 min-h-0 overflow-hidden">
          <canvas
            ref={canvasRef}
            data-testid="editor-canvas"
            className={`w-full h-full block touch-none ${cursorClass}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => setHoverPx(null)}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
          />

          {/* Reference Image compact floating controls when active */}
          {store.referenceOverlay && (
            <div className="absolute top-6 left-7 z-20 flex items-center gap-2 px-2.5 py-1 rounded bg-[#191c24]/92 border border-[#2d3444] shadow-lg text-[11px]">
              <button
                type="button"
                onClick={() =>
                  store.setReferenceOverlay((r) => (r ? { ...r, visible: !r.visible } : null))
                }
                className={store.referenceOverlay.visible ? 'text-[#fbbf24]' : 'text-[#8c96a8]'}
              >
                Ref: {store.referenceOverlay.name}
              </button>
              <input
                type="range"
                min={5}
                max={95}
                aria-label="Reference image opacity"
                value={store.referenceOverlay.opacity}
                onChange={(e) =>
                  store.setReferenceOverlay((r) => (r ? { ...r, opacity: Number(e.target.value) } : null))
                }
                className="w-16 accent-[#f59e0b]"
              />
              <button
                type="button"
                aria-label="Remove reference image"
                onClick={() => store.setReferenceOverlay(null)}
                className="text-[#8c96a8] hover:text-[#ef4444]"
              >
                ×
              </button>
            </div>
          )}

          {/* Drag-and-drop overlay indicator */}
          {dragOver && (
            <div className="pointer-events-none absolute inset-3 z-30 rounded-lg border-2 border-dashed border-[#f59e0b] bg-[#111318]/80 flex flex-col items-center justify-center gap-2 text-[#fbbf24]">
              <Upload className="w-8 h-8" />
              <span className="text-[13px] font-semibold">
                Drop .pxproj.json, PNG/JPG/WebP, or .hex/.gpl palette
              </span>
            </div>
          )}
        </div>

        {/* Slim Bottom Status Bar */}
        <footer className="h-6 md:h-7 shrink-0 bg-[#171a22] border-t border-[#262d3b] px-2.5 md:px-3 flex items-center justify-between gap-2 md:gap-3 text-[11px] text-[#7c869c] select-none overflow-visible relative">
          <div className="flex items-center gap-1.5 md:gap-2 min-w-0 font-mono tabular-nums">
            <span className="min-w-[32px] md:min-w-[50px] text-[#aeb7c8]" data-testid="status-coords">
              {hoverPx &&
              hoverPx.x >= 0 &&
              hoverPx.x < store.project.width &&
              hoverPx.y >= 0 &&
              hoverPx.y < store.project.height
                ? `${hoverPx.x}, ${hoverPx.y}`
                : '—, —'}
            </span>
            <span aria-hidden="true" className="text-[#363f54]">·</span>
            <span data-testid="status-dimensions">
              {store.project.width}×{store.project.height}
            </span>
            <span aria-hidden="true" className="text-[#363f54] hidden xl:inline">·</span>
            <span className="font-sans text-[#687389] truncate hidden xl:inline">
              {TOOL_HINTS[store.activeTool]}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline text-[#7c869c]">
              {store.autoSaveState === 'saving'
                ? 'Saving...'
                : store.autoSaveState === 'error'
                  ? 'Save issue'
                  : 'Saved locally'}
            </span>

            <span aria-hidden="true" className="text-[#363f54] hidden sm:inline">·</span>

            <div className="flex items-center gap-0.5 relative" ref={zoomMenuRef}>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => store.setView((v) => ({ ...v, zoom: Math.max(1, Math.floor(v.zoom / 1.25)) }))}
                className="p-0.5 rounded hover:bg-[#232938] hover:text-[#e6eaf2] transition-colors"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setZoomMenuOpen((v) => !v)}
                aria-label="Zoom level presets"
                title="Click for zoom presets"
                data-testid="status-zoom"
                className="font-mono tabular-nums text-[#d8dde8] hover:text-[#fbbf24] hover:bg-[#232938] rounded px-1 min-w-[42px] text-center transition-colors"
              >
                {store.view.zoom * 100}%
              </button>
              {zoomMenuOpen && (
                <div className="dialog-enter absolute bottom-full right-0 mb-1.5 w-32 bg-[#1e232f] border border-[#2f3749] rounded-lg shadow-xl shadow-black/60 py-1 z-50">
                  {[1, 2, 4, 8, 12, 16, 24].map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => {
                        store.setView((v) => ({ ...v, zoom: z }));
                        setZoomMenuOpen(false);
                      }}
                      className={`w-full px-3 py-1 text-left font-mono text-[11px] flex items-center justify-between hover:bg-[#f59e0b]/15 hover:text-[#fbbf24] ${
                        store.view.zoom === z ? 'text-[#fbbf24]' : 'text-[#d8dde8]'
                      }`}
                    >
                      <span>{z * 100}%</span>
                      {store.view.zoom === z && <span aria-hidden="true">•</span>}
                    </button>
                  ))}
                  <div className="my-1 border-t border-[#2a3142]" />
                  <button
                    type="button"
                    onClick={() => {
                      fitToViewport();
                      setZoomMenuOpen(false);
                    }}
                    className="w-full px-3 py-1 text-left text-[11px] text-[#aeb7c8] hover:bg-[#f59e0b]/15 hover:text-[#fbbf24]"
                  >
                    Fit to View (0)
                  </button>
                </div>
              )}
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => store.setView((v) => ({ ...v, zoom: Math.min(48, Math.round(v.zoom * 1.25 + 0.5)) }))}
                className="p-0.5 rounded hover:bg-[#232938] hover:text-[#e6eaf2] transition-colors"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label="Fit canvas to viewport"
                title="Fit canvas to viewport (0)"
                onClick={fitToViewport}
                className="p-0.5 rounded hover:bg-[#232938] hover:text-[#fbbf24] ml-0.5 transition-colors"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            </div>

            <span aria-hidden="true" className="text-[#363f54] hidden md:inline">·</span>

            <div className="hidden md:flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  store.setLegalTab('terms');
                  store.setActiveModal('legal');
                }}
                className="hover:text-[#e6eaf2] transition-colors"
              >
                Terms
              </button>
              <span aria-hidden="true" className="text-[#363f54]">·</span>
              <button
                type="button"
                onClick={() => {
                  store.setLegalTab('privacy');
                  store.setActiveModal('legal');
                }}
                className="hover:text-[#e6eaf2] transition-colors"
              >
                Privacy
              </button>
              <span aria-hidden="true" className="text-[#363f54]">·</span>
              <button
                type="button"
                onClick={() => {
                  store.setLegalTab('opensource');
                  store.setActiveModal('legal');
                }}
                className="hover:text-[#e6eaf2] transition-colors"
              >
                MIT
              </button>
            </div>
          </div>
        </footer>
      </main>
    );
  },
);

CanvasViewport.displayName = 'CanvasViewport';
