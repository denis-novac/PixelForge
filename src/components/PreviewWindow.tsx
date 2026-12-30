import React, { useEffect, useRef, useState } from 'react';
import { LayoutGrid, Pause, Play, X } from 'lucide-react';
import { bufferToCanvas, compositeFrame } from '../engine/compositor';
import type { EditorStore } from '../store/useEditorStore';

interface PreviewWindowProps {
  store: EditorStore;
  compactHeader?: boolean;
}

export const PreviewWindow: React.FC<PreviewWindowProps> = ({ store, compactHeader = false }) => {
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
    <section className="shrink-0 bg-[#171a22] flex flex-col">
      <div className="px-3 py-2 border-b border-[#262d3b] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-[12px] font-medium text-[#b8c0d0]">
            {compactHeader ? 'Scale & Tiling' : 'Preview'}
          </h2>
          {activeTag && (
            <button
              type="button"
              onClick={() => store.setActiveTagLoopId(null)}
              title="Stop looping tag"
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#f59e0b]/18 text-[#fbbf24] text-[10px] truncate max-w-[76px]"
            >
              <span className="truncate">{activeTag.name}</span>
              <X className="w-2.5 h-2.5 shrink-0" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewPlaying((p) => !p)}
            disabled={loopLen <= 1}
            title={previewPlaying && loopLen > 1 ? 'Pause live preview' : 'Play live preview'}
            aria-label={previewPlaying && loopLen > 1 ? 'Pause live preview' : 'Play live preview'}
            className={`p-1 rounded transition-colors disabled:opacity-35 ${
              previewPlaying && loopLen > 1
                ? 'text-[#34d399] hover:bg-[#232938]'
                : 'text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2]'
            }`}
          >
            {previewPlaying && loopLen > 1 ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() => setPreviewTile3x3((v) => !v)}
            title="Toggle 3×3 tiled preview"
            aria-label="Toggle 3x3 tiled preview"
            aria-pressed={previewTile3x3}
            className={`p-1 rounded transition-colors ${
              previewTile3x3 ? 'bg-[#f59e0b]/18 text-[#fbbf24]' : 'text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2]'
            }`}
          >
            <LayoutGrid className="w-3 h-3" />
          </button>
          <div className="flex items-center bg-[#12151d] rounded p-0.5 ml-0.5">
            {([1, 2, 4] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => store.setView((v) => ({ ...v, previewScale: s }))}
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] transition-colors ${
                  store.view.previewScale === s
                    ? 'bg-[#282f40] text-[#fbbf24]'
                    : 'text-[#7c869c] hover:text-[#e6eaf2]'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-2.5 flex flex-col gap-1.5">
        <div
          className={`h-[118px] rounded-md ring-1 ring-inset ring-white/[0.06] ${bgClass} flex items-center justify-center overflow-hidden p-2`}
          style={store.view.canvasBgMode === 'solid' ? { backgroundColor: store.view.canvasBgColor } : undefined}
        >
          <canvas
            ref={canvasRef}
            data-testid="mini-preview-canvas"
            className="pixelated max-w-full max-h-full object-contain"
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#7c869c] px-0.5">
          <span>{store.isPlaying ? 'Synced to timeline' : previewPlaying && loopLen > 1 ? 'Looping preview' : 'Paused'}</span>
          <span className="font-mono tabular-nums">
            F{effectiveFrameIdx + 1}/{store.project.frames.length} · {avgFps} fps
          </span>
        </div>
      </div>
    </section>
  );
};
