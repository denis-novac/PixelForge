import React from 'react';
import {
  Blend,
  FlipHorizontal2,
  FlipVertical2,
  Grid,
  LayoutGrid,
  Minus,
  Plus,
  Ruler,
  SlidersHorizontal,
} from 'lucide-react';
import type { EditorStore } from '../store/useEditorStore';
import type { CanvasBgMode, DitherPattern, SelectionCombineMode, SelectionShape, TileMode } from '../types/pixel';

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
    <div className="hidden md:flex h-9 shrink-0 bg-[#1c202a] border-b border-[#262d3b] px-2 lg:px-3 items-center justify-between gap-2 lg:gap-3 overflow-x-auto studio-scroll select-none text-[12px]">
      <div className="flex items-center gap-2.5 shrink-0">
        <span className="font-semibold text-[#e6eaf2] capitalize min-w-[54px]">
          {activeTool === 'rect'
            ? 'Rectangle'
            : activeTool === 'wand'
              ? 'Magic Wand'
              : activeTool === 'eyedropper'
                ? 'Eyedropper'
                : activeTool}
        </span>

        <div className="w-px h-3.5 bg-[#2a3142]" />

        {showBrush && (
          <>
            <div className="flex items-center gap-1 bg-[#13161e] rounded-md p-0.5">
              <button
                type="button"
                aria-label="Decrease brush size"
                onClick={() => setOpt('brushSize', Math.max(1, toolOptions.brushSize - 1))}
                className="p-0.5 rounded text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2] transition-colors"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span
                title="Brush size ([ / ])"
                className="font-mono tabular-nums text-[11px] text-[#e6eaf2] min-w-[26px] text-center"
              >
                {toolOptions.brushSize}px
              </span>
              <button
                type="button"
                aria-label="Increase brush size"
                onClick={() => setOpt('brushSize', Math.min(16, toolOptions.brushSize + 1))}
                className="p-0.5 rounded text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2] transition-colors"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            {toolOptions.brushSize > 1 && (
              <div className="flex items-center bg-[#13161e] rounded-md p-0.5">
                {(['square', 'round'] as const).map((shape) => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() => setOpt('brushShape', shape)}
                    className={`px-2 py-0.5 rounded text-[11px] capitalize transition-colors ${
                      toolOptions.brushShape === shape
                        ? 'bg-[#282f40] text-[#fbbf24]'
                        : 'text-[#8a94a8] hover:text-[#e6eaf2]'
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
          <label className="flex items-center gap-1.5 text-[#8a94a8] pl-0.5">
            <span className="hidden lg:inline text-[11px]">Opacity</span>
            <input
              type="range"
              min={16}
              max={255}
              aria-label="Brush opacity"
              value={toolOptions.opacity}
              onChange={(e) => setOpt('opacity', Number(e.target.value))}
              className="w-16"
            />
            <span className="font-mono tabular-nums text-[11px] text-[#d8dde8] w-8 text-right">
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
              className={`px-2 py-0.5 rounded-md text-[11px] transition-colors whitespace-nowrap ${
                toolOptions.pixelPerfect
                  ? 'bg-[#f59e0b]/18 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/45'
                  : 'bg-[#13161e] text-[#8a94a8] hover:text-[#e6eaf2]'
              }`}
            >
              Pixel-Perfect
            </button>

            <label className="flex items-center gap-1.5 text-[#8a94a8] text-[11px]">
              <span className="hidden lg:inline">Dither</span>
              <select
                aria-label="Dither pattern"
                value={toolOptions.ditherPattern}
                onChange={(e) => setOpt('ditherPattern', e.target.value as DitherPattern)}
                className="bg-[#13161e] hover:bg-[#232938] rounded-md px-2 py-1 text-[#d8dde8] text-[11px] outline-none cursor-pointer"
              >
                <option value="none">No Dither</option>
                <option value="checker2x2">2×2 Checker</option>
                <option value="bayer4x4">Bayer 4×4</option>
              </select>
            </label>
          </>
        )}

        {showShape && (
          <div className="flex items-center bg-[#13161e] rounded-md p-0.5">
            {(['outline', 'filled'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setOpt('shapeMode', mode)}
                className={`px-2 py-0.5 rounded text-[11px] capitalize transition-colors ${
                  toolOptions.shapeMode === mode
                    ? 'bg-[#282f40] text-[#fbbf24]'
                    : 'text-[#8a94a8] hover:text-[#e6eaf2]'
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
              className={`px-2 py-0.5 rounded-md text-[11px] transition-colors whitespace-nowrap ${
                toolOptions.fillContiguous
                  ? 'bg-[#f59e0b]/18 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/45'
                  : 'bg-[#13161e] text-[#8a94a8] hover:text-[#e6eaf2]'
              }`}
            >
              {toolOptions.fillContiguous ? 'Contiguous' : 'Global Replace'}
            </button>
            <label className="flex items-center gap-1.5 text-[#8a94a8] text-[11px]">
              <span>Tolerance</span>
              <input
                type="range"
                min={0}
                max={128}
                value={toolOptions.fillTolerance}
                onChange={(e) => setOpt('fillTolerance', Number(e.target.value))}
                className="w-16"
              />
              <span className="font-mono tabular-nums text-[#d8dde8] w-6 text-right">
                {toolOptions.fillTolerance}
              </span>
            </label>
          </>
        )}

        {activeTool === 'shade' && (
          <>
            <div className="flex items-center bg-[#13161e] rounded-md p-0.5">
              {(['lighten', 'darken'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setOpt('shadeMode', m)}
                  className={`px-2 py-0.5 rounded text-[11px] capitalize transition-colors ${
                    toolOptions.shadeMode === m
                      ? 'bg-[#282f40] text-[#fbbf24]'
                      : 'text-[#8a94a8] hover:text-[#e6eaf2]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-[#8a94a8] text-[11px]">
              <span>Step</span>
              <input
                type="range"
                min={4}
                max={32}
                value={toolOptions.shadeStrength}
                onChange={(e) => setOpt('shadeStrength', Number(e.target.value))}
                className="w-14"
              />
              <span className="font-mono tabular-nums text-[#d8dde8] w-7 text-right">
                {toolOptions.shadeStrength}%
              </span>
            </label>
          </>
        )}

        {activeTool === 'eyedropper' && (
          <button
            type="button"
            onClick={() => setOpt('sampleAllLayers', !toolOptions.sampleAllLayers)}
            className={`px-2 py-0.5 rounded-md text-[11px] transition-colors whitespace-nowrap ${
              toolOptions.sampleAllLayers
                ? 'bg-[#f59e0b]/18 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/45'
                : 'bg-[#13161e] text-[#8a94a8] hover:text-[#e6eaf2]'
            }`}
          >
            {toolOptions.sampleAllLayers ? 'All Layers' : 'Active Layer'}
          </button>
        )}

        {activeTool === 'marquee' && (
          <div className="flex items-center gap-1.5">
            <div className="flex items-center bg-[#13161e] rounded-md p-0.5">
              {(
                [
                  { id: 'rect', label: 'Rect' },
                  { id: 'ellipse', label: 'Ellipse' },
                  { id: 'lasso', label: 'Lasso' },
                ] as ReadonlyArray<{ id: SelectionShape; label: string }>
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setOpt('selectionShape', s.id)}
                  className={`px-2 py-0.5 rounded text-[11px] transition-colors ${
                    toolOptions.selectionShape === s.id
                      ? 'bg-[#282f40] text-[#fbbf24]'
                      : 'text-[#8a94a8] hover:text-[#e6eaf2]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="flex items-center bg-[#13161e] rounded-md p-0.5" title="Selection combine mode">
              {(
                [
                  { id: 'replace', label: 'New', title: 'Replace selection' },
                  { id: 'add', label: '+', title: 'Add to selection' },
                  { id: 'subtract', label: '−', title: 'Subtract from selection' },
                ] as ReadonlyArray<{ id: SelectionCombineMode; label: string; title: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={m.title}
                  onClick={() => setOpt('selectionCombineMode', m.id)}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    toolOptions.selectionCombineMode === m.id
                      ? 'bg-[#282f40] text-[#fbbf24]'
                      : 'text-[#8a94a8] hover:text-[#e6eaf2]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={store.invertSelection}
              title="Invert selection (Ctrl+Shift+I)"
              className="px-2 py-0.5 rounded-md bg-[#13161e] text-[#c8d0de] hover:text-[#fbbf24] text-[11px] transition-colors"
            >
              Invert
            </button>
            {store.selection && (
              <button
                type="button"
                onClick={store.clearSelection}
                className="px-2 py-0.5 rounded-md bg-[#13161e] text-[#c8d0de] hover:text-[#fbbf24] text-[11px] transition-colors"
              >
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right side: Effects, Symmetry/Tile/Rulers segmented group & Canvas Background */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          aria-label="Adjust"
          onClick={() => store.setActiveModal('adjustments')}
          title="HSL, Brightness/Contrast, Invert, Grayscale, Palette Remap & Free Rotate"
          className="px-2 lg:px-2.5 py-1 rounded-md bg-[#13161e] hover:bg-[#252b3b] text-[#c8d0de] hover:text-[#fbbf24] text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Adjust</span>
        </button>
        <button
          type="button"
          aria-label="Effects"
          onClick={() => {
            store.setEffectsTab('outline');
            store.setActiveModal('effects');
          }}
          title="Auto-Outline, Drop Shadow & Color Replace"
          className="px-2 lg:px-2.5 py-1 rounded-md bg-[#13161e] hover:bg-[#252b3b] text-[#c8d0de] hover:text-[#fbbf24] text-[11px] font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Blend className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Effects</span>
        </button>

        {/* Grouped Canvas Helpers */}
        <div className="flex items-center gap-0.5 bg-[#13161e] rounded-md p-0.5">
          <button
            type="button"
            onClick={() => setOpt('mirrorX', !toolOptions.mirrorX)}
            aria-label="Mirror X symmetry"
            aria-pressed={toolOptions.mirrorX}
            title="Horizontal Mirror Symmetry"
            className={`p-1 rounded transition-colors ${
              toolOptions.mirrorX
                ? 'bg-[#f59e0b]/20 text-[#fbbf24]'
                : 'text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2]'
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
            className={`p-1 rounded transition-colors ${
              toolOptions.mirrorY
                ? 'bg-[#f59e0b]/20 text-[#fbbf24]'
                : 'text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2]'
            }`}
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, tilePreview3x3: !v.tilePreview3x3 }))}
            aria-pressed={view.tilePreview3x3}
            aria-label="Toggle 3x3 tile preview"
            title="Live 3×3 Seamless Tile Preview"
            className={`p-1 rounded transition-colors ${
              view.tilePreview3x3
                ? 'bg-[#f59e0b]/20 text-[#fbbf24]'
                : 'text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2]'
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
            className={`p-1 rounded transition-colors ${
              view.showRulers
                ? 'bg-[#f59e0b]/20 text-[#fbbf24]'
                : 'text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2]'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
          </button>
        </div>

        <label className="hidden lg:flex items-center gap-1 text-[11px] text-[#8a94a8]">
          <Grid className="w-3 h-3 text-[#6e798f]" />
          <select
            aria-label="Seamless tile wrap mode"
            value={toolOptions.tileMode}
            onChange={(e) => setOpt('tileMode', e.target.value as TileMode)}
            className="bg-[#13161e] hover:bg-[#232938] rounded-md px-1.5 py-1 text-[#d8dde8] text-[11px] outline-none cursor-pointer"
          >
            <option value="none">Wrap Off</option>
            <option value="x">Wrap X</option>
            <option value="y">Wrap Y</option>
            <option value="xy">Wrap XY</option>
          </select>
        </label>

        <select
          aria-label="Canvas transparency background"
          value={view.canvasBgMode}
          onChange={(e) => setView((v) => ({ ...v, canvasBgMode: e.target.value as CanvasBgMode }))}
          className="bg-[#13161e] hover:bg-[#232938] rounded-md px-2 py-1 text-[#d8dde8] text-[11px] outline-none cursor-pointer"
        >
          <option value="dark">Dark BG</option>
          <option value="light">Light BG</option>
          <option value="gray">Gray BG</option>
          <option value="solid">Solid BG</option>
        </select>
        {view.canvasBgMode === 'solid' && (
          <input
            type="color"
            aria-label="Solid canvas background color"
            value={view.canvasBgColor}
            onChange={(e) => setView((v) => ({ ...v, canvasBgColor: e.target.value }))}
            className="w-6 h-6 bg-transparent rounded cursor-pointer"
          />
        )}
      </div>
    </div>
  );
};
