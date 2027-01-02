import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import {
  buildSpriteSheet,
  canvasToBlob,
  exportAnimatedGifBlob,
  exportFrameSequenceZip,
  packSpriteSheetLayout,
  renderPalettePngCanvas,
  renderSingleFrameCanvas,
} from '../../engine/exporters';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { EditorStore } from '../../store/useEditorStore';
import type { ExportOptions, SpriteSheetLayout } from '../../types/pixel';
import { serializeGplPalette, serializeHexPalette } from '../../utils/color';
import { downloadBlob } from '../../utils/sanitize';
import { serializeProject } from '../../utils/validation';

interface ExportModalProps {
  store: EditorStore;
}

const SCALE_PRESETS = [1, 2, 4, 8, 16];

function formatBytes(bytes: number | null): string {
  if (bytes === null || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ExportModal: React.FC<ExportModalProps> = ({ store }) => {
  const [options, setOptions] = useState<ExportOptions>({
    tab: 'spritesheet',
    singleFormat: 'png',
    scale: 4,
    transparentBg: true,
    bgColor: '#111318',
    animatedFormat: 'gif',
    sheetLayout: 'horizontal',
    sheetColumns: 4,
    sheetPadding: 0,
    sheetMargin: 0,
    includeJson: true,
    tagId: 'all',
    paletteFormat: 'gpl',
  });
  const [busy, setBusy] = useState(false);
  const [estimatedBytes, setEstimatedBytes] = useState<number | null>(null);
  const [animFrameId, setAnimFrameId] = useState<string>(store.activeFrameId);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true);

  const animatedFrames = useMemo(() => {
    if (options.tagId !== 'all') {
      const tag = store.project.tags.find((t) => t.id === options.tagId);
      if (tag) {
        return store.project.frames.slice(
          Math.max(0, tag.from),
          Math.min(store.project.frames.length, tag.to + 1),
        );
      }
    }
    return store.project.frames;
  }, [store.project.frames, store.project.tags, options.tagId]);

  // Real-time animated playback inside the Animated export tab
  useEffect(() => {
    if (options.tab !== 'animated' || animatedFrames.length === 0) return;
    const idx = animatedFrames.findIndex((f) => f.id === animFrameId);
    const currentIdx = idx >= 0 ? idx : 0;
    const current = animatedFrames[currentIdx];
    if (idx < 0) setAnimFrameId(current.id);
    if (animatedFrames.length <= 1) return;

    const timer = window.setTimeout(() => {
      const next = animatedFrames[(currentIdx + 1) % animatedFrames.length];
      if (next) setAnimFrameId(next.id);
    }, Math.max(25, current.durationMs));
    return () => window.clearTimeout(timer);
  }, [options.tab, animatedFrames, animFrameId]);

  const sheetPreview = useMemo(() => {
    if (options.tab !== 'spritesheet') return null;
    try {
      return buildSpriteSheet(store.project, { ...options, scale: Math.min(options.scale, 4) });
    } catch {
      return null;
    }
  }, [store.project, options]);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let src: HTMLCanvasElement | null = null;
    if (options.tab === 'single') {
      src = renderSingleFrameCanvas(
        store.project,
        store.activeFrameId,
        1,
        options.transparentBg,
        options.bgColor,
      );
    } else if (options.tab === 'animated') {
      const targetId = animatedFrames.some((f) => f.id === animFrameId)
        ? animFrameId
        : (animatedFrames[0]?.id ?? store.activeFrameId);
      src = renderSingleFrameCanvas(
        store.project,
        targetId,
        1,
        options.transparentBg,
        options.bgColor,
      );
    } else if (options.tab === 'spritesheet') {
      src = sheetPreview?.canvas ?? null;
    } else if (options.tab === 'palette') {
      src = renderPalettePngCanvas(store.project.palette, 16);
    } else {
      src = renderSingleFrameCanvas(store.project, store.activeFrameId, 1, true, options.bgColor);
    }

    if (!src) return;
    canvas.width = src.width;
    canvas.height = src.height;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, src.width, src.height);
    ctx.drawImage(src, 0, 0);
  }, [store.project, store.activeFrameId, animFrameId, animatedFrames, options, sheetPreview]);

  // Debounced estimated export file size readout
  useEffect(() => {
    let cancelled = false;
    setEstimatedBytes(null);
    const timer = window.setTimeout(async () => {
      try {
        let size = 0;
        if (options.tab === 'single') {
          const mime =
            options.singleFormat === 'webp'
              ? 'image/webp'
              : options.singleFormat === 'jpg'
                ? 'image/jpeg'
                : 'image/png';
          const transparent = options.singleFormat === 'jpg' ? false : options.transparentBg;
          const c = renderSingleFrameCanvas(store.project, store.activeFrameId, options.scale, transparent, options.bgColor);
          const blob = await canvasToBlob(c, mime);
          size = blob.size;
        } else if (options.tab === 'animated') {
          if (store.project.width * store.project.height * options.scale * options.scale * animatedFrames.length > 16_000_000) {
            if (!cancelled) setEstimatedBytes(null);
            return;
          }
          if (options.animatedFormat === 'gif') {
            size = exportAnimatedGifBlob(store.project, options).size;
          } else {
            size = (await exportFrameSequenceZip(store.project, options)).size;
          }
        } else if (options.tab === 'spritesheet') {
          const result = buildSpriteSheet(store.project, options);
          const pngBlob = await canvasToBlob(result.canvas, 'image/png');
          size = pngBlob.size + (options.includeJson ? new Blob([result.metadataJson]).size : 0);
        } else if (options.tab === 'project') {
          size = new Blob([JSON.stringify(serializeProject(store.project))]).size;
        } else if (options.tab === 'palette') {
          if (options.paletteFormat === 'hex') {
            size = new Blob([serializeHexPalette(store.project.palette)]).size;
          } else if (options.paletteFormat === 'gpl') {
            size = new Blob([serializeGplPalette(store.project.palette, store.project.name)]).size;
          } else {
            size = (await canvasToBlob(renderPalettePngCanvas(store.project.palette, 16), 'image/png')).size;
          }
        }
        if (!cancelled) setEstimatedBytes(size);
      } catch {
        if (!cancelled) setEstimatedBytes(null);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [store.project, store.activeFrameId, options, animatedFrames.length]);

  const handleExport = async () => {
    setBusy(true);
    try {
      const stem = store.project.name;
      if (options.tab === 'single') {
        const mime =
          options.singleFormat === 'webp'
            ? 'image/webp'
            : options.singleFormat === 'jpg'
              ? 'image/jpeg'
              : 'image/png';
        const transparent = options.singleFormat === 'jpg' ? false : options.transparentBg;
        const c = renderSingleFrameCanvas(store.project, store.activeFrameId, options.scale, transparent, options.bgColor);
        const blob = await canvasToBlob(c, mime);
        downloadBlob(blob, `${stem}_frame${store.activeFrameIndex + 1}`, options.singleFormat);
        store.showToast(`Exported ${options.singleFormat.toUpperCase()} image`, 'success');
      } else if (options.tab === 'animated') {
        if (options.animatedFormat === 'gif') {
          const blob = exportAnimatedGifBlob(store.project, options);
          downloadBlob(blob, stem, 'gif');
          store.showToast('Exported animated GIF', 'success');
        } else {
          const blob = await exportFrameSequenceZip(store.project, options);
          downloadBlob(blob, `${stem}_frames`, 'zip');
          store.showToast('Exported frame sequence ZIP', 'success');
        }
      } else if (options.tab === 'spritesheet') {
        const result = buildSpriteSheet(store.project, options);
        const pngBlob = await canvasToBlob(result.canvas, 'image/png');
        downloadBlob(pngBlob, `${stem}_sheet`, 'png');
        if (options.includeJson) {
          const jsonBlob = new Blob([result.metadataJson], { type: 'application/json' });
          window.setTimeout(() => {
            downloadBlob(jsonBlob, `${stem}_sheet`, 'json');
          }, 220);
        }
        store.showToast(
          options.includeJson ? 'Exported sprite sheet PNG + JSON' : 'Exported sprite sheet PNG',
          'success',
        );
      } else if (options.tab === 'project') {
        const json = JSON.stringify(serializeProject(store.project));
        downloadBlob(new Blob([json], { type: 'application/json' }), `${stem}.pxproj`, 'json');
        store.showToast('Exported project backup', 'success');
      } else if (options.tab === 'palette') {
        if (options.paletteFormat === 'hex') {
          const text = serializeHexPalette(store.project.palette);
          downloadBlob(new Blob([text], { type: 'text/plain' }), `${stem}_palette`, 'hex');
        } else if (options.paletteFormat === 'gpl') {
          const text = serializeGplPalette(store.project.palette, store.project.name);
          downloadBlob(new Blob([text], { type: 'text/plain' }), `${stem}_palette`, 'gpl');
        } else {
          const c = renderPalettePngCanvas(store.project.palette, 16);
          const blob = await canvasToBlob(c, 'image/png');
          downloadBlob(blob, `${stem}_palette`, 'png');
        }
        store.showToast(`Exported .${options.paletteFormat} palette`, 'success');
      }
    } catch (err) {
      store.showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: ExportOptions['tab']; label: string; shortLabel: string }> = [
    { id: 'single', label: 'Single Image', shortLabel: 'Image' },
    { id: 'animated', label: 'Animated', shortLabel: 'Animated' },
    { id: 'spritesheet', label: 'Sprite Sheet', shortLabel: 'Sheet' },
    { id: 'project', label: 'Project', shortLabel: 'Project' },
    { id: 'palette', label: 'Palette', shortLabel: 'Palette' },
  ];

  const exactSheetDims = useMemo(() => {
    if (options.tab !== 'spritesheet') return null;
    const frameCount = Math.max(1, animatedFrames.length);
    return packSpriteSheetLayout(
      frameCount,
      store.project.width * options.scale,
      store.project.height * options.scale,
      options.sheetLayout,
      options.sheetColumns,
      options.sheetPadding,
      options.sheetMargin,
    );
  }, [
    options.tab,
    options.scale,
    options.sheetLayout,
    options.sheetColumns,
    options.sheetPadding,
    options.sheetMargin,
    animatedFrames.length,
    store.project.width,
    store.project.height,
  ]);

  const outW =
    options.tab === 'spritesheet' && exactSheetDims
      ? exactSheetDims.sheetW
      : store.project.width * options.scale;
  const outH =
    options.tab === 'spritesheet' && exactSheetDims
      ? exactSheetDims.sheetH
      : store.project.height * options.scale;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) store.setActiveModal(null);
      }}
    >
      <div
        ref={dialogRef}
        className="dialog-enter w-full max-w-3xl bg-[#191d27] border border-[#2f3749] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="px-4 py-3 bg-[#1f2430] border-b border-[#2a3142] flex items-center justify-between">
          <h2 id="export-modal-title" className="font-semibold text-[#e5e9f0] text-[14px]">
            Export Sprite &amp; Assets
          </h2>
          <button
            type="button"
            aria-label="Close export modal"
            onClick={() => store.setActiveModal(null)}
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Tabs */}
        <div className="px-2 sm:px-4 pt-2 border-b border-[#2d3444] flex items-center justify-between sm:justify-start gap-0.5 sm:gap-1 overflow-x-auto bg-[#161922]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setOptions((o) => ({ ...o, tab: t.id }))}
              className={`px-2 sm:px-3 py-2 text-[11.5px] sm:text-[12px] font-medium border-b-2 transition-colors whitespace-nowrap ${
                options.tab === t.id
                  ? 'border-[#f59e0b] text-[#fbbf24]'
                  : 'border-transparent text-[#8c96a8] hover:text-[#e5e9f0]'
              }`}
            >
              <span className="sm:hidden">{t.shortLabel}</span>
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr] gap-5 overflow-y-auto studio-scroll">
          {/* Controls */}
          <div className="flex flex-col gap-3.5">
            {options.tab === 'single' && (
              <div>
                <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">Format</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['png', 'webp', 'jpg'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setOptions((o) => ({ ...o, singleFormat: fmt }))}
                      className={`py-1.5 rounded border text-[12px] uppercase font-mono transition-colors ${
                        options.singleFormat === fmt
                          ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                          : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                      }`}
                    >
                      .{fmt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {options.tab === 'animated' && (
              <div>
                <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">Animation Format</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, animatedFormat: 'gif' }))}
                    className={`py-2 px-3 rounded border text-[12px] text-left transition-colors ${
                      options.animatedFormat === 'gif'
                        ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                        : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                    }`}
                  >
                    <div className="font-semibold">Animated GIF</div>
                    <div className="text-[10px] text-[#8c96a8]">Exact delays &amp; transparency</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOptions((o) => ({ ...o, animatedFormat: 'zip' }))}
                    className={`py-2 px-3 rounded border text-[12px] text-left transition-colors ${
                      options.animatedFormat === 'zip'
                        ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                        : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                    }`}
                  >
                    <div className="font-semibold">PNG Sequence (.ZIP)</div>
                    <div className="text-[10px] text-[#8c96a8]">sprite_001.png, sprite_002...</div>
                  </button>
                </div>
              </div>
            )}

            {options.tab === 'spritesheet' && (
              <>
                <div>
                  <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">Sheet Layout</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'horizontal', label: 'Horizontal' },
                        { id: 'vertical', label: 'Vertical' },
                        { id: 'grid', label: 'Grid' },
                      ] as Array<{ id: SpriteSheetLayout; label: string }>
                    ).map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => setOptions((o) => ({ ...o, sheetLayout: l.id }))}
                        className={`py-1.5 rounded border text-[12px] transition-colors ${
                          options.sheetLayout === l.id
                            ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                            : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                        }`}
                      >
                        {l.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {options.sheetLayout === 'grid' && (
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-[#8c96a8]">Columns</span>
                      <input
                        type="number"
                        min={1}
                        max={32}
                        value={options.sheetColumns}
                        onChange={(e) => setOptions((o) => ({ ...o, sheetColumns: Math.max(1, Number(e.target.value) || 1) }))}
                        className="bg-[#111318] border border-[#2d3444] rounded px-2 py-1 font-mono text-[#e5e9f0]"
                      />
                    </label>
                  )}
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#8c96a8]">Padding (px)</span>
                    <input
                      type="number"
                      min={0}
                      max={32}
                      value={options.sheetPadding}
                      onChange={(e) => setOptions((o) => ({ ...o, sheetPadding: Math.max(0, Number(e.target.value) || 0) }))}
                      className="bg-[#111318] border border-[#2d3444] rounded px-2 py-1 font-mono text-[#e5e9f0]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#8c96a8]">Margin (px)</span>
                    <input
                      type="number"
                      min={0}
                      max={32}
                      value={options.sheetMargin}
                      onChange={(e) => setOptions((o) => ({ ...o, sheetMargin: Math.max(0, Number(e.target.value) || 0) }))}
                      className="bg-[#111318] border border-[#2d3444] rounded px-2 py-1 font-mono text-[#e5e9f0]"
                    />
                  </label>
                </div>

                <label className="flex items-center gap-2 text-[12px] text-[#e5e9f0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={options.includeJson}
                    onChange={(e) => setOptions((o) => ({ ...o, includeJson: e.target.checked }))}
                    className="accent-[#f59e0b]"
                  />
                  Include Aseprite-compatible JSON metadata (Godot / Phaser / PixiJS)
                </label>
              </>
            )}

            {(options.tab === 'animated' || options.tab === 'spritesheet') && store.project.tags.length > 0 && (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#8c96a8]">Animation Range</span>
                <select
                  value={options.tagId}
                  onChange={(e) => setOptions((o) => ({ ...o, tagId: e.target.value }))}
                  className="bg-[#111318] border border-[#2d3444] rounded px-2 py-1.5 text-[#e5e9f0] text-[12px]"
                >
                  <option value="all">All Frames ({store.project.frames.length})</option>
                  {store.project.tags.map((t) => (
                    <option key={t.id} value={t.id}>
                      Tag: {t.name} (frames {t.from + 1}–{t.to + 1})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {(options.tab === 'single' || options.tab === 'animated' || options.tab === 'spritesheet') && (
              <>
                <div>
                  <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">
                    Nearest-Neighbor Scale
                  </span>
                  <div className="flex items-center gap-1.5">
                    {SCALE_PRESETS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setOptions((o) => ({ ...o, scale: s }))}
                        className={`flex-1 py-1 rounded border font-mono text-[12px] transition-colors ${
                          options.scale === s
                            ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                            : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>

                {!(options.tab === 'single' && options.singleFormat === 'jpg') && (
                  <label className="flex items-center gap-2 text-[12px] text-[#e5e9f0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={options.transparentBg}
                      onChange={(e) => setOptions((o) => ({ ...o, transparentBg: e.target.checked }))}
                      className="accent-[#f59e0b]"
                    />
                    Transparent background
                  </label>
                )}

                {(!options.transparentBg || (options.tab === 'single' && options.singleFormat === 'jpg')) && (
                  <label className="flex items-center gap-2 text-[12px] text-[#8c96a8]">
                    <span>Background Color</span>
                    <input
                      type="color"
                      value={options.bgColor}
                      onChange={(e) => setOptions((o) => ({ ...o, bgColor: e.target.value }))}
                      className="w-8 h-6 bg-transparent border border-[#2d3444] rounded cursor-pointer"
                    />
                    <span className="font-mono text-[#e5e9f0]">{options.bgColor}</span>
                  </label>
                )}
              </>
            )}

            {options.tab === 'project' && (
              <div className="p-3 rounded border border-[#2d3444] bg-[#111318] text-[12px] text-[#c3cad6] leading-relaxed">
                Downloads a self-contained <span className="font-mono text-[#fbbf24]">.pxproj.json</span> backup
                preserving canvas dimensions, all layers, opacity/lock states, frame durations, animation tags, and palette.
                Everything stays strictly on your device.
              </div>
            )}

            {options.tab === 'palette' && (
              <div>
                <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">Palette Format</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['hex', 'gpl', 'png'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setOptions((o) => ({ ...o, paletteFormat: fmt }))}
                      className={`py-2 rounded border font-mono uppercase text-[12px] transition-colors ${
                        options.paletteFormat === fmt
                          ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                          : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                      }`}
                    >
                      .{fmt}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Live Preview */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] text-[#8c96a8]">
              <span>
                {options.tab === 'animated' ? 'Live Animated Preview' : 'Live Preview'}
              </span>
              {options.tab !== 'project' && options.tab !== 'palette' && (
                <span className="font-mono tabular-nums text-[#e5e9f0]">
                  {outW}×{outH} px
                  {estimatedBytes !== null && (
                    <span className="text-[#8c96a8]"> · ~{formatBytes(estimatedBytes)}</span>
                  )}
                </span>
              )}
              {(options.tab === 'project' || options.tab === 'palette') && estimatedBytes !== null && (
                <span className="font-mono tabular-nums text-[#e5e9f0]">
                  ~{formatBytes(estimatedBytes)}
                </span>
              )}
            </div>
            <div className="h-52 rounded border border-[#2d3444] checker-bg flex items-center justify-center p-3 overflow-hidden">
              <canvas
                ref={previewRef}
                className={`pixelated object-contain ${
                  options.tab === 'spritesheet' ? 'max-w-full max-h-full' : 'w-full h-full'
                }`}
              />
            </div>

            {options.tab === 'spritesheet' && options.includeJson && sheetPreview && (
              <pre className="h-28 overflow-auto studio-scroll p-2 rounded border border-[#2d3444] bg-[#111318] font-mono text-[10px] text-[#9fb0c8]">
                {sheetPreview.metadataJson}
              </pre>
            )}
          </div>
        </div>

        <div className="px-4 py-3 bg-[#1f2430] border-t border-[#2a3142] flex items-center justify-between gap-2">
          <div className="text-[11px] text-[#7c869c]">
            Exported locally in your browser · no uploads
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => store.setActiveModal(null)}
              className="px-3 py-1.5 rounded border border-[#2d3444] text-[#c3cad6] hover:text-[#e5e9f0] text-[12px]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExport()}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111318] font-semibold text-[12px] disabled:opacity-50 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              {busy ? 'Exporting...' : 'Download Export'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
