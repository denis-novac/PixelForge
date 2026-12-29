import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import {
  bresenhamLine,
  brushOffsets,
  buildWandSelection,
  constrainShapeEndpoint,
  ellipsePoints,
  expandTargetCoords,
  filterPixelPerfect,
  floodFillIndices,
  passesDither,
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
import { celKey, type Point, type RGBA, type SelectionMask } from '../types/pixel';
import { adjustColorValue, blendOver, rgbaToHex } from '../utils/color';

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

export const CanvasViewport = React.forwardRef<CanvasViewportHandle, CanvasViewportProps>(
  ({ store, spaceHeld }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [viewportSize, setViewportSize] = useState({ w: 800, h: 520 });
    const [hoverPx, setHoverPx] = useState<Point | null>(null);
    const [isPanning, setIsPanning] = useState(false);

    const strokeRef = useRef<StrokeState | null>(null);
    const previewBufferRef = useRef<Uint8ClampedArray | null>(null);
    const marqueeRectRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
    const marchOffsetRef = useRef<number>(0);

    // Track container resize cleanly.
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
      const availW = Math.max(120, rect.width - 72);
      const availH = Math.max(120, rect.height - 72);
      const ideal = Math.floor(Math.min(availW / store.project.width, availH / store.project.height));
      const clamped = Math.max(1, Math.min(32, ideal));
      store.setView((v) => ({ ...v, zoom: clamped, panX: 0, panY: 0 }));
    }, [store]);

    useImperativeHandle(ref, () => ({ fitToViewport }), [fitToViewport]);

    // Auto-fit once on initial mount when viewport stabilizes.
    const autoFitDoneRef = useRef(false);
    useEffect(() => {
      if (!autoFitDoneRef.current && viewportSize.w > 100 && viewportSize.h > 100) {
        autoFitDoneRef.current = true;
        fitToViewport();
      }
    }, [viewportSize, fitToViewport]);

    const getOrigin = useCallback(() => {
      const zoom = store.view.zoom;
      const spriteW = store.project.width * zoom;
      const spriteH = store.project.height * zoom;
      const ox = Math.round((viewportSize.w - spriteW) / 2 + store.view.panX);
      const oy = Math.round((viewportSize.h - spriteH) / 2 + store.view.panY);
      return { ox, oy, spriteW, spriteH };
    }, [store.view.zoom, store.view.panX, store.view.panY, store.project.width, store.project.height, viewportSize]);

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

      // Studio backdrop
      ctx.fillStyle = '#111318';
      ctx.fillRect(0, 0, viewportSize.w, viewportSize.h);

      const { ox, oy, spriteW, spriteH } = getOrigin();
      const { width, height } = store.project;
      const zoom = store.view.zoom;

      // Subtle canvas drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(ox + 3, oy + 4, spriteW, spriteH);

      // Transparency checkerboard clipped to sprite bounds
      const tile = Math.max(4, Math.min(16, zoom >= 6 ? Math.floor(zoom) : 8));
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, spriteW, spriteH);
      ctx.clip();

      ctx.fillStyle = '#252a36';
      ctx.fillRect(ox, oy, spriteW, spriteH);
      ctx.fillStyle = '#2f3646';
      const cols = Math.ceil(spriteW / tile);
      const rows = Math.ceil(spriteH / tile);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (((r + c) & 1) === 0) {
            ctx.fillRect(ox + c * tile, oy + r * tile, tile, tile);
          }
        }
      }

      // Onion skin beneath active layer? Render tinted behind composited frame.
      if (store.view.onionSkin && !store.isPlaying) {
        const onionBuf = buildOnionSkinBuffer(store.project, Math.max(0, store.activeFrameIndex));
        const onionCanvas = bufferToCanvas(onionBuf, width, height);
        ctx.drawImage(onionCanvas, ox, oy, spriteW, spriteH);
      }

      // Composited active frame (with live stroke buffer override if drawing)
      const frame = store.project.frames[Math.max(0, store.activeFrameIndex)];
      if (frame) {
        const comp = compositeFrame(
          store.project,
          frame.id,
          previewBufferRef.current ? store.activeLayerId : undefined,
          previewBufferRef.current ?? undefined,
        );
        const frameCanvas = bufferToCanvas(comp, width, height);
        ctx.drawImage(frameCanvas, ox, oy, spriteW, spriteH);
      }

      // Crisp 1px pixel grid (auto-hides when zoomed out below 5x)
      if (store.view.showPixelGrid && zoom >= 5) {
        ctx.strokeStyle = 'rgba(229, 233, 240, 0.08)';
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
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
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

      // Outer hairline canvas frame border
      ctx.strokeStyle = '#3a4256';
      ctx.lineWidth = 1;
      ctx.strokeRect(ox - 0.5, oy - 0.5, spriteW + 1, spriteH + 1);

      // Active marquee drag preview
      const mq = marqueeRectRef.current;
      if (mq) {
        const x0 = Math.min(mq.x0, mq.x1);
        const y0 = Math.min(mq.y0, mq.y1);
        const x1 = Math.max(mq.x0, mq.x1) + 1;
        const y1 = Math.max(mq.y0, mq.y1) + 1;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(ox + x0 * zoom + 0.5, oy + y0 * zoom + 0.5, (x1 - x0) * zoom, (y1 - y0) * zoom);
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
      if (hoverPx && !isPanning && !spaceHeld && hoverPx.x >= 0 && hoverPx.x < width && hoverPx.y >= 0 && hoverPx.y < height) {
        const showFootprint =
          store.activeTool === 'pencil' ||
          store.activeTool === 'eraser' ||
          store.activeTool === 'shade';
        if (showFootprint) {
          const offsets = brushOffsets(store.toolOptions.brushSize, store.toolOptions.brushShape);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
          ctx.lineWidth = 1;
          for (const off of offsets) {
            const cx = hoverPx.x + off.x;
            const cy = hoverPx.y + off.y;
            if (cx < 0 || cx >= width || cy < 0 || cy >= height) continue;
            ctx.strokeRect(ox + cx * zoom + 0.5, oy + cy * zoom + 0.5, Math.max(1, zoom - 1), Math.max(1, zoom - 1));
          }
        } else {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
          ctx.lineWidth = 1;
          ctx.strokeRect(ox + hoverPx.x * zoom + 0.5, oy + hoverPx.y * zoom + 0.5, Math.max(1, zoom - 1), Math.max(1, zoom - 1));
        }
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
      hoverPx,
      isPanning,
      spaceHeld,
    ]);

    // Redraw whenever store state or canvasRevision changes.
    useEffect(() => {
      drawViewport();
    }, [drawViewport, store.canvasRevision]);

    // Animate marching ants only when a selection exists.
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
      e.currentTarget.setPointerCapture(e.pointerId);
      const px = clientToPixel(e.clientX, e.clientY);
      const isMiddle = e.button === 1;
      const isRight = e.button === 2;

      // Panning (middle button or Space+drag)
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

      // Eyedropper or Alt+click quick sample
      if (store.activeTool === 'eyedropper' || e.altKey) {
        sampleColorAt(px, isRight);
        return;
      }

      const { width, height } = store.project;
      const layer = store.activeLayer;

      // Selection tools work even on locked layers.
      if (store.activeTool === 'marquee') {
        marqueeRectRef.current = { x0: px.x, y0: px.y, x1: px.x, y1: px.y };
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
        const mask = buildWandSelection(
          src,
          width,
          height,
          px.x,
          px.y,
          store.toolOptions.fillTolerance,
          store.toolOptions.fillContiguous,
        );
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

      // Paint Bucket (instant flood fill commit)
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
            const bl = blendOver(workingCel[o], workingCel[o + 1], workingCel[o + 2], workingCel[o + 3], color.r, color.g, color.b, color.a);
            workingCel[o] = bl.r;
            workingCel[o + 1] = bl.g;
            workingCel[o + 2] = bl.b;
            workingCel[o + 3] = bl.a;
          }
        }
        store.commitCelEdit('Fill', store.activeLayerId, store.activeFrameId, beforeCel, workingCel);
        return;
      }

      // Move tool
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

      // Shape tools (line, rect, ellipse)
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

      // Freehand tools (pencil, eraser, shade)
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
        marqueeRectRef.current = { x0: st.startPx.x, y0: st.startPx.y, x1: px.x, y1: px.y };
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

      // Freehand draw
      if (px.x === st.lastPx.x && px.y === st.lastPx.y) return;
      const seg = bresenhamLine(st.lastPx.x, st.lastPx.y, px.x, px.y);
      st.lastPx = px;

      if (store.activeTool === 'pencil' && store.toolOptions.pixelPerfect && store.toolOptions.brushSize === 1) {
        // Append raw segment and rebuild cleanly through pixel-perfect filter.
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
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const st = strokeRef.current;
      if (!st) return;
      strokeRef.current = null;

      if (st.mode === 'pan') {
        setIsPanning(false);
        return;
      }

      if (st.mode === 'marquee' && marqueeRectRef.current) {
        const mq = marqueeRectRef.current;
        marqueeRectRef.current = null;
        const { width, height } = store.project;
        const x0 = Math.max(0, Math.min(mq.x0, mq.x1));
        const y0 = Math.max(0, Math.min(mq.y0, mq.y1));
        const x1 = Math.min(width - 1, Math.max(mq.x0, mq.x1));
        const y1 = Math.min(height - 1, Math.max(mq.y0, mq.y1));
        if (x1 < x0 || y1 < y0) {
          store.clearSelection();
        } else {
          const mask = new Uint8Array(width * height);
          for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
              mask[y * width + x] = 1;
            }
          }
          store.setSelection({
            width,
            height,
            mask,
            bounds: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 },
          });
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

      store.commitCelEdit(
        st.mode === 'move' ? 'Move' : st.mode === 'shape' ? 'Shape' : 'Draw',
        store.activeLayerId,
        store.activeFrameId,
        st.beforeCel,
        finalCel,
      );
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

        const oldSpriteW = store.project.width * v.zoom;
        const oldSpriteH = store.project.height * v.zoom;
        const oldOx = (viewportSize.w - oldSpriteW) / 2 + v.panX;
        const oldOy = (viewportSize.h - oldSpriteH) / 2 + v.panY;

        // World pixel coordinate under cursor
        const wx = (mx - oldOx) / v.zoom;
        const wy = (my - oldOy) / v.zoom;

        const newSpriteW = store.project.width * nextZoom;
        const newSpriteH = store.project.height * nextZoom;
        const nextPanX = mx - wx * nextZoom - (viewportSize.w - newSpriteW) / 2;
        const nextPanY = my - wy * nextZoom - (viewportSize.h - newSpriteH) / 2;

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
          : store.activeTool === 'eyedropper'
            ? 'cursor-crosshair'
            : 'cursor-crosshair';

    return (
      <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#111318]">
        <div
          ref={containerRef}
          className="relative flex-1 min-w-0 min-h-0 overflow-hidden"
        >
          <canvas
            ref={canvasRef}
            data-testid="editor-canvas"
            className={`w-full h-full block touch-none ${cursorClass}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => setHoverPx(null)}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
          />
        </div>

        {/* Slim Bottom Status Bar */}
        <footer className="h-7 shrink-0 bg-[#191c24] border-t border-[#2d3444] px-3 flex items-center justify-between gap-4 text-[11px] text-[#8c96a8] select-none">
          <div className="flex items-center gap-3 min-w-0 font-mono tabular-nums">
            <span className="min-w-[68px]" data-testid="status-coords">
              {hoverPx &&
              hoverPx.x >= 0 &&
              hoverPx.x < store.project.width &&
              hoverPx.y >= 0 &&
              hoverPx.y < store.project.height
                ? `${hoverPx.x}, ${hoverPx.y}`
                : '—, —'}
            </span>
            <span aria-hidden="true" className="text-[#3a4256]">|</span>
            <span data-testid="status-dimensions">
              {store.project.width}×{store.project.height}
            </span>
            <span aria-hidden="true" className="text-[#3a4256]">|</span>
            <span className="font-sans text-[#8c96a8] truncate hidden sm:inline">
              {store.autoSaveState === 'saving'
                ? 'Saving locally...'
                : store.autoSaveState === 'error'
                  ? 'Local save issue'
                  : 'Saved in browser'}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => store.setView((v) => ({ ...v, zoom: Math.max(1, Math.floor(v.zoom / 1.25)) }))}
                className="p-0.5 rounded hover:bg-[#29303e] hover:text-[#e5e9f0]"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="font-mono tabular-nums text-[#e5e9f0] min-w-[38px] text-center" data-testid="status-zoom">
                {store.view.zoom * 100}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => store.setView((v) => ({ ...v, zoom: Math.min(48, Math.round(v.zoom * 1.25 + 0.5)) }))}
                className="p-0.5 rounded hover:bg-[#29303e] hover:text-[#e5e9f0]"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label="Fit canvas to viewport"
                title="Fit canvas to viewport (0)"
                onClick={fitToViewport}
                className="p-0.5 rounded hover:bg-[#29303e] hover:text-[#fbbf24] ml-0.5"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            </div>

            <span aria-hidden="true" className="text-[#3a4256] hidden md:inline">|</span>

            <div className="hidden md:flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  store.setLegalTab('terms');
                  store.setActiveModal('legal');
                }}
                className="hover:text-[#e5e9f0] transition-colors"
              >
                Terms
              </button>
              <span aria-hidden="true" className="text-[#3a4256]">·</span>
              <button
                type="button"
                onClick={() => {
                  store.setLegalTab('privacy');
                  store.setActiveModal('legal');
                }}
                className="hover:text-[#e5e9f0] transition-colors"
              >
                Privacy
              </button>
              <span aria-hidden="true" className="text-[#3a4256]">·</span>
              <button
                type="button"
                onClick={() => {
                  store.setLegalTab('opensource');
                  store.setActiveModal('legal');
                }}
                className="hover:text-[#e5e9f0] transition-colors"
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
