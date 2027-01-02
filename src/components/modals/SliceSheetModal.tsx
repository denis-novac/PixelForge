import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Grid3x3, Upload, X } from 'lucide-react';
import { sliceSpriteSheetFrames } from '../../engine/adjustments';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { pickAndDecodeImageFile } from '../../store/fileIO';
import type { EditorStore } from '../../store/useEditorStore';

interface SliceSheetModalProps {
  store: EditorStore;
}

interface LoadedSheet {
  name: string;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
}

export const SliceSheetModal: React.FC<SliceSheetModalProps> = ({ store }) => {
  const [sheet, setSheet] = useState<LoadedSheet | null>(null);
  const [cellWidth, setCellWidth] = useState(32);
  const [cellHeight, setCellHeight] = useState(32);
  const [marginX, setMarginX] = useState(0);
  const [marginY, setMarginY] = useState(0);
  const [spacingX, setSpacingX] = useState(0);
  const [spacingY, setSpacingY] = useState(0);
  const [skipEmpty, setSkipEmpty] = useState(true);
  const [fps, setFps] = useState(8);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  useFocusTrap(dialogRef, true);

  const handlePickFile = async () => {
    setError(null);
    const res = await pickAndDecodeImageFile();
    if (!res.ok) {
      if (!res.cancelled) setError(res.error);
      return;
    }
    setSheet({
      name: res.name,
      width: res.width,
      height: res.height,
      pixels: res.pixels,
    });
    // Sensible auto-guess for horizontal strips or square sheets
    const guessedSize = res.height <= 128 ? res.height : Math.min(64, res.width);
    setCellWidth(Math.max(1, guessedSize));
    setCellHeight(Math.max(1, guessedSize));
  };

  const gridSummary = useMemo(() => {
    if (!sheet) return { cols: 0, rows: 0, total: 0 };
    const cw = Math.max(1, cellWidth);
    const ch = Math.max(1, cellHeight);
    let cols = 0;
    for (let x = marginX; x + cw <= sheet.width; x += cw + spacingX) cols++;
    let rows = 0;
    for (let y = marginY; y + ch <= sheet.height; y += ch + spacingY) rows++;
    return { cols, rows, total: Math.min(128, cols * rows) };
  }, [sheet, cellWidth, cellHeight, marginX, marginY, spacingX, spacingY]);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !sheet) return;
    canvas.width = sheet.width;
    canvas.height = sheet.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, sheet.width, sheet.height);
    const img = new ImageData(new Uint8ClampedArray(sheet.pixels), sheet.width, sheet.height);
    ctx.putImageData(img, 0, 0);

    // Overlay slice cell rectangles
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.92)';
    ctx.lineWidth = Math.max(1, Math.round(Math.max(sheet.width, sheet.height) / 140));
    const cw = Math.max(1, cellWidth);
    const ch = Math.max(1, cellHeight);
    for (let y = marginY; y + ch <= sheet.height; y += ch + spacingY) {
      for (let x = marginX; x + cw <= sheet.width; x += cw + spacingX) {
        ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
      }
    }
  }, [sheet, cellWidth, cellHeight, marginX, marginY, spacingX, spacingY]);

  const handleImport = () => {
    if (!sheet) return;
    const frames = sliceSpriteSheetFrames(sheet.pixels, sheet.width, sheet.height, {
      cellWidth,
      cellHeight,
      marginX,
      marginY,
      spacingX,
      spacingY,
      skipEmpty,
    });
    if (frames.length === 0) {
      setError('No non-empty frames matched those slice dimensions.');
      return;
    }
    const durationMs = Math.max(20, Math.round(1000 / Math.max(1, fps)));
    store.importSpriteSheetProject(sheet.name, cellWidth, cellHeight, frames, durationMs);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="slice-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) store.setActiveModal(null);
      }}
    >
      <div
        ref={dialogRef}
        className="dialog-enter w-full max-w-2xl bg-[#191d27] border border-[#2f3749] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="px-4 py-3 bg-[#1f2430] border-b border-[#2a3142] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Grid3x3 className="w-4 h-4 text-[#fbbf24]" />
            <h2 id="slice-modal-title" className="font-semibold text-[#e6eaf2] text-[14px]">
              Import Sprite Sheet
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close sprite sheet importer"
            onClick={() => store.setActiveModal(null)}
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-[0.95fr_1.05fr] gap-5 overflow-y-auto studio-scroll">
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => void handlePickFile()}
              className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-[#3b4459] bg-[#13161e] px-3 py-2.5 text-[12px] font-medium text-[#e5e9f0] transition-colors hover:border-[#f59e0b] hover:text-[#fbbf24]"
            >
              <Upload className="w-4 h-4" />
              {sheet ? `Replace Sheet (${sheet.name})` : 'Choose PNG / WebP / JPG Sheet'}
            </button>

            {error && (
              <p className="rounded border border-[#ef4444]/40 bg-[#ef4444]/10 px-2.5 py-1.5 text-[11px] text-[#fca5a5]">
                {error}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[#8c96a8]">Cell Width (px)</span>
                <input
                  type="number"
                  min={1}
                  max={512}
                  value={cellWidth}
                  onChange={(e) => setCellWidth(Math.max(1, Math.min(512, Number(e.target.value) || 1)))}
                  className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[12px] text-[#e5e9f0]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[#8c96a8]">Cell Height (px)</span>
                <input
                  type="number"
                  min={1}
                  max={512}
                  value={cellHeight}
                  onChange={(e) => setCellHeight(Math.max(1, Math.min(512, Number(e.target.value) || 1)))}
                  className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[12px] text-[#e5e9f0]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[#8c96a8]">Margin X (px)</span>
                <input
                  type="number"
                  min={0}
                  max={256}
                  value={marginX}
                  onChange={(e) => setMarginX(Math.max(0, Math.min(256, Number(e.target.value) || 0)))}
                  className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[12px] text-[#e5e9f0]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[#8c96a8]">Margin Y (px)</span>
                <input
                  type="number"
                  min={0}
                  max={256}
                  value={marginY}
                  onChange={(e) => setMarginY(Math.max(0, Math.min(256, Number(e.target.value) || 0)))}
                  className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[12px] text-[#e5e9f0]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[#8c96a8]">Spacing X (px)</span>
                <input
                  type="number"
                  min={0}
                  max={256}
                  value={spacingX}
                  onChange={(e) => setSpacingX(Math.max(0, Math.min(256, Number(e.target.value) || 0)))}
                  className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[12px] text-[#e5e9f0]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-[#8c96a8]">Spacing Y (px)</span>
                <input
                  type="number"
                  min={0}
                  max={256}
                  value={spacingY}
                  onChange={(e) => setSpacingY(Math.max(0, Math.min(256, Number(e.target.value) || 0)))}
                  className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[12px] text-[#e5e9f0]"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <div className="flex justify-between text-[11px] text-[#8c96a8]">
                <span>Playback Speed</span>
                <span className="font-mono text-[#e5e9f0] tabular-nums">{fps} FPS</span>
              </div>
              <input
                type="range"
                min={1}
                max={30}
                value={fps}
                onChange={(e) => setFps(Number(e.target.value))}
                className="accent-[#f59e0b] touch-slider"
              />
            </label>

            <label className="flex items-center gap-2 text-[12px] text-[#e5e9f0] cursor-pointer">
              <input
                type="checkbox"
                checked={skipEmpty}
                onChange={(e) => setSkipEmpty(e.target.checked)}
                className="accent-[#f59e0b]"
              />
              Skip completely transparent cells
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] text-[#8c96a8]">
              <span>Slice Preview</span>
              {sheet && (
                <span className="font-mono tabular-nums text-[#fbbf24]">
                  {gridSummary.cols}×{gridSummary.rows} ({gridSummary.total} cell{gridSummary.total === 1 ? '' : 's'})
                </span>
              )}
            </div>
            <div className="h-60 rounded-lg border border-[#2d3444] checker-bg flex items-center justify-center p-3 overflow-hidden">
              {sheet ? (
                <canvas
                  ref={previewRef}
                  className="pixelated w-full h-full object-contain"
                />
              ) : (
                <p className="text-xs text-[#7c869c] text-center px-4">
                  Select a sprite sheet PNG to preview the slice grid and import its frames into a new animated project.
                </p>
              )}
            </div>
            {sheet && (
              <p className="text-[11px] text-[#8c96a8] font-mono tabular-nums">
                Source image: {sheet.width}×{sheet.height} px
              </p>
            )}
          </div>
        </div>

        <div className="px-4 py-3 bg-[#212631] border-t border-[#2d3444] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => store.setActiveModal(null)}
            className="px-3 py-1.5 rounded border border-[#2d3444] text-[#c3cad6] hover:text-[#e5e9f0] text-[12px]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!sheet || gridSummary.total === 0}
            onClick={handleImport}
            className="px-4 py-1.5 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] disabled:opacity-45 disabled:pointer-events-none text-[#111318] font-semibold text-[12px] transition-colors"
          >
            Import as Sprite
          </button>
        </div>
      </div>
    </div>
  );
};
