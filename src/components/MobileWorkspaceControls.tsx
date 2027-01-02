import React, { useEffect, useState } from 'react';
import {
  Blend,
  Download,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Grid,
  Layers,
  LayoutGrid,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  Repeat,
  Ruler,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { EditorStore } from '../store/useEditorStore';
import type { CanvasBgMode, DitherPattern, SelectionCombineMode, SelectionShape, TileMode, ToolId } from '../types/pixel';
import { TOOL_LIST } from '../utils/constants';
import { ColorPanel } from './ColorPanel';
import { PreviewWindow } from './PreviewWindow';
import { Timeline } from './Timeline';
import { TOOL_ICONS } from './Toolbar';

type MobileSheet = 'tools' | 'options' | 'color' | 'layers' | 'preview' | null;

const SHORT_TOOL_LABELS: Record<ToolId, string> = {
  pencil: 'Pencil',
  eraser: 'Eraser',
  bucket: 'Bucket',
  eyedropper: 'Dropper',
  line: 'Line',
  rect: 'Rect',
  ellipse: 'Ellipse',
  shade: 'Shade',
  marquee: 'Select',
  wand: 'Wand',
  move: 'Move',
};

interface MobileWorkspaceControlsProps {
  store: EditorStore;
  onFitView: () => void;
  onSwapColors: () => void;
}

export const MobileWorkspaceControls: React.FC<MobileWorkspaceControlsProps> = ({
  store,
  onFitView,
  onSwapColors,
}) => {
  const [activeSheet, setActiveSheet] = useState<MobileSheet>(null);
  const { activeTool, toolOptions, setToolOptions, view, setView } = store;

  // Close sheet when a full modal opens (e.g. Effects, Export)
  useEffect(() => {
    if (store.activeModal && activeSheet) {
      setActiveSheet(null);
    }
  }, [store.activeModal, activeSheet]);

  // Allow Escape to close open mobile sheet
  useEffect(() => {
    if (!activeSheet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveSheet(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSheet]);

  const toggleSheet = (sheet: Exclude<MobileSheet, null>) => {
    setActiveSheet((prev) => (prev === sheet ? null : sheet));
  };

  const setOpt = <K extends keyof typeof toolOptions>(key: K, value: (typeof toolOptions)[K]) => {
    setToolOptions((prev) => ({ ...prev, [key]: value }));
  };

  const showBrush =
    activeTool === 'pencil' ||
    activeTool === 'eraser' ||
    activeTool === 'line' ||
    activeTool === 'rect' ||
    activeTool === 'ellipse' ||
    activeTool === 'shade';
  const showShape = activeTool === 'rect' || activeTool === 'ellipse';
  const showFill = activeTool === 'bucket' || activeTool === 'wand';

  const sheetTitles: Record<Exclude<MobileSheet, null>, string> = {
    tools: 'Drawing Tools',
    options: `${SHORT_TOOL_LABELS[activeTool]} & Canvas`,
    color: 'Color & Palette',
    layers: `Layers & Frames (${store.project.frames.length})`,
    preview: 'Live Preview',
  };

  return (
    <>
      {/* Backdrop + Rounded Slide-Up Sheet */}
      {activeSheet && (
        <div
          className="md:hidden fixed inset-0 z-40 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={sheetTitles[activeSheet]}
        >
          <button
            type="button"
            aria-label="Close panel"
            onClick={() => setActiveSheet(null)}
            className="flex-1 w-full bg-black/55 backdrop-blur-[1px] cursor-default"
          />

          <div className="sheet-enter relative w-full bg-[#171a22] border-t border-[#323b4f] rounded-t-2xl shadow-2xl shadow-black/80 max-h-[80dvh] flex flex-col pb-safe overflow-hidden">
            {/* Drag handle & Header */}
            <div className="shrink-0 pt-2 pb-1.5 px-4 border-b border-[#262d3b] bg-[#1c202a]">
              <div className="w-10 h-1 rounded-full bg-[#3a4256] mx-auto mb-2" aria-hidden="true" />
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-[#e6eaf2] truncate">
                  {sheetTitles[activeSheet]}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveSheet(null)}
                  aria-label="Close sheet"
                  className="w-9 h-9 -mr-1.5 rounded-lg flex items-center justify-center text-[#8a94a8] hover:bg-[#282f3e] hover:text-[#e6eaf2] active:bg-[#282f3e] transition-colors"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </div>
            </div>

            {/* Tools Sheet */}
            {activeSheet === 'tools' && (
              <div className="p-3.5 overflow-y-auto studio-scroll space-y-4">
                <div className="grid grid-cols-4 gap-2">
                  {TOOL_LIST.map((tool) => {
                    const isActive = activeTool === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => store.setActiveTool(tool.id)}
                        aria-pressed={isActive}
                        className={`min-h-[56px] rounded-xl flex flex-col items-center justify-center gap-1.5 px-1 transition-colors ${
                          isActive
                            ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/60'
                            : 'bg-[#1f2430] text-[#b8c0d0] active:bg-[#282f3e]'
                        }`}
                      >
                        {TOOL_ICONS[tool.id]}
                        <span className="text-[11px] font-medium leading-none">
                          {SHORT_TOOL_LABELS[tool.id]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Quick Brush Size & Color Swap */}
                <div className="flex items-center gap-2.5 pt-2 border-t border-[#262d3b]">
                  <div className="flex-1 flex items-center justify-between bg-[#13161e] rounded-xl p-1">
                    <button
                      type="button"
                      aria-label="Decrease brush size"
                      onClick={() => setOpt('brushSize', Math.max(1, toolOptions.brushSize - 1))}
                      className="w-10 h-10 rounded-lg flex items-center justify-center text-[#c8d0de] active:bg-[#232938]"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <div className="text-center">
                      <div className="text-[10px] text-[#7c869c] leading-none mb-0.5">Brush</div>
                      <div className="font-mono tabular-nums text-[13px] font-semibold text-[#e6eaf2] leading-none">
                        {toolOptions.brushSize}px
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Increase brush size"
                      onClick={() => setOpt('brushSize', Math.min(16, toolOptions.brushSize + 1))}
                      className="w-10 h-10 rounded-lg flex items-center justify-center text-[#c8d0de] active:bg-[#232938]"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => store.setActiveTool(activeTool === 'eraser' ? 'pencil' : 'eraser')}
                    aria-pressed={activeTool === 'eraser'}
                    className={`h-12 px-3 rounded-xl flex items-center gap-1.5 shrink-0 font-medium text-[12px] transition-colors ${
                      activeTool === 'eraser'
                        ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/60'
                        : 'bg-[#13161e] text-[#d8dde8] active:bg-[#232938]'
                    }`}
                  >
                    <Eraser className="w-4 h-4" />
                    <span>Erase</span>
                  </button>

                  <button
                    type="button"
                    onClick={onSwapColors}
                    className="h-12 px-3 rounded-xl bg-[#13161e] active:bg-[#232938] flex items-center gap-2 shrink-0"
                  >
                    <span className="relative w-7 h-7 block shrink-0">
                      <span
                        className={`absolute bottom-0 right-0 w-4.5 h-4.5 rounded-[4px] border border-[#101218] ${
                          store.secondaryColor === 'transparent' ? 'checker-bg-sm' : ''
                        }`}
                        style={
                          store.secondaryColor === 'transparent'
                            ? undefined
                            : { backgroundColor: store.secondaryColor }
                        }
                      />
                      <span
                        className={`absolute top-0 left-0 w-4.5 h-4.5 rounded-[4px] border border-[#e6eaf2]/80 ${
                          store.primaryColor === 'transparent' ? 'checker-bg-sm' : ''
                        }`}
                        style={
                          store.primaryColor === 'transparent'
                            ? undefined
                            : { backgroundColor: store.primaryColor }
                        }
                      />
                    </span>
                    <span className="text-[12px] font-medium text-[#d8dde8]">Swap</span>
                  </button>
                </div>
              </div>
            )}

            {/* Options & Canvas Helpers Sheet */}
            {activeSheet === 'options' && (
              <div className="p-4 overflow-y-auto studio-scroll space-y-4 text-[13px]">
                {/* Active Tool Controls */}
                <div className="space-y-3">
                  {showBrush && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#aeb7c8] font-medium">Brush Size</span>
                      <div className="flex items-center gap-1 bg-[#13161e] rounded-xl p-1">
                        <button
                          type="button"
                          aria-label="Decrease brush size"
                          onClick={() => setOpt('brushSize', Math.max(1, toolOptions.brushSize - 1))}
                          className="w-9 h-9 rounded-lg flex items-center justify-center text-[#c8d0de] active:bg-[#232938]"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="font-mono tabular-nums text-[13px] text-[#e6eaf2] min-w-[38px] text-center">
                          {toolOptions.brushSize}px
                        </span>
                        <button
                          type="button"
                          aria-label="Increase brush size"
                          onClick={() => setOpt('brushSize', Math.min(16, toolOptions.brushSize + 1))}
                          className="w-9 h-9 rounded-lg flex items-center justify-center text-[#c8d0de] active:bg-[#232938]"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {showBrush && toolOptions.brushSize > 1 && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#aeb7c8] font-medium">Brush Shape</span>
                      <div className="grid grid-cols-2 bg-[#13161e] rounded-xl p-1 w-44">
                        {(['square', 'round'] as const).map((shape) => (
                          <button
                            key={shape}
                            type="button"
                            onClick={() => setOpt('brushShape', shape)}
                            className={`h-9 rounded-lg text-[12px] font-medium capitalize transition-colors ${
                              toolOptions.brushShape === shape
                                ? 'bg-[#282f40] text-[#fbbf24]'
                                : 'text-[#8a94a8]'
                            }`}
                          >
                            {shape}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {(showBrush || activeTool === 'bucket') && (
                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-[#aeb7c8] font-medium">Opacity</span>
                        <span className="font-mono tabular-nums text-[#e6eaf2]">
                          {Math.round((toolOptions.opacity / 255) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={16}
                        max={255}
                        aria-label="Brush opacity"
                        value={toolOptions.opacity}
                        onChange={(e) => setOpt('opacity', Number(e.target.value))}
                        className="touch-slider w-full"
                      />
                    </label>
                  )}

                  {activeTool === 'pencil' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setOpt('pixelPerfect', !toolOptions.pixelPerfect)}
                        aria-pressed={toolOptions.pixelPerfect}
                        className={`h-11 rounded-xl text-[12.5px] font-medium transition-colors ${
                          toolOptions.pixelPerfect
                            ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/50'
                            : 'bg-[#1f2430] text-[#b8c0d0]'
                        }`}
                      >
                        Pixel-Perfect
                      </button>
                      <select
                        aria-label="Dither pattern"
                        value={toolOptions.ditherPattern}
                        onChange={(e) => setOpt('ditherPattern', e.target.value as DitherPattern)}
                        className="h-11 rounded-xl bg-[#13161e] px-3 text-[12.5px] text-[#e6eaf2] outline-none"
                      >
                        <option value="none">No Dither</option>
                        <option value="checker2x2">2×2 Checker</option>
                        <option value="bayer4x4">Bayer 4×4</option>
                      </select>
                    </div>
                  )}

                  {showShape && (
                    <div className="grid grid-cols-2 bg-[#13161e] rounded-xl p-1">
                      {(['outline', 'filled'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setOpt('shapeMode', mode)}
                          className={`h-10 rounded-lg text-[12.5px] font-medium capitalize ${
                            toolOptions.shapeMode === mode
                              ? 'bg-[#282f40] text-[#fbbf24]'
                              : 'text-[#8a94a8]'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  )}

                  {showFill && (
                    <div className="space-y-3">
                      <button
                        type="button"
                        onClick={() => setOpt('fillContiguous', !toolOptions.fillContiguous)}
                        aria-pressed={toolOptions.fillContiguous}
                        className={`w-full h-11 rounded-xl text-[12.5px] font-medium ${
                          toolOptions.fillContiguous
                            ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/50'
                            : 'bg-[#1f2430] text-[#b8c0d0]'
                        }`}
                      >
                        {toolOptions.fillContiguous ? 'Contiguous Fill' : 'Global Replace Color'}
                      </button>
                      <label className="block space-y-1">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="text-[#aeb7c8] font-medium">Tolerance</span>
                          <span className="font-mono tabular-nums text-[#e6eaf2]">
                            {toolOptions.fillTolerance}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={128}
                          value={toolOptions.fillTolerance}
                          onChange={(e) => setOpt('fillTolerance', Number(e.target.value))}
                          className="touch-slider w-full"
                        />
                      </label>
                    </div>
                  )}

                  {activeTool === 'shade' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 bg-[#13161e] rounded-xl p-1">
                        {(['lighten', 'darken'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setOpt('shadeMode', m)}
                            className={`h-10 rounded-lg text-[12.5px] font-medium capitalize ${
                              toolOptions.shadeMode === m
                                ? 'bg-[#282f40] text-[#fbbf24]'
                                : 'text-[#8a94a8]'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                      <label className="block space-y-1">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="text-[#aeb7c8] font-medium">Step Strength</span>
                          <span className="font-mono tabular-nums text-[#e6eaf2]">
                            {toolOptions.shadeStrength}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={4}
                          max={32}
                          value={toolOptions.shadeStrength}
                          onChange={(e) => setOpt('shadeStrength', Number(e.target.value))}
                          className="touch-slider w-full"
                        />
                      </label>
                    </div>
                  )}

                  {activeTool === 'eyedropper' && (
                    <button
                      type="button"
                      onClick={() => setOpt('sampleAllLayers', !toolOptions.sampleAllLayers)}
                      className={`w-full h-11 rounded-xl text-[12.5px] font-medium ${
                        toolOptions.sampleAllLayers
                          ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/50'
                          : 'bg-[#1f2430] text-[#b8c0d0]'
                      }`}
                    >
                      {toolOptions.sampleAllLayers ? 'Sample All Layers' : 'Sample Active Layer Only'}
                    </button>
                  )}

                  {activeTool === 'marquee' && (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-3 gap-1.5 bg-[#13161e] rounded-xl p-1">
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
                            className={`h-10 rounded-lg text-[12px] font-medium ${
                              toolOptions.selectionShape === s.id
                                ? 'bg-[#282f40] text-[#fbbf24]'
                                : 'text-[#8a94a8]'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 bg-[#13161e] rounded-xl p-1">
                        {(
                          [
                            { id: 'replace', label: 'New' },
                            { id: 'add', label: 'Add (+)' },
                            { id: 'subtract', label: 'Sub (−)' },
                          ] as ReadonlyArray<{ id: SelectionCombineMode; label: string }>
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setOpt('selectionCombineMode', m.id)}
                            className={`h-10 rounded-lg text-[12px] font-medium ${
                              toolOptions.selectionCombineMode === m.id
                                ? 'bg-[#282f40] text-[#fbbf24]'
                                : 'text-[#8a94a8]'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={store.invertSelection}
                          className="h-11 rounded-xl bg-[#1f2430] text-[#e6eaf2] text-[12px] font-medium"
                        >
                          Invert Selection
                        </button>
                        <button
                          type="button"
                          disabled={!store.selection}
                          onClick={store.clearSelection}
                          className="h-11 rounded-xl bg-[#1f2430] text-[#e6eaf2] disabled:opacity-40 text-[12px] font-medium"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Canvas Helpers */}
                <div className="pt-3 border-t border-[#262d3b] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[#7c869c]">
                      Helpers
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSheet(null);
                          store.setActiveModal('adjustments');
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1f2430] text-[#e6eaf2] text-[12px] font-medium"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        Adjust
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSheet(null);
                          store.setEffectsTab('outline');
                          store.setActiveModal('effects');
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f59e0b]/18 text-[#fbbf24] text-[12px] font-medium"
                      >
                        <Blend className="w-3.5 h-3.5" />
                        Effects
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => setOpt('mirrorX', !toolOptions.mirrorX)}
                      aria-pressed={toolOptions.mirrorX}
                      className={`h-12 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                        toolOptions.mirrorX
                          ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/50'
                          : 'bg-[#1f2430] text-[#b8c0d0]'
                      }`}
                    >
                      <FlipHorizontal2 className="w-4 h-4" />
                      Mirror X
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpt('mirrorY', !toolOptions.mirrorY)}
                      aria-pressed={toolOptions.mirrorY}
                      className={`h-12 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                        toolOptions.mirrorY
                          ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/50'
                          : 'bg-[#1f2430] text-[#b8c0d0]'
                      }`}
                    >
                      <FlipVertical2 className="w-4 h-4" />
                      Mirror Y
                    </button>
                    <button
                      type="button"
                      onClick={() => setView((v) => ({ ...v, tilePreview3x3: !v.tilePreview3x3 }))}
                      aria-pressed={view.tilePreview3x3}
                      className={`h-12 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                        view.tilePreview3x3
                          ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/50'
                          : 'bg-[#1f2430] text-[#b8c0d0]'
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                      3×3 Tile
                    </button>
                    <button
                      type="button"
                      onClick={() => setView((v) => ({ ...v, showRulers: !v.showRulers }))}
                      aria-pressed={view.showRulers}
                      className={`h-12 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                        view.showRulers
                          ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/50'
                          : 'bg-[#1f2430] text-[#b8c0d0]'
                      }`}
                    >
                      <Ruler className="w-4 h-4" />
                      Rulers
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex items-center gap-2 bg-[#13161e] rounded-xl px-3 h-11">
                      <Grid className="w-3.5 h-3.5 text-[#6e798f] shrink-0" />
                      <select
                        aria-label="Seamless tile wrap mode"
                        value={toolOptions.tileMode}
                        onChange={(e) => setOpt('tileMode', e.target.value as TileMode)}
                        className="flex-1 bg-transparent text-[12.5px] text-[#e6eaf2] outline-none"
                      >
                        <option value="none">Wrap Off</option>
                        <option value="x">Wrap X</option>
                        <option value="y">Wrap Y</option>
                        <option value="xy">Wrap XY</option>
                      </select>
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Canvas transparency background"
                        value={view.canvasBgMode}
                        onChange={(e) => setView((v) => ({ ...v, canvasBgMode: e.target.value as CanvasBgMode }))}
                        className="flex-1 h-11 rounded-xl bg-[#13161e] px-3 text-[12.5px] text-[#e6eaf2] outline-none"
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
                          className="w-10 h-10 bg-transparent rounded-lg cursor-pointer shrink-0"
                        />
                      )}
                    </div>
                  </div>

                  {/* Quick Zoom & View */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onFitView();
                        setActiveSheet(null);
                      }}
                      className="flex-1 h-10 rounded-xl bg-[#1f2430] text-[#e6eaf2] text-[12px] font-medium flex items-center justify-center gap-1.5"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      Fit View
                    </button>
                    <button
                      type="button"
                      onClick={() => setView((v) => ({ ...v, showPixelGrid: !v.showPixelGrid }))}
                      aria-pressed={view.showPixelGrid}
                      className={`flex-1 h-10 rounded-xl text-[12px] font-medium ${
                        view.showPixelGrid
                          ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/50'
                          : 'bg-[#1f2430] text-[#b8c0d0]'
                      }`}
                    >
                      {view.showPixelGrid ? 'Grid On' : 'Grid Off'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Color & Palette Sheet */}
            {activeSheet === 'color' && (
              <div className="flex-1 min-h-0 flex flex-col overflow-y-auto studio-scroll">
                <ColorPanel store={store} compactHeader />
              </div>
            )}

            {/* Layers & Timeline Sheet */}
            {activeSheet === 'layers' && (
              <div className="h-[62dvh] min-h-[340px] max-h-[540px] flex flex-col min-w-0">
                <Timeline store={store} variant="sheet" />
              </div>
            )}

            {/* Preview Sheet */}
            {activeSheet === 'preview' && (
              <div className="p-2 overflow-y-auto studio-scroll space-y-2.5">
                <PreviewWindow store={store} compactHeader />
                <div className="grid grid-cols-3 gap-2 px-1 pb-2">
                  <button
                    type="button"
                    onClick={() => store.setIsPlaying((p) => !p)}
                    disabled={store.project.frames.length <= 1}
                    className={`h-11 rounded-xl text-[12px] font-medium flex items-center justify-center gap-1.5 disabled:opacity-40 ${
                      store.isPlaying
                        ? 'bg-[#10b981]/20 text-[#34d399] ring-1 ring-inset ring-[#10b981]/50'
                        : 'bg-[#1f2430] text-[#e6eaf2]'
                    }`}
                  >
                    {store.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {store.isPlaying ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    onClick={() => store.setPlaybackMode((m) => (m === 'loop' ? 'pingpong' : 'loop'))}
                    className="h-11 rounded-xl bg-[#1f2430] text-[#c8d0de] text-[12px] font-medium flex items-center justify-center gap-1.5"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    {store.playbackMode === 'loop' ? 'Loop' : 'Ping-Pong'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setView((v) => ({ ...v, onionSkin: !v.onionSkin }))}
                    aria-pressed={view.onionSkin}
                    className={`h-11 rounded-xl text-[12px] font-medium flex items-center justify-center gap-1.5 ${
                      view.onionSkin
                        ? 'bg-[#f59e0b]/20 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/50'
                        : 'bg-[#1f2430] text-[#c8d0de]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Onion
                  </button>
                </div>
                <div className="px-1 pb-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSheet(null);
                      store.setActiveModal('export');
                    }}
                    className="w-full h-11 rounded-xl bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111318] font-semibold text-[13px] flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    Export Sprite / GIF
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Ergonomic Thumb-Zone Bottom Bar (Phones only, < md) */}
      <nav
        aria-label="Mobile workspace bar"
        className="md:hidden shrink-0 bg-[#171a22] border-t border-[#262d3b] pb-safe z-30 select-none"
      >
        <div className="grid grid-cols-5 h-14">
          <button
            type="button"
            onClick={() => toggleSheet('tools')}
            aria-expanded={activeSheet === 'tools'}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
              activeSheet === 'tools' ? 'text-[#fbbf24] bg-[#212633]' : 'text-[#b8c0d0] active:bg-[#1f2430]'
            }`}
          >
            {activeSheet === 'tools' && (
              <span className="absolute top-0 inset-x-3 h-[2px] rounded-b bg-[#f59e0b]" aria-hidden="true" />
            )}
            {TOOL_ICONS[activeTool]}
            <span className="text-[10.5px] font-medium leading-tight">
              {SHORT_TOOL_LABELS[activeTool]}
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleSheet('options')}
            aria-expanded={activeSheet === 'options'}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
              activeSheet === 'options' ? 'text-[#fbbf24] bg-[#212633]' : 'text-[#b8c0d0] active:bg-[#1f2430]'
            }`}
          >
            {activeSheet === 'options' && (
              <span className="absolute top-0 inset-x-3 h-[2px] rounded-b bg-[#f59e0b]" aria-hidden="true" />
            )}
            <SlidersHorizontal className="w-[16px] h-[16px]" />
            <span className="text-[10.5px] font-medium leading-tight">Options</span>
          </button>

          <button
            type="button"
            onClick={() => toggleSheet('color')}
            aria-expanded={activeSheet === 'color'}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
              activeSheet === 'color' ? 'text-[#fbbf24] bg-[#212633]' : 'text-[#b8c0d0] active:bg-[#1f2430]'
            }`}
          >
            {activeSheet === 'color' && (
              <span className="absolute top-0 inset-x-3 h-[2px] rounded-b bg-[#f59e0b]" aria-hidden="true" />
            )}
            <span className="relative w-5 h-5 block" aria-hidden="true">
              <span
                className={`absolute bottom-0 right-0 w-3 h-3 rounded-[3px] border border-[#101218] ${
                  store.secondaryColor === 'transparent' ? 'checker-bg-sm' : ''
                }`}
                style={
                  store.secondaryColor === 'transparent'
                    ? undefined
                    : { backgroundColor: store.secondaryColor }
                }
              />
              <span
                className={`absolute top-0 left-0 w-3.5 h-3.5 rounded-[3px] border border-[#e6eaf2]/85 ${
                  store.primaryColor === 'transparent' ? 'checker-bg-sm' : ''
                }`}
                style={
                  store.primaryColor === 'transparent'
                    ? undefined
                    : { backgroundColor: store.primaryColor }
                }
              />
            </span>
            <span className="text-[10.5px] font-medium leading-tight">Color</span>
          </button>

          <button
            type="button"
            onClick={() => toggleSheet('layers')}
            aria-expanded={activeSheet === 'layers'}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
              activeSheet === 'layers' ? 'text-[#fbbf24] bg-[#212633]' : 'text-[#b8c0d0] active:bg-[#1f2430]'
            }`}
          >
            {activeSheet === 'layers' && (
              <span className="absolute top-0 inset-x-3 h-[2px] rounded-b bg-[#f59e0b]" aria-hidden="true" />
            )}
            <Layers className="w-[16px] h-[16px]" />
            <span className="text-[10.5px] font-medium leading-tight tabular-nums">
              Layers
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleSheet('preview')}
            aria-expanded={activeSheet === 'preview'}
            className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
              activeSheet === 'preview'
                ? 'text-[#fbbf24] bg-[#212633]'
                : store.isPlaying
                  ? 'text-[#34d399] active:bg-[#1f2430]'
                  : 'text-[#b8c0d0] active:bg-[#1f2430]'
            }`}
          >
            {activeSheet === 'preview' && (
              <span className="absolute top-0 inset-x-3 h-[2px] rounded-b bg-[#f59e0b]" aria-hidden="true" />
            )}
            {store.isPlaying ? <Pause className="w-[16px] h-[16px]" /> : <Play className="w-[16px] h-[16px]" />}
            <span className="text-[10.5px] font-medium leading-tight">Preview</span>
          </button>
        </div>
      </nav>
    </>
  );
};
