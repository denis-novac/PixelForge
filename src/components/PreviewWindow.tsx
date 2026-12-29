import React, { useEffect, useRef, useState } from 'react';
import { LayoutGrid, Pause, Play, X } from 'lucide-react';
import { bufferToCanvas, compositeFrame } from '../engine/compositor';
import type { EditorStore } from '../store/useEditorStore';

interface PreviewWindowProps {
  store: EditorStore;
}

export const PreviewWindow: React.FC<PreviewWindowProps> = ({ store }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [previewTile3x3, setPreviewTile3x3] = useState(false);
  const [previewFrameIdx, setPreviewFrameIdx] = useState(0);

  const activeTag = store.activeTagLoopId
    ? store.project.tags.find((t) => t.id === store.activeTagLoopId) ?? null
    : null;
  const fromIdx = activeTag ? Math.max(0, Math.min(store.project.frames.length - 1, activeTag.from)) : 0;
  const toIdx = activeTag
    ? Math.max(fromIdx, Math.min(store.project.frames.length - 1, activeTag.to))
    : Math.max(0, store.project.frames.length - 1);
  const loopLen = toIdx - fromIdx + 1;

  useEffect(() => {
    if (previewFrameIdx < fromIdx || previewFrameIdx > toIdx) {
      setPreviewFrameIdx(fromIdx);
    }
  }, [fromIdx, toIdx, previewFrameIdx]);

  useEffect(() => {
    if (!previewPlaying || loopLen <= 1 || store.isPlaying) return;
    const clamped = Math.max(fromIdx, Math.min(toIdx, previewFrameIdx));
    const delay = Math.max(20, store.project.frames[clamped]?.durationMs ?? 150);
    const timer = window.setTimeout(() => {
      setPreviewFrameIdx((idx) => (idx + 1 > toIdx ? fromIdx : idx + 1));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [previewPlaying, previewFrameIdx, fromIdx, toIdx, loopLen, store.project.frames, store.isPlaying]);

  const effectiveFrameIdx = store.isPlaying
    ? Math.max(0, store.activeFrameIndex)
    : previewPlaying && loopLen > 1
      ? Math.max(fromIdx, Math.min(toIdx, previewFrameIdx))
      : Math.max(0, store.activeFrameIndex);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const frame = store.project.frames[effectiveFrameIdx];
    if (!frame) return;

    const scale = store.view.previewScale;
    const mult = previewTile3x3 ? 3 : 1;
    const w = store.project.width;
    const h = store.project.height;
    canvas.width = w * scale * mult;
    canvas.height = h * scale * mult;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const buf = compositeFrame(store.project, frame.id);
    const src = bufferToCanvas(buf, w, h);

    if (previewTile3x3) {
      for (let ty = 0; ty < 3; ty++) {
        for (let tx = 0; tx < 3; tx++) {
          ctx.drawImage(src, tx * w * scale, ty * h * scale, w * scale, h * scale);
        }
      }
    } else {
      ctx.drawImage(src, 0, 0, w * scale, h * scale);
    }
  }, [store.project, effectiveFrameIdx, store.view.previewScale, store.canvasRevision, previewTile3x3]);

  const avgFps = (() => {
    const slice = store.project.frames.slice(fromIdx, toIdx + 1);
    const totalMs = slice.reduce((acc, f) => acc + f.durationMs, 0);
    if (totalMs <= 0) return 0;
    return Math.round((slice.length / (totalMs / 1000)) * 10) / 10;
  })();

  const bgClass =
    store.view.canvasBgMode === 'light'
      ? 'bg-[#e5e7eb]'
      : store.view.canvasBgMode === 'gray'
        ? 'bg-[#525866]'
        : store.view.canvasBgMode === 'solid'
          ? ''
          : 'checker-bg';

  return (
    <section className="shrink-0 bg-[#191c24] flex flex-col">
      <div className="px-3 py-1.5 border-b border-[#2d3444] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#8c96a8]">
            Preview
          </h2>
          {activeTag && (
            <button
              type="button"
              onClick={() => store.setActiveTagLoopId(null)}
              title="Stop looping tag"
              className="flex items-center gap-0.5 px-1 py-0.5 rounded bg-[#f59e0b]/20 text-[#fbbf24] text-[10px] truncate max-w-[78px]"
            >
              <span className="truncate">{activeTag.name}</span>
              <X className="w-2.5 h-2.5 shrink-0" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewTile3x3((v) => !v)}
            title="Toggle 3×3 tiled preview"
            aria-label="Toggle 3x3 tiled preview"
            aria-pressed={previewTile3x3}
            className={`p-0.5 rounded transition-colors ${
              previewTile3x3 ? 'bg-[#29303e] text-[#fbbf24]' : 'text-[#8c96a8] hover:text-[#e5e9f0]'
            }`}
          >
            <LayoutGrid className="w-3 h-3" />
          </button>
          {([1, 2, 4] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => store.setView((v) => ({ ...v, previewScale: s }))}
              className={`px-1.5 py-0.5 rounded font-mono text-[10px] transition-colors ${
                store.view.previewScale === s
                  ? 'bg-[#29303e] text-[#fbbf24]'
                  : 'text-[#8c96a8] hover:text-[#e5e9f0]'
              }`}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>

      <div className="p-2.5 flex flex-col gap-2">
        <div
          className={`h-36 rounded border border-[#2d3444] ${bgClass} flex items-center justify-center overflow-hidden p-2`}
          style={store.view.canvasBgMode === 'solid' ? { backgroundColor: store.view.canvasBgColor } : undefined}
        >
          <canvas
            ref={canvasRef}
            data-testid="mini-preview-canvas"
            className="pixelated max-w-full max-h-full object-contain"
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#8c96a8]">
          <button
            type="button"
            onClick={() => setPreviewPlaying((p) => !p)}
            disabled={loopLen <= 1}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded border transition-colors ${
              previewPlaying && loopLen > 1
                ? 'border-[#10b981]/60 bg-[#10b981]/15 text-[#34d399]'
                : 'border-[#2d3444] bg-[#212631] text-[#c3cad6] hover:text-[#e5e9f0]'
            } disabled:opacity-40`}
          >
            {previewPlaying && loopLen > 1 ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            <span>{previewPlaying && loopLen > 1 ? 'Live' : 'Paused'}</span>
          </button>

          <span className="font-mono tabular-nums">
            F{effectiveFrameIdx + 1}/{store.project.frames.length} · {avgFps} fps
          </span>
        </div>
      </div>
    </section>
  );
};
