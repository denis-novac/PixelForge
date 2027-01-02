import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Download, FolderOpen, Pipette, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { EditorStore } from '../store/useEditorStore';
import { hexToRgba, hsvToRgb, normalizeHex, rgbaToHex, rgbToHsv } from '../utils/color';
import { BUILTIN_PALETTES } from '../utils/constants';

interface ColorPanelProps {
  store: EditorStore;
  compactHeader?: boolean;
}

const MAX_RECENT_COLORS = 8;

const DEFAULT_RECENT_COLORS = [
  '#feae34',
  '#e43b44',
  '#c0cbdc',
  '#5a6988',
  '#181425',
  '#fee761',
];

export const ColorPanel: React.FC<ColorPanelProps> = ({ store, compactHeader = false }) => {
  const [target, setTarget] = useState<'primary' | 'secondary'>('primary');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const recentColors =
    store.recentColors.length > 0
      ? store.recentColors.slice(0, MAX_RECENT_COLORS)
      : DEFAULT_RECENT_COLORS;
  const activeColor = target === 'primary' ? store.primaryColor : store.secondaryColor;
  const effectiveHex = activeColor === 'transparent' ? '#000000' : activeColor;
  const rgb = hexToRgba(effectiveHex, 255);
  const [hsv, setHsv] = useState(() => rgbToHsv(rgb.r, rgb.g, rgb.b));
  const [hexDraft, setHexDraft] = useState(effectiveHex);
  const svCanvasRef = useRef<HTMLCanvasElement>(null);
  const draggingSvRef = useRef(false);

  useEffect(() => {
    if (activeColor === 'transparent') return;
    const c = hexToRgba(activeColor, 255);
    setHsv(rgbToHsv(c.r, c.g, c.b));
    setHexDraft(activeColor);
  }, [activeColor]);

  // Persist settled primary colors into Recent Colors strip
  useEffect(() => {
    const color = store.primaryColor;
    if (color === 'transparent') return;
    const timer = window.setTimeout(() => {
      store.pushRecentColor(color);
    }, 320);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.primaryColor, store.pushRecentColor]);

  useEffect(() => {
    const canvas = svCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const pure = hsvToRgb(hsv.h, 100, 100);
    ctx.fillStyle = `rgb(${pure.r}, ${pure.g}, ${pure.b})`;
    ctx.fillRect(0, 0, w, h);

    const whiteGrad = ctx.createLinearGradient(0, 0, w, 0);
    whiteGrad.addColorStop(0, 'rgba(255,255,255,1)');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, w, h);

    const blackGrad = ctx.createLinearGradient(0, 0, 0, h);
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, w, h);
  }, [hsv.h]);

  const applyColorHex = useCallback(
    (hex: string) => {
      if (target === 'primary') {
        store.setPrimaryColor(hex);
      } else {
        store.setSecondaryColor(hex);
      }
    },
    [store, target],
  );

  const pickSvAt = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = svCanvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const s = Math.max(0, Math.min(100, Math.round(((clientX - rect.left) / rect.width) * 100)));
      const v = Math.max(0, Math.min(100, Math.round((1 - (clientY - rect.top) / rect.height) * 100)));
      const nextHsv = { h: hsv.h, s, v };
      setHsv(nextHsv);
      const nextRgb = hsvToRgb(nextHsv.h, nextHsv.s, nextHsv.v);
      const hex = rgbaToHex(nextRgb.r, nextRgb.g, nextRgb.b);
      setHexDraft(hex);
      applyColorHex(hex);
    },
    [hsv.h, applyColorHex],
  );

  const selectedPaletteIndex = store.project.palette.indexOf(
    activeColor === 'transparent' ? '' : activeColor.toLowerCase(),
  );

  return (
    <section className="flex flex-col border-b border-[#262d3b] min-h-0 flex-1 overflow-hidden">
      <div className="px-3 py-2 border-b border-[#262d3b] flex items-center justify-between">
        <h2 className="text-[12px] font-medium text-[#b8c0d0]">
          {compactHeader ? 'Quick Actions' : 'Color & Palette'}
        </h2>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={store.extractPaletteFromSprite}
            title="Extract palette from sprite colors"
            aria-label="Extract palette from sprite"
            className="p-1 rounded-md text-[#7c869c] hover:bg-[#232938] hover:text-[#fbbf24] transition-colors"
          >
            <Pipette className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              store.setEffectsTab('replace');
              store.setActiveModal('effects');
            }}
            title="Replace color across sprite"
            aria-label="Replace color across sprite"
            className="p-1 rounded-md text-[#7c869c] hover:bg-[#232938] hover:text-[#fbbf24] transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => {
              const p = store.primaryColor;
              store.setPrimaryColor(store.secondaryColor);
              store.setSecondaryColor(p);
            }}
            title="Swap Primary & Secondary colors (X)"
            aria-label="Swap primary and secondary colors"
            className="p-1 rounded-md text-[#7c869c] hover:bg-[#232938] hover:text-[#e6eaf2] transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="px-3 py-2 flex flex-col gap-2 overflow-y-auto studio-scroll min-h-0 flex-1">
        {/* Primary / Secondary selector + dedicated Transparent swatch (keeps palette grid clean!) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTarget('primary')}
            aria-label="Edit primary color"
            className={`flex-1 h-8 rounded-md flex items-center gap-2 px-2 transition-colors ${
              target === 'primary'
                ? 'bg-[#232938] ring-1 ring-inset ring-[#f59e0b]/70'
                : 'bg-[#12151d] hover:bg-[#1e232f]'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-[3px] shadow-sm ring-1 ring-black/40 shrink-0 ${
                store.primaryColor === 'transparent' ? 'checker-bg-sm' : ''
              }`}
              style={
                store.primaryColor === 'transparent'
                  ? undefined
                  : { backgroundColor: store.primaryColor }
              }
            />
            <span className="text-[11px] font-medium text-[#e6eaf2] truncate">Primary</span>
          </button>

          <button
            type="button"
            onClick={() => setTarget('secondary')}
            aria-label="Edit secondary color"
            className={`flex-1 h-8 rounded-md flex items-center gap-2 px-2 transition-colors ${
              target === 'secondary'
                ? 'bg-[#232938] ring-1 ring-inset ring-[#f59e0b]/70'
                : 'bg-[#12151d] hover:bg-[#1e232f]'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-[3px] shadow-sm ring-1 ring-black/40 shrink-0 ${
                store.secondaryColor === 'transparent' ? 'checker-bg-sm' : ''
              }`}
              style={
                store.secondaryColor === 'transparent'
                  ? undefined
                  : { backgroundColor: store.secondaryColor }
              }
            />
            <span className="text-[11px] font-medium text-[#d8dde8] truncate">
              {store.secondaryColor === 'transparent' ? 'Erase' : 'Secondary'}
            </span>
          </button>

          <button
            type="button"
            title="Set Transparent / Erase (left: primary · right: secondary)"
            aria-label="Transparent color swatch"
            onClick={() => store.setPrimaryColor('transparent')}
            onContextMenu={(e) => {
              e.preventDefault();
              store.setSecondaryColor('transparent');
            }}
            className={`w-8 h-8 rounded-md checker-bg-sm shrink-0 transition-all ${
              store.primaryColor === 'transparent'
                ? 'ring-2 ring-[#f59e0b]'
                : 'ring-1 ring-inset ring-white/10 hover:ring-white/35'
            }`}
          />
        </div>

        {/* HSV Saturation / Value square */}
        <div className="relative w-full h-[88px] shrink-0">
          <div className="w-full h-full rounded-md overflow-hidden ring-1 ring-inset ring-white/10 cursor-crosshair">
            <canvas
              ref={svCanvasRef}
              width={200}
              height={88}
              className="w-full h-full block"
              style={{ imageRendering: 'auto' }}
              onPointerDown={(e) => {
                draggingSvRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                pickSvAt(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!draggingSvRef.current) return;
                pickSvAt(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                draggingSvRef.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onPointerCancel={(e) => {
                draggingSvRef.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
            />
          </div>
          <span
            className="pointer-events-none absolute w-3 h-3 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.85)] -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${hsv.s}%`,
              top: `${100 - hsv.v}%`,
            }}
          />
        </div>

        {/* Custom Hue slider */}
        <input
          type="range"
          min={0}
          max={359}
          aria-label="Hue"
          value={hsv.h}
          onChange={(e) => {
            const h = Number(e.target.value);
            const nextHsv = { ...hsv, h };
            setHsv(nextHsv);
            const nextRgb = hsvToRgb(nextHsv.h, nextHsv.s, nextHsv.v);
            const hex = rgbaToHex(nextRgb.r, nextRgb.g, nextRgb.b);
            setHexDraft(hex);
            applyColorHex(hex);
          }}
          className="hue-slider w-full"
        />

        {/* Hex + RGB numeric inputs */}
        <div className="grid grid-cols-[1.85fr_1fr_1fr_1fr] gap-1.5">
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-[#7c869c]">Hex</span>
            <input
              type="text"
              value={hexDraft}
              aria-label="Hex color"
              onChange={(e) => {
                setHexDraft(e.target.value);
                const norm = normalizeHex(e.target.value);
                if (norm) applyColorHex(norm);
              }}
              onBlur={() => setHexDraft(effectiveHex)}
              className="w-full bg-[#12151d] hover:bg-[#181c26] rounded-md px-2 py-1 font-mono text-[11px] text-[#e6eaf2] uppercase outline-none focus:ring-1 focus:ring-[#f59e0b]"
            />
          </label>
          {(['r', 'g', 'b'] as const).map((ch) => (
            <label key={ch} className="flex flex-col gap-0.5">
              <span className="text-[10px] text-[#7c869c] uppercase">{ch}</span>
              <input
                type="number"
                min={0}
                max={255}
                aria-label={`${ch.toUpperCase()} channel`}
                value={rgb[ch]}
                onChange={(e) => {
                  const val = Math.max(0, Math.min(255, Number(e.target.value) || 0));
                  const next = { ...rgb, [ch]: val };
                  const hex = rgbaToHex(next.r, next.g, next.b);
                  setHexDraft(hex);
                  applyColorHex(hex);
                }}
                className="w-full bg-[#12151d] hover:bg-[#181c26] rounded-md px-0.5 py-1 font-mono tabular-nums text-[11px] text-[#e6eaf2] text-center outline-none focus:ring-1 focus:ring-[#f59e0b]"
              />
            </label>
          ))}
        </div>

        {/* Recent Colors Strip */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[10.5px] text-[#7c869c] shrink-0">Recent</span>
          <div className="flex items-center gap-1 flex-1 justify-end">
            {recentColors.map((hex) => (
              <button
                key={`recent-${hex}`}
                type="button"
                title={`${hex.toUpperCase()} (Left: Primary · Right: Secondary)`}
                aria-label={`Recent color ${hex}`}
                onClick={() => store.setPrimaryColor(hex)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  store.setSecondaryColor(hex);
                }}
                style={{ backgroundColor: hex }}
                className={`w-4 h-4 rounded-[3px] transition-transform hover:scale-110 ${
                  store.primaryColor.toLowerCase() === hex
                    ? 'ring-1.5 ring-white'
                    : 'ring-1 ring-inset ring-black/35'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Palette preset + Import/Export */}
        <div className="flex items-center gap-1.5 pt-1.5 border-t border-[#262d3b]">
          <select
            aria-label="Load palette preset"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                store.loadPalettePreset(e.target.value);
                e.target.value = '';
              }
            }}
            className="flex-1 min-w-0 bg-[#12151d] hover:bg-[#1e232f] rounded-md px-2 py-1 text-[11px] text-[#c8d0de] outline-none cursor-pointer"
          >
            <option value="">Load Preset...</option>
            {BUILTIN_PALETTES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.colors.length})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void store.importPaletteFile()}
            title="Import Palette (.hex, .gpl, .png)"
            aria-label="Import palette"
            className="p-1.5 rounded-md bg-[#12151d] hover:bg-[#232938] text-[#aeb7c8] hover:text-[#fbbf24] transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => store.setActiveModal('export')}
            title="Export Palette (.hex, .gpl, .png)"
            aria-label="Export palette"
            className="p-1.5 rounded-md bg-[#12151d] hover:bg-[#232938] text-[#aeb7c8] hover:text-[#fbbf24] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Clean 8-column Palette Swatches (zero orphan transparent tile!) */}
        <div className="grid grid-cols-8 gap-1 p-1.5 bg-[#12151d] rounded-md">
          {store.project.palette.map((color, idx) => {
            const isPrimary = store.primaryColor.toLowerCase() === color.toLowerCase();
            const isSecondary = store.secondaryColor.toLowerCase() === color.toLowerCase();
            return (
              <button
                key={`${color}-${idx}`}
                type="button"
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx !== null && dragIdx !== idx) {
                    store.reorderPaletteColor(dragIdx, idx);
                  }
                  setDragIdx(null);
                }}
                onDragEnd={() => setDragIdx(null)}
                title={`${color.toUpperCase()} (Left: Primary · Right: Secondary · Drag: reorder)`}
                aria-label={`Palette color ${color}`}
                onClick={() => store.setPrimaryColor(color)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  store.setSecondaryColor(color);
                }}
                style={{ backgroundColor: color }}
                className={`aspect-square rounded-[3px] transition-transform cursor-grab active:cursor-grabbing ${
                  isPrimary
                    ? 'ring-2 ring-white shadow-md scale-105 z-10'
                    : isSecondary
                      ? 'ring-2 ring-[#10b981]'
                      : 'ring-1 ring-inset ring-black/25 hover:scale-105 hover:ring-white/60'
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (activeColor !== 'transparent') store.addPaletteColor(activeColor);
            }}
            disabled={activeColor === 'transparent'}
            className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-md bg-[#1f2430] hover:bg-[#282f40] text-[11px] font-medium text-[#e6eaf2] hover:text-[#fbbf24] disabled:opacity-40 transition-colors"
          >
            <Plus className="w-3 h-3" />
            Add Color
          </button>
          <button
            type="button"
            disabled={selectedPaletteIndex === -1}
            onClick={() => {
              if (selectedPaletteIndex !== -1) store.removePaletteColor(selectedPaletteIndex);
            }}
            title="Remove selected swatch from palette"
            aria-label="Delete selected swatch"
            className="p-1.5 rounded-md bg-[#1f2430] hover:bg-[#2c1f24] text-[#8a94a8] hover:text-[#ef4444] disabled:opacity-35 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};
