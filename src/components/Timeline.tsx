import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Link2,
  Lock,
  Merge,
  Pause,
  Play,
  Plus,
  Repeat,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Tag,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { bufferHasPixels, bufferToCanvas } from '../engine/compositor';
import type { EditorStore } from '../store/useEditorStore';
import { celKey, type BlendMode } from '../types/pixel';
import { BLEND_MODES, TAG_COLORS } from '../utils/constants';

interface CelThumbProps {
  buffer: Uint8ClampedArray | undefined;
  width: number;
  height: number;
  revision: number;
}

const CelThumb: React.FC<CelThumbProps> = ({ buffer, width, height, revision }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const hasPixels = bufferHasPixels(buffer);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !buffer || !hasPixels) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const src = bufferToCanvas(buffer, width, height);
    const scale = Math.min(canvas.width / width, canvas.height / height);
    const dw = Math.max(1, Math.round(width * scale));
    const dh = Math.max(1, Math.round(height * scale));
    ctx.drawImage(src, Math.round((canvas.width - dw) / 2), Math.round((canvas.height - dh) / 2), dw, dh);
  }, [buffer, width, height, hasPixels, revision]);

  if (!hasPixels) {
    return <span className="w-1.5 h-1.5 rounded-full border border-[#4b556e]" aria-hidden="true" />;
  }
  return <canvas ref={ref} width={22} height={22} className="w-[22px] h-[22px] pixelated" />;
};

interface TimelineProps {
  store: EditorStore;
  variant?: 'dock' | 'sheet';
}

export const Timeline: React.FC<TimelineProps> = ({ store, variant = 'dock' }) => {
  const isSheet = variant === 'sheet';
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [layerDraftName, setLayerDraftName] = useState('');
  const [showAddTag, setShowAddTag] = useState(false);
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [tagName, setTagName] = useState('walk');
  const [tagFrom, setTagFrom] = useState(1);
  const [tagTo, setTagTo] = useState(store.project.frames.length);
  const [tagColor, setTagColor] = useState<string>(TAG_COLORS[1]);
  const [showOnionSettings, setShowOnionSettings] = useState(false);

  const [dragLayerId, setDragLayerId] = useState<string | null>(null);
  const [dragFrameId, setDragFrameId] = useState<string | null>(null);
  const [hoveredLayerId, setHoveredLayerId] = useState<string | null>(null);
  const [selectedFrameIds, setSelectedFrameIds] = useState<string[]>([]);
  const resizingRef = useRef<{ startY: number; startH: number } | null>(null);

  const layersReversed = [...store.project.layers].reverse();
  const activeFrame = store.activeFrame;

  const avgFps = (() => {
    const totalMs = store.project.frames.reduce((acc, f) => acc + f.durationMs, 0);
    if (totalMs <= 0) return 0;
    return Math.round((store.project.frames.length / (totalMs / 1000)) * 10) / 10;
  })();

  const handleSplitterDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    resizingRef.current = { startY: e.clientY, startH: store.view.timelineHeight };
  };

  const handleSplitterMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizingRef.current) return;
    const dy = resizingRef.current.startY - e.clientY;
    const nextH = Math.max(150, Math.min(440, resizingRef.current.startH + dy));
    store.setView((v) => ({ ...v, timelineHeight: Math.round(nextH) }));
  };

  const handleSplitterUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resizingRef.current = null;
  };

  const handleFrameHeaderClick = (frameId: string, idx: number, shiftKey: boolean) => {
    if (shiftKey && store.activeFrameIndex >= 0) {
      const lo = Math.min(store.activeFrameIndex, idx);
      const hi = Math.max(store.activeFrameIndex, idx);
      setSelectedFrameIds(store.project.frames.slice(lo, hi + 1).map((f) => f.id));
    } else {
      setSelectedFrameIds([]);
      store.setActiveFrameId(frameId);
    }
  };

  if (!isSheet && !store.view.timelineOpen) {
    return (
      <div className="h-7 shrink-0 bg-[#191c24] border-t border-[#2d3444] px-3 flex items-center justify-between text-[11px] select-none">
        <button
          type="button"
          onClick={() => store.setView((v) => ({ ...v, timelineOpen: true }))}
          className="flex items-center gap-1.5 text-[#c3cad6] hover:text-[#fbbf24]"
        >
          <ChevronUp className="w-3.5 h-3.5" />
          <span>
            Timeline ({store.project.layers.length} layers · {store.project.frames.length} frames)
          </span>
        </button>
        <button
          type="button"
          onClick={() => store.setIsPlaying((p) => !p)}
          disabled={store.project.frames.length <= 1}
          className="flex items-center gap-1 text-[#8c96a8] hover:text-[#10b981] disabled:opacity-40"
        >
          {store.isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          <span>{store.isPlaying ? 'Pause' : 'Play'}</span>
        </button>
      </div>
    );
  }

  const colW = isSheet ? 44 : 38;

  return (
    <section
      aria-label="Timeline and Layers"
      style={isSheet ? undefined : { height: `${store.view.timelineHeight}px` }}
      className={
        isSheet
          ? 'flex-1 min-h-0 h-full bg-[#171a22] flex flex-col select-none relative'
          : 'shrink-0 bg-[#171a22] border-t border-[#262d3b] flex flex-col select-none relative'
      }
    >
      {/* Draggable height splitter handle (desktop/tablet dock only) */}
      {!isSheet && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize timeline height"
          onPointerDown={handleSplitterDown}
          onPointerMove={handleSplitterMove}
          onPointerUp={handleSplitterUp}
          className="h-1.5 w-full cursor-ns-resize bg-transparent hover:bg-[#f59e0b]/50 transition-colors shrink-0 absolute -top-0.5 left-0 z-20"
        />
      )}

      {/* Playback & frame toolbar */}
      <div
        className={`${
          isSheet
            ? 'px-2.5 py-2 flex-wrap gap-y-2 gap-x-2'
            : 'h-9 px-3 gap-3 overflow-x-auto studio-scroll'
        } shrink-0 bg-[#1c202a] border-b border-[#262d3b] flex items-center justify-between`}
      >
        <div className={`flex items-center gap-1.5 shrink-0 ${isSheet ? 'w-full justify-between' : ''}`}>
          <div className="flex items-center gap-1">
            {!isSheet && (
              <>
                <button
                  type="button"
                  onClick={() => store.setView((v) => ({ ...v, timelineOpen: false }))}
                  title="Collapse Timeline (Tab)"
                  aria-label="Collapse Timeline"
                  className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                <div className="w-px h-4 bg-[#2d3444] mx-0.5" />
              </>
            )}

            <button
              type="button"
              aria-label="Previous frame"
              onClick={() => {
                const prev = (store.activeFrameIndex - 1 + store.project.frames.length) % store.project.frames.length;
                store.setActiveFrameId(store.project.frames[prev].id);
              }}
              className={`${isSheet ? 'p-2' : 'p-1'} rounded text-[#c3cad6] hover:bg-[#29303e] hover:text-[#e5e9f0]`}
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              aria-label={store.isPlaying ? 'Pause animation' : 'Play animation'}
              onClick={() => store.setIsPlaying((p) => !p)}
              disabled={store.project.frames.length <= 1}
              className={`${isSheet ? 'px-3 py-1.5' : 'px-2.5 py-1'} rounded-md flex items-center gap-1.5 text-[11px] font-medium transition-colors ${
                store.isPlaying
                  ? 'bg-[#10b981]/20 text-[#34d399] ring-1 ring-inset ring-[#10b981]/45'
                  : 'bg-[#13161e] text-[#e6eaf2] hover:bg-[#252b3b] hover:text-[#fbbf24]'
              } disabled:opacity-40`}
            >
              {store.isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{store.isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              aria-label="Next frame"
              onClick={() => {
                const next = (store.activeFrameIndex + 1) % store.project.frames.length;
                store.setActiveFrameId(store.project.frames[next].id);
              }}
              className={`${isSheet ? 'p-2' : 'p-1'} rounded-md text-[#b8c0d0] hover:bg-[#252b3b] hover:text-[#e6eaf2] transition-colors`}
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => store.setPlaybackMode((m) => (m === 'loop' ? 'pingpong' : 'loop'))}
              title={`Playback mode: ${store.playbackMode === 'loop' ? 'Loop' : 'Ping-Pong'}`}
              className={`${isSheet ? 'px-2 py-1.5' : 'px-2 py-1'} rounded-md bg-[#13161e] hover:bg-[#252b3b] text-[11px] text-[#aeb7c8] hover:text-[#e6eaf2] flex items-center gap-1 transition-colors`}
            >
              <Repeat className="w-3 h-3" />
              <span>{store.playbackMode === 'loop' ? 'Loop' : 'Ping-Pong'}</span>
            </button>

            <span className="font-mono tabular-nums text-[11px] text-[#7c869c]">{avgFps} fps</span>

            {!isSheet && <div className="w-px h-3.5 bg-[#2a3142] mx-1" />}

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => store.setView((v) => ({ ...v, onionSkin: !v.onionSkin }))}
                aria-pressed={store.view.onionSkin}
                className={`${isSheet ? 'px-2 py-1.5' : 'px-2 py-1'} rounded-l-md text-[11px] transition-colors flex items-center gap-1 ${
                  store.view.onionSkin
                    ? 'bg-[#f59e0b]/18 text-[#fbbf24] ring-1 ring-inset ring-[#f59e0b]/45'
                    : 'bg-[#13161e] text-[#8a94a8] hover:bg-[#252b3b] hover:text-[#e6eaf2]'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>{isSheet ? 'Onion' : 'Onion Skin'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowOnionSettings((v) => !v)}
                aria-label="Onion skin settings"
                aria-expanded={showOnionSettings}
                title="Onion skin range and opacity"
                className={`${isSheet ? 'px-1.5 py-1.5' : 'px-1.5 py-1'} rounded-r-md text-[11px] transition-colors ${
                  showOnionSettings
                    ? 'bg-[#f59e0b]/25 text-[#fbbf24]'
                    : 'bg-[#13161e] text-[#8a94a8] hover:bg-[#252b3b] hover:text-[#e6eaf2]'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        <div className={`flex items-center gap-1.5 shrink-0 ${isSheet ? 'w-full justify-between pt-1.5 border-t border-[#262d3b]/70' : ''}`}>
          {activeFrame && (
            <label className="flex items-center gap-1.5 text-[11px] text-[#7c869c]">
              <span>{selectedFrameIds.length > 1 ? `Batch (${selectedFrameIds.length})` : 'Duration'}</span>
              <input
                type="number"
                min={10}
                max={10000}
                step={10}
                aria-label="Frame duration in ms"
                value={activeFrame.durationMs}
                onChange={(e) => {
                  const ms = Number(e.target.value) || 100;
                  if (selectedFrameIds.length > 1) {
                    store.setMultipleFrameDurations(selectedFrameIds, ms);
                  } else {
                    store.setFrameDuration(activeFrame.id, ms);
                  }
                }}
                className={`${isSheet ? 'w-14 py-1' : 'w-16 py-0.5'} bg-[#13161e] rounded-md px-1.5 font-mono tabular-nums text-[#e6eaf2] text-center outline-none focus:ring-1 focus:ring-[#f59e0b]`}
              />
              <span>ms</span>
            </label>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => store.addFrame(false)}
              title="New Blank Frame"
              className={`${isSheet ? 'px-2.5 py-1.5' : 'px-2 py-1'} rounded-md bg-[#13161e] hover:bg-[#252b3b] text-[11px] text-[#e6eaf2] hover:text-[#fbbf24] flex items-center gap-1 transition-colors`}
            >
              <Plus className="w-3 h-3" />
              <span>Frame</span>
            </button>

            <button
              type="button"
              onClick={() => store.addFrame(true)}
              title="Duplicate Active Frame"
              aria-label="Duplicate frame"
              className={`${isSheet ? 'p-2' : 'p-1.5'} rounded-md bg-[#13161e] hover:bg-[#252b3b] text-[#b8c0d0] hover:text-[#fbbf24] transition-colors`}
            >
              <Copy className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingTagId(null);
                setTagName('walk');
                setTagFrom(Math.max(1, store.activeFrameIndex + 1));
                setTagTo(store.project.frames.length);
                setShowAddTag((v) => (editingTagId ? true : !v));
              }}
              title="Add Animation Tag (click tag to loop, double-click to edit)"
              aria-label="Add animation tag"
              className={`${isSheet ? 'p-2' : 'p-1.5'} rounded-md bg-[#13161e] hover:bg-[#252b3b] text-[#b8c0d0] hover:text-[#fbbf24] transition-colors`}
            >
              <Tag className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => store.deleteFrame(store.activeFrameId)}
              disabled={store.project.frames.length <= 1}
              title="Delete Active Frame"
              aria-label="Delete frame"
              className={`${isSheet ? 'p-2' : 'p-1.5'} rounded-md bg-[#13161e] hover:bg-[#2c1f24] text-[#8a94a8] hover:text-[#ef4444] disabled:opacity-35 transition-colors`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {showOnionSettings && (
        <div className="px-3 py-1.5 bg-[#151821] border-b border-[#2d3444] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] shrink-0">
          <span className="text-[#fbbf24] font-medium">Onion Skin:</span>
          <label className="flex items-center gap-1.5 text-[#8c96a8]">
            <span>Prev</span>
            <select
              aria-label="Previous onion skin frames"
              value={store.view.onionSkinPrevCount}
              onChange={(e) => store.setView((v) => ({ ...v, onionSkinPrevCount: Number(e.target.value), onionSkin: true }))}
              className="bg-[#111318] border border-[#2d3444] rounded px-1.5 py-0.5 font-mono text-[#e5e9f0] outline-none focus:border-[#f59e0b]"
            >
              {[0, 1, 2, 3].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-[#8c96a8]">
            <span>Next</span>
            <select
              aria-label="Next onion skin frames"
              value={store.view.onionSkinNextCount}
              onChange={(e) => store.setView((v) => ({ ...v, onionSkinNextCount: Number(e.target.value), onionSkin: true }))}
              className="bg-[#111318] border border-[#2d3444] rounded px-1.5 py-0.5 font-mono text-[#e5e9f0] outline-none focus:border-[#f59e0b]"
            >
              {[0, 1, 2, 3].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-[#8c96a8]">
            <span>Opacity</span>
            <input
              type="range"
              min={10}
              max={80}
              step={2}
              aria-label="Onion skin opacity"
              value={store.view.onionSkinOpacity}
              onChange={(e) => store.setView((v) => ({ ...v, onionSkinOpacity: Number(e.target.value), onionSkin: true }))}
              className="w-20 accent-[#f59e0b]"
            />
            <span className="font-mono tabular-nums text-[#e5e9f0] w-8 text-right">{store.view.onionSkinOpacity}%</span>
          </label>
          <button
            type="button"
            onClick={() => setShowOnionSettings(false)}
            aria-label="Close onion skin settings"
            className="ml-auto p-0.5 text-[#8c96a8] hover:text-[#e5e9f0]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showAddTag && (
        <div className="px-3 py-1.5 bg-[#151821] border-b border-[#2d3444] flex flex-wrap items-center gap-2 text-[11px] shrink-0">
          <span className="text-[#fbbf24] font-medium">{editingTagId ? 'Edit Tag:' : 'New Tag:'}</span>
          <input
            type="text"
            value={tagName}
            maxLength={32}
            placeholder="idle / walk / attack"
            aria-label="Tag name"
            onChange={(e) => setTagName(e.target.value)}
            className="bg-[#111318] border border-[#2d3444] rounded px-2 py-0.5 text-[#e5e9f0] w-28"
          />
          <label className="flex items-center gap-1 text-[#8c96a8]">
            From
            <input
              type="number"
              min={1}
              max={store.project.frames.length}
              value={tagFrom}
              onChange={(e) => setTagFrom(Number(e.target.value) || 1)}
              className="w-11 bg-[#111318] border border-[#2d3444] rounded px-1 py-0.5 font-mono text-[#e5e9f0] text-center"
            />
          </label>
          <label className="flex items-center gap-1 text-[#8c96a8]">
            To
            <input
              type="number"
              min={1}
              max={store.project.frames.length}
              value={tagTo}
              onChange={(e) => setTagTo(Number(e.target.value) || 1)}
              className="w-11 bg-[#111318] border border-[#2d3444] rounded px-1 py-0.5 font-mono text-[#e5e9f0] text-center"
            />
          </label>
          <div className="flex items-center gap-1">
            {TAG_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Tag color ${c}`}
                onClick={() => setTagColor(c)}
                style={{ backgroundColor: c }}
                className={`w-4 h-4 rounded-sm border ${
                  tagColor === c ? 'border-white scale-110' : 'border-transparent'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              if (editingTagId) {
                store.updateTag(editingTagId, {
                  name: tagName,
                  from: tagFrom - 1,
                  to: tagTo - 1,
                  color: tagColor,
                });
              } else {
                store.addTag(tagName, tagFrom - 1, tagTo - 1, tagColor);
              }
              setEditingTagId(null);
              setShowAddTag(false);
            }}
            className="px-2 py-0.5 rounded bg-[#f59e0b] text-[#111318] font-semibold"
          >
            {editingTagId ? 'Update Tag' : 'Save Tag'}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTagId(null);
              setShowAddTag(false);
            }}
            aria-label="Cancel tag"
            className="p-0.5 text-[#8c96a8] hover:text-[#e5e9f0]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Accessible Active Layer Blend & Opacity strip (mobile sheet only) */}
      {isSheet && store.activeLayer && (
        <div className="px-3 py-2 bg-[#161922] border-b border-[#262d3b] flex items-center gap-2 shrink-0">
          <select
            aria-label="Active layer blend mode"
            value={store.activeLayer.blendMode ?? 'normal'}
            onChange={(e) => store.updateLayer(store.activeLayerId, { blendMode: e.target.value as BlendMode })}
            className="bg-[#111318] border border-[#2d3444] rounded-md px-1.5 py-1 text-[11px] text-[#e6eaf2] outline-none focus:border-[#f59e0b] shrink-0"
          >
            {BLEND_MODES.map((m) => (
              <option key={m.id} value={m.id}>{m.label}</option>
            ))}
          </select>
          <input
            type="range"
            min={0}
            max={255}
            aria-label="Active layer opacity"
            value={store.activeLayer.opacity}
            onChange={(e) => store.updateLayer(store.activeLayerId, { opacity: Number(e.target.value) })}
            className="touch-slider flex-1 min-w-0 accent-[#f59e0b]"
          />
          <span className="font-mono tabular-nums text-[11px] text-[#e6eaf2] w-8 text-right shrink-0">
            {Math.round((store.activeLayer.opacity / 255) * 100)}%
          </span>
        </div>
      )}

      {/* Main Matrix */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className={`${isSheet ? 'w-[172px]' : 'w-44 md:w-[328px]'} shrink-0 border-r border-[#2d3444] flex flex-col min-h-0`}>
          <div className={`${isSheet ? 'h-10' : 'h-9'} shrink-0 px-2 bg-[#161922] border-b border-[#2d3444] flex items-center justify-between gap-1 overflow-x-auto studio-scroll`}>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={store.addLayer}
                title="Add Layer"
                aria-label="Add layer"
                className="p-1 rounded text-[#c3cad6] hover:bg-[#29303e] hover:text-[#fbbf24]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => store.duplicateLayer(store.activeLayerId)}
                title="Duplicate Layer"
                aria-label="Duplicate layer"
                className="p-1 rounded text-[#c3cad6] hover:bg-[#29303e] hover:text-[#fbbf24]"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => store.moveLayer(store.activeLayerId, 'up')}
                title="Move Layer Up"
                aria-label="Move layer up"
                className="p-1 rounded text-[#c3cad6] hover:bg-[#29303e] hover:text-[#e5e9f0]"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => store.moveLayer(store.activeLayerId, 'down')}
                title="Move Layer Down"
                aria-label="Move layer down"
                className="p-1 rounded text-[#c3cad6] hover:bg-[#29303e] hover:text-[#e5e9f0]"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => store.mergeLayerDown(store.activeLayerId)}
                title="Merge Layer Down"
                aria-label="Merge layer down"
                className="p-1 rounded text-[#c3cad6] hover:bg-[#29303e] hover:text-[#fbbf24]"
              >
                <Merge className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => store.deleteLayer(store.activeLayerId)}
                disabled={store.project.layers.length <= 1}
                title="Delete Layer"
                aria-label="Delete layer"
                className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#ef4444] disabled:opacity-35"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
            {store.activeLayer && (
              <div className="hidden md:flex items-center gap-1.5 pr-0.5 shrink-0">
                <select
                  aria-label="Active layer blend mode"
                  title="Active Layer Blend Mode"
                  value={store.activeLayer.blendMode ?? 'normal'}
                  onChange={(e) => store.updateLayer(store.activeLayerId, { blendMode: e.target.value as BlendMode })}
                  className="bg-[#111318] border border-[#2d3444] rounded px-1 py-0.5 text-[10px] text-[#d8dde8] outline-none focus:border-[#f59e0b] w-[70px]"
                >
                  {BLEND_MODES.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
                <input
                  type="range"
                  min={0}
                  max={255}
                  title="Active Layer Opacity"
                  aria-label="Active layer opacity"
                  value={store.activeLayer.opacity}
                  onChange={(e) => store.updateLayer(store.activeLayerId, { opacity: Number(e.target.value) })}
                  className="w-12 accent-[#f59e0b]"
                />
                <span className="font-mono tabular-nums text-[10px] text-[#8c96a8] w-7 text-right">
                  {Math.round((store.activeLayer.opacity / 255) * 100)}%
                </span>
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll">
            {layersReversed.map((layer) => {
              const isSelected = layer.id === store.activeLayerId;
              const isHovered = layer.id === hoveredLayerId;
              return (
                <div
                  key={layer.id}
                  draggable
                  onMouseEnter={() => setHoveredLayerId(layer.id)}
                  onMouseLeave={() => setHoveredLayerId(null)}
                  onDragStart={() => setDragLayerId(layer.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragLayerId && dragLayerId !== layer.id) {
                      store.reorderLayer(dragLayerId, layer.id);
                    }
                    setDragLayerId(null);
                  }}
                  onDragEnd={() => setDragLayerId(null)}
                  onClick={() => store.setActiveLayerId(layer.id)}
                  className={`${isSheet ? 'h-10' : 'h-8'} px-1.5 flex items-center gap-1 border-b border-[#222836] cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#f59e0b]/12 text-[#fbbf24]'
                      : isHovered
                        ? 'bg-[#202633] text-[#e6eaf2]'
                        : 'text-[#c3cad6]'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={layer.visible ? `Hide layer ${layer.name}` : `Show layer ${layer.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      store.updateLayer(layer.id, { visible: !layer.visible });
                    }}
                    className={`p-0.5 rounded hover:bg-[#29303e] ${layer.visible ? 'text-[#c3cad6]' : 'text-[#4f586b]'}`}
                  >
                    {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    aria-label={layer.locked ? `Unlock layer ${layer.name}` : `Lock layer ${layer.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      store.updateLayer(layer.id, { locked: !layer.locked });
                    }}
                    className={`p-0.5 rounded hover:bg-[#29303e] ${layer.locked ? 'text-[#f59e0b]' : 'text-[#4f586b] hover:text-[#8c96a8]'}`}
                  >
                    {layer.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    title={
                      layer.linked
                        ? 'Linked across all frames (click to unlink)'
                        : 'Link this layer across all frames'
                    }
                    aria-label={layer.linked ? `Unlink layer ${layer.name}` : `Link layer ${layer.name}`}
                    aria-pressed={Boolean(layer.linked)}
                    onClick={(e) => {
                      e.stopPropagation();
                      store.toggleLayerLinked(layer.id);
                    }}
                    className={`p-0.5 rounded hover:bg-[#29303e] ${
                      layer.linked ? 'text-[#34d399]' : 'text-[#4f586b] hover:text-[#8c96a8]'
                    }`}
                  >
                    <Link2 className="w-3 h-3" />
                  </button>

                  {editingLayerId === layer.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={layerDraftName}
                      maxLength={48}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setLayerDraftName(e.target.value)}
                      onBlur={() => {
                        if (layerDraftName.trim()) {
                          store.updateLayer(layer.id, { name: layerDraftName.trim() });
                        }
                        setEditingLayerId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          if (layerDraftName.trim()) {
                            store.updateLayer(layer.id, { name: layerDraftName.trim() });
                          }
                          setEditingLayerId(null);
                        }
                        if (e.key === 'Escape') setEditingLayerId(null);
                      }}
                      className="flex-1 min-w-0 bg-[#111318] border border-[#f59e0b] rounded px-1 py-0 text-[11px] text-[#e5e9f0] outline-none"
                    />
                  ) : (
                    <span
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingLayerId(layer.id);
                        setLayerDraftName(layer.name);
                      }}
                      title="Double-click to rename · Drag row to reorder"
                      className="flex-1 min-w-0 truncate text-[12px]"
                    >
                      {layer.name}
                    </span>
                  )}

                  {layer.blendMode && layer.blendMode !== 'normal' && (
                    <span
                      title={`Blend mode: ${layer.blendMode}`}
                      className="font-mono text-[9px] uppercase px-1 rounded bg-[#252b3b] text-[#fbbf24] shrink-0"
                    >
                      {layer.blendMode.slice(0, 3)}
                    </span>
                  )}

                  {layer.opacity < 255 && (
                    <span className="font-mono text-[10px] text-[#8c96a8] shrink-0">
                      {Math.round((layer.opacity / 255) * 100)}%
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Frames Matrix Grid */}
        <div className="flex-1 min-w-0 overflow-auto studio-scroll">
          <div className="inline-flex flex-col min-w-full">
            <div className={`${isSheet ? 'h-10' : 'h-9'} sticky top-0 z-10 bg-[#161922] border-b border-[#2d3444] flex flex-col justify-end`}>
              {/* Clickable tag bars (loop tag range!) */}
              <div className="relative h-4 flex items-center">
                {store.project.tags.map((tag) => {
                  const left = tag.from * colW;
                  const width = Math.max(colW, (tag.to - tag.from + 1) * colW);
                  const isLooping = store.activeTagLoopId === tag.id;
                  return (
                    <div
                      key={tag.id}
                      style={{
                        left,
                        width,
                        backgroundColor: isLooping ? `${tag.color}55` : `${tag.color}28`,
                        borderColor: tag.color,
                      }}
                      className={`absolute top-0.5 h-3.5 rounded-sm border-b-2 px-1 flex items-center justify-between gap-1 text-[10px] text-[#e5e9f0] overflow-hidden ${
                        isLooping ? 'ring-1 ring-[#fbbf24]' : ''
                      }`}
                      title={`Click "${tag.name}" to loop frames ${tag.from + 1}–${tag.to + 1} · Double-click to edit`}
                    >
                      <button
                        type="button"
                        onClick={() => store.setActiveTagLoopId(isLooping ? null : tag.id)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingTagId(tag.id);
                          setTagName(tag.name);
                          setTagFrom(tag.from + 1);
                          setTagTo(tag.to + 1);
                          setTagColor(tag.color);
                          setShowAddTag(true);
                        }}
                        className="truncate font-medium text-left flex-1 hover:text-[#fbbf24]"
                      >
                        {tag.name}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete tag ${tag.name}`}
                        onClick={() => store.deleteTag(tag.id)}
                        className="opacity-60 hover:opacity-100 shrink-0"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Draggable Frame Index headers (Shift+click for batch select) */}
              <div className="flex h-5">
                {store.project.frames.map((frame, fi) => {
                  const isActive = frame.id === store.activeFrameId;
                  const isMulti = selectedFrameIds.includes(frame.id);
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      draggable
                      onDragStart={() => setDragFrameId(frame.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragFrameId && dragFrameId !== frame.id) {
                          store.reorderFrame(dragFrameId, frame.id);
                        }
                        setDragFrameId(null);
                      }}
                      onDragEnd={() => setDragFrameId(null)}
                      onClick={(e) => handleFrameHeaderClick(frame.id, fi, e.shiftKey)}
                      title="Click to select · Shift+click for batch duration · Drag to reorder"
                      className={`${isSheet ? 'w-[44px]' : 'w-[38px]'} shrink-0 font-mono tabular-nums text-[10px] flex items-center justify-center border-r border-[#252b38] transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#f59e0b]/25 text-[#fbbf24] font-semibold'
                          : isMulti
                            ? 'bg-[#f59e0b]/15 text-[#e5e9f0]'
                            : 'text-[#8c96a8] hover:bg-[#212631] hover:text-[#e5e9f0]'
                      }`}
                    >
                      {fi + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cel Rows */}
            {layersReversed.map((layer) => {
              const rowHovered = hoveredLayerId === layer.id;
              return (
                <div
                  key={layer.id}
                  className={`flex ${isSheet ? 'h-10' : 'h-8'} border-b border-[#222836] transition-colors ${
                    rowHovered ? 'bg-[#1e2330]/70' : ''
                  }`}
                  onMouseEnter={() => setHoveredLayerId(layer.id)}
                  onMouseLeave={() => setHoveredLayerId(null)}
                >
                  {store.project.frames.map((frame) => {
                    const isSelected = layer.id === store.activeLayerId && frame.id === store.activeFrameId;
                    const isActiveCol = frame.id === store.activeFrameId;
                    const buf = store.project.cels[celKey(layer.id, frame.id)];
                    return (
                      <button
                        key={`${layer.id}-${frame.id}`}
                        type="button"
                        aria-label={`Cel ${layer.name} frame ${store.project.frames.indexOf(frame) + 1}`}
                        onClick={() => {
                          store.setActiveLayerId(layer.id);
                          store.setActiveFrameId(frame.id);
                        }}
                        className={`${isSheet ? 'w-[44px]' : 'w-[38px]'} h-full shrink-0 border-r border-[#222836] flex items-center justify-center transition-colors relative ${
                          isSelected
                            ? 'bg-[#f59e0b]/18 ring-1 ring-inset ring-[#f59e0b]/85'
                            : isActiveCol
                              ? 'bg-[#212736]/85'
                              : 'hover:bg-[#232938]'
                        }`}
                      >
                        {layer.linked && (
                          <span
                            className="absolute top-0 inset-x-0 h-[2px] bg-[#10b981]/75"
                            aria-hidden="true"
                          />
                        )}
                        <CelThumb
                          buffer={buf}
                          width={store.project.width}
                          height={store.project.height}
                          revision={store.canvasRevision}
                        />
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
