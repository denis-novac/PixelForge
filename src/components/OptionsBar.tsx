import React from 'react';
import { FlipHorizontal2, FlipVertical2, Grid, LayoutGrid, Ruler, Sparkles } from 'lucide-react';
import type { EditorStore } from '../store/useEditorStore';
import type { CanvasBgMode, DitherPattern, TileMode } from '../types/pixel';

interface OptionsBarProps {
  store: EditorStore;
}

export const OptionsBar: React.FC<OptionsBarProps> = ({ store }) => {
  const { activeTool, toolOptions, setToolOptions, view, setView } = store;

  const showBrush =
    activeTool === 'pencil' ||
    activeTool === 'eraser' ||
    activeTool === 'line' ||
    activeTool === 'rect' ||
    activeTool === 'ellipse' ||
    activeTool === 'shade';

  const showShape = activeTool === 'rect' || activeTool === 'ellipse';
  const showFill = activeTool === 'bucket' || activeTool === 'wand';

  const setOpt = <K extends keyof typeof toolOptions>(key: K, value: (typeof toolOptions)[K]) => {
    setToolOptions((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="h-9 shrink-0 bg-[#212631] border-b border-[#2d3444] px-3 flex items-center justify-between gap-3 overflow-x-auto studio-scroll select-none text-[12px]">
      <div className="flex items-center gap-2.5 shrink-0">
        <span className="font-semibold text-[#fbbf24] capitalize tracking-wide min-w-[50px]">
          {activeTool === 'rect' ? 'Rectangle' : activeTool === 'wand' ? 'Magic Wand' : activeTool}
        </span>

        <div className="w-px h-4 bg-[#2d3444]" />

        {showBrush && (
          <>
            <label className="flex items-center gap-1.5 text-[#8c96a8]">
              <span>Size</span>
              <input
                type="number"
                min={1}
                max={16}
                value={toolOptions.brushSize}
                onChange={(e) => setOpt('brushSize', Math.max(1, Math.min(16, Number(e.target.value) || 1)))}
                className="w-11 bg-[#111318] border border-[#2d3444] rounded px-1 py-0.5 font-mono tabular-nums text-[#e5e9f0] text-center"
              />
            </label>

            {toolOptions.brushSize > 1 && (
              <div className="flex items-center bg-[#111318] border border-[#2d3444] rounded p-0.5">
                {(['square', 'round'] as const).map((shape) => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() => setOpt('brushShape', shape)}
                    className={`px-2 py-0.5 rounded text-[11px] capitalize transition-colors ${
                      toolOptions.brushShape === shape
                        ? 'bg-[#29303e] text-[#fbbf24]'
                        : 'text-[#8c96a8] hover:text-[#e5e9f0]'
                    }`}
                  >
                    {shape}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {(showBrush || activeTool === 'bucket') && (
          <label className="flex items-center gap-1.5 text-[#8c96a8]">
            <span className="hidden sm:inline">Opacity</span>
            <input
              type="range"
              min={16}
              max={255}
              aria-label="Brush opacity"
              value={toolOptions.opacity}
              onChange={(e) => setOpt('opacity', Number(e.target.value))}
              className="w-14 sm:w-16 accent-[#f59e0b]"
            />
            <span className="font-mono tabular-nums text-[#e5e9f0] w-8 text-right">
              {Math.round((toolOptions.opacity / 255) * 100)}%
            </span>
          </label>
        )}

        {activeTool === 'pencil' && (
          <>
            <button
              type="button"
              onClick={() => setOpt('pixelPerfect', !toolOptions.pixelPerfect)}
              aria-pressed={toolOptions.pixelPerfect}
              className={`px-2 py-0.5 rounded border text-[11px] transition-colors whitespace-nowrap ${
                toolOptions.pixelPerfect
                  ? 'border-[#f59e0b]/70 bg-[#f59e0b]/15 text-[#fbbf24]'
                  : 'border-[#2d3444] bg-[#191c24] text-[#8c96a8] hover:text-[#e5e9f0]'
              }`}
            >
              Pixel-Perfect
            </button>

            <label className="flex items-center gap-1 text-[#8c96a8]">
              <span>Dither</span>
              <select
                value={toolOptions.ditherPattern}
                onChange={(e) => setOpt('ditherPattern', e.target.value as DitherPattern)}
                className="bg-[#111318] border border-[#2d3444] rounded px-1.5 py-0.5 text-[#e5e9f0] text-[11px]"
              >
                <option value="none">None</option>
                <option value="checker2x2">2×2</option>
                <option value="bayer4x4">Bayer 4×4</option>
              </select>
            </label>
          </>
        )}

        {showShape && (
          <div className="flex items-center bg-[#111318] border border-[#2d3444] rounded p-0.5">
            {(['outline', 'filled'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setOpt('shapeMode', mode)}
                className={`px-2 py-0.5 rounded text-[11px] capitalize transition-colors ${
                  toolOptions.shapeMode === mode
                    ? 'bg-[#29303e] text-[#fbbf24]'
                    : 'text-[#8c96a8] hover:text-[#e5e9f0]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        )}

        {showFill && (
          <>
            <button
              type="button"
              onClick={() => setOpt('fillContiguous', !toolOptions.fillContiguous)}
              aria-pressed={toolOptions.fillContiguous}
              className={`px-2 py-0.5 rounded border text-[11px] transition-colors whitespace-nowrap ${
                toolOptions.fillContiguous
                  ? 'border-[#f59e0b]/70 bg-[#f59e0b]/15 text-[#fbbf24]'
                  : 'border-[#2d3444] bg-[#191c24] text-[#8c96a8] hover:text-[#e5e9f0]'
              }`}
            >
              {toolOptions.fillContiguous ? 'Contiguous' : 'Global Replace'}
            </button>
            <label className="flex items-center gap-1.5 text-[#8c96a8]">
              <span>Tolerance</span>
              <input
                type="range"
                min={0}
                max={128}
                value={toolOptions.fillTolerance}
                onChange={(e) => setOpt('fillTolerance', Number(e.target.value))}
                className="w-16 accent-[#f59e0b]"
              />
              <span className="font-mono tabular-nums text-[#e5e9f0] w-6 text-right">
                {toolOptions.fillTolerance}
              </span>
            </label>
          </>
        )}

        {activeTool === 'shade' && (
          <>
            <div className="flex items-center bg-[#111318] border border-[#2d3444] rounded p-0.5">
              {(['lighten', 'darken'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setOpt('shadeMode', m)}
                  className={`px-2 py-0.5 rounded text-[11px] capitalize transition-colors ${
                    toolOptions.shadeMode === m
                      ? 'bg-[#29303e] text-[#fbbf24]'
                      : 'text-[#8c96a8] hover:text-[#e5e9f0]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-[#8c96a8]">
              <span>Step</span>
              <input
                type="range"
                min={4}
                max={32}
                value={toolOptions.shadeStrength}
                onChange={(e) => setOpt('shadeStrength', Number(e.target.value))}
                className="w-14 accent-[#f59e0b]"
              />
              <span className="font-mono tabular-nums text-[#e5e9f0] w-7 text-right">
                {toolOptions.shadeStrength}%
              </span>
            </label>
          </>
        )}

        {activeTool === 'eyedropper' && (
          <button
            type="button"
            onClick={() => setOpt('sampleAllLayers', !toolOptions.sampleAllLayers)}
            className={`px-2 py-0.5 rounded border text-[11px] transition-colors whitespace-nowrap ${
              toolOptions.sampleAllLayers
                ? 'border-[#f59e0b]/70 bg-[#f59e0b]/15 text-[#fbbf24]'
                : 'border-[#2d3444] bg-[#191c24] text-[#8c96a8] hover:text-[#e5e9f0]'
            }`}
          >
            {toolOptions.sampleAllLayers ? 'All Layers' : 'Active Layer'}
          </button>
        )}

        {activeTool === 'marquee' && store.selection && (
          <button
            type="button"
            onClick={store.clearSelection}
            className="px-2 py-0.5 rounded border border-[#2d3444] bg-[#191c24] text-[#c3cad6] hover:text-[#fbbf24] text-[11px]"
          >
            Clear Selection
          </button>
        )}
      </div>

      {/* Right side: Quick Effects, Symmetry, Seamless Tile, 3x3 Preview, Rulers & Canvas Background */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            store.setEffectsTab('outline');
            store.setActiveModal('effects');
          }}
          title="Auto-Outline, Drop Shadow & Color Replace"
          className="px-2 py-0.5 rounded border border-[#2d3444] bg-[#191c24] text-[#c3cad6] hover:border-[#f59e0b]/60 hover:text-[#fbbf24] text-[11px] flex items-center gap-1 transition-colors whitespace-nowrap"
        >
          <Sparkles className="w-3 h-3" />
          <span>Effects</span>
        </button>

        <div className="w-px h-4 bg-[#2d3444]" />

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setOpt('mirrorX', !toolOptions.mirrorX)}
            aria-label="Mirror X symmetry"
            aria-pressed={toolOptions.mirrorX}
            title="Horizontal Mirror Symmetry"
            className={`p-1 rounded border transition-colors ${
              toolOptions.mirrorX
                ? 'border-[#f59e0b]/70 bg-[#f59e0b]/15 text-[#fbbf24]'
                : 'border-transparent text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setOpt('mirrorY', !toolOptions.mirrorY)}
            aria-label="Mirror Y symmetry"
            aria-pressed={toolOptions.mirrorY}
            title="Vertical Mirror Symmetry"
            className={`p-1 rounded border transition-colors ${
              toolOptions.mirrorY
                ? 'border-[#f59e0b]/70 bg-[#f59e0b]/15 text-[#fbbf24]'
                : 'border-transparent text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]'
            }`}
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <label className="flex items-center gap-1 text-[11px] text-[#8c96a8]">
          <Grid className="w-3.5 h-3.5" />
          <select
            aria-label="Seamless tile wrap mode"
            value={toolOptions.tileMode}
            onChange={(e) => setOpt('tileMode', e.target.value as TileMode)}
            className="bg-[#111318] border border-[#2d3444] rounded px-1 py-0.5 text-[#e5e9f0] text-[11px]"
          >
            <option value="none">Wrap Off</option>
            <option value="x">Wrap X</option>
            <option value="y">Wrap Y</option>
            <option value="xy">Wrap XY</option>
          </select>
        </label>

        <button
          type="button"
          onClick={() => setView((v) => ({ ...v, tilePreview3x3: !v.tilePreview3x3 }))}
          aria-pressed={view.tilePreview3x3}
          aria-label="Toggle 3x3 tile preview"
          title="Live 3×3 Seamless Tile Preview"
          className={`p-1 rounded border transition-colors ${
            view.tilePreview3x3
              ? 'border-[#f59e0b]/70 bg-[#f59e0b]/15 text-[#fbbf24]'
              : 'border-transparent text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setView((v) => ({ ...v, showRulers: !v.showRulers }))}
          aria-pressed={view.showRulers}
          aria-label="Toggle pixel rulers"
          title="Toggle Pixel Rulers"
          className={`p-1 rounded border transition-colors ${
            view.showRulers
              ? 'border-[#f59e0b]/70 bg-[#f59e0b]/15 text-[#fbbf24]'
              : 'border-transparent text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]'
          }`}
        >
          <Ruler className="w-3.5 h-3.5" />
        </button>

        <label className="flex items-center gap-1 text-[11px] text-[#8c96a8]">
          <select
            aria-label="Canvas transparency background"
            value={view.canvasBgMode}
            onChange={(e) => setView((v) => ({ ...v, canvasBgMode: e.target.value as CanvasBgMode }))}
            className="bg-[#111318] border border-[#2d3444] rounded px-1 py-0.5 text-[#e5e9f0] text-[11px]"
          >
            <option value="dark">Dark BG</option>
            <option value="light">Light BG</option>
            <option value="gray">Gray BG</option>
            <option value="solid">Solid BG</option>
          </select>
        </label>
        {view.canvasBgMode === 'solid' && (
          <input
            type="color"
            aria-label="Solid canvas background color"
            value={view.canvasBgColor}
            onChange={(e) => setView((v) => ({ ...v, canvasBgColor: e.target.value }))}
            className="w-6 h-5 bg-transparent border border-[#2d3444] rounded cursor-pointer"
          />
        )}
      </div>
    </div>
  );
};
