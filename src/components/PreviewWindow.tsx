import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { bufferToCanvas, compositeFrame } from '../engine/compositor';
import type { EditorStore } from '../store/useEditorStore';

interface PreviewWindowProps {
  store: EditorStore;
}

export const PreviewWindow: React.FC<PreviewWindowProps> = ({ store }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [previewFrameIdx, setPreviewFrameIdx] = useState(0);

  const frameCount = store.project.frames.length;

  useEffect(() => {
    if (previewFrameIdx >= frameCount) {
      setPreviewFrameIdx(0);
    }
  }, [frameCount, previewFrameIdx]);

  // Independent real-time mini animation playback so the artist sees motion while painting.
  useEffect(() => {
    if (!previewPlaying || frameCount <= 1 || store.isPlaying) return;
    const delay = Math.max(20, store.project.frames[previewFrameIdx]?.durationMs ?? 150);
    const timer = window.setTimeout(() => {
      setPreviewFrameIdx((idx) => (idx + 1) % frameCount);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [previewPlaying, previewFrameIdx, frameCount, store.project.frames, store.isPlaying]);

  const effectiveFrameIdx = store.isPlaying
    ? Math.max(0, store.activeFrameIndex)
    : previewPlaying && frameCount > 1
      ? previewFrameIdx % frameCount
      : Math.max(0, store.activeFrameIndex);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const frame = store.project.frames[effectiveFrameIdx];
    if (!frame) return;

    const scale = store.view.previewScale;
    const w = store.project.width;
    const h = store.project.height;
    canvas.width = w * scale;
    canvas.height = h * scale;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const buf = compositeFrame(store.project, frame.id);
    const src = bufferToCanvas(buf, w, h);
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  }, [store.project, effectiveFrameIdx, store.view.previewScale, store.canvasRevision]);

  const avgFps = (() => {
    const totalMs = store.project.frames.reduce((acc, f) => acc + f.durationMs, 0);
    if (totalMs <= 0) return 0;
    return Math.round((store.project.frames.length / (totalMs / 1000)) * 10) / 10;
  })();

  return (
    <section className="shrink-0 bg-[#191c24] flex flex-col">
      <div className="px-3 py-1.5 border-b border-[#2d3444] flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#8c96a8]">
          Preview
        </h2>
        <div className="flex items-center gap-1">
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
        <div className="h-36 rounded border border-[#2d3444] checker-bg flex items-center justify-center overflow-hidden p-2">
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
            disabled={frameCount <= 1}
            className={`flex items-center gap-1.5 px-2 py-0.5 rounded border transition-colors ${
              previewPlaying && frameCount > 1
                ? 'border-[#10b981]/60 bg-[#10b981]/15 text-[#34d399]'
                : 'border-[#2d3444] bg-[#212631] text-[#c3cad6] hover:text-[#e5e9f0]'
            } disabled:opacity-40`}
          >
            {previewPlaying && frameCount > 1 ? (
              <Pause className="w-3 h-3" />
            ) : (
              <Play className="w-3 h-3" />
            )}
            <span>{previewPlaying && frameCount > 1 ? 'Live' : 'Paused'}</span>
          </button>

          <span className="font-mono tabular-nums">
            F{effectiveFrameIdx + 1}/{frameCount} · {avgFps} fps
          </span>
        </div>
      </div>
    </section>
  );
};
