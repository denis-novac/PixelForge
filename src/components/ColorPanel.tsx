import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Download, FolderOpen, Pipette, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { EditorStore } from '../store/useEditorStore';
import { hexToRgba, hsvToRgb, normalizeHex, rgbaToHex, rgbToHsv } from '../utils/color';
import { BUILTIN_PALETTES } from '../utils/constants';

interface ColorPanelProps {
  store: EditorStore;
}

export const ColorPanel: React.FC<ColorPanelProps> = ({ store }) => {
  const [target, setTarget] = useState<'primary' | 'secondary'>('primary');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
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
    <section className="flex flex-col border-b border-[#2d3444] min-h-0 flex-1 overflow-hidden">
      <div className="px-3 py-2 border-b border-[#2d3444] flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#8c96a8]">
          Color &amp; Palette
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={store.extractPaletteFromSprite}
            title="Extract palette from sprite colors"
            aria-label="Extract palette from sprite"
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#fbbf24] transition-colors"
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
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#fbbf24] transition-colors"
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
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0] transition-colors"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-3 flex flex-col gap-2.5 overflow-y-auto studio-scroll min-h-0 flex-1">
        {/* Swatch selector with overlap visual */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTarget('primary')}
            aria-label="Edit primary color"
            className={`flex-1 h-8 rounded border flex items-center gap-2 px-1.5 transition-colors ${
              target === 'primary'
                ? 'border-[#f59e0b] bg-[#212631]'
                : 'border-[#2d3444] bg-[#111318] hover:border-[#4b556e]'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-sm border border-black/40 shrink-0 ${
                store.primaryColor === 'transparent' ? 'checker-bg-sm' : ''
              }`}
              style={
                store.primaryColor === 'transparent'
                  ? undefined
                  : { backgroundColor: store.primaryColor }
              }
            />
            <span className="text-[11px] text-[#e5e9f0] truncate">Primary</span>
          </button>

          <button
            type="button"
            onClick={() => setTarget('secondary')}
            aria-label="Edit secondary color"
            className={`flex-1 h-8 rounded border flex items-center gap-2 px-1.5 transition-colors ${
              target === 'secondary'
                ? 'border-[#f59e0b] bg-[#212631]'
                : 'border-[#2d3444] bg-[#111318] hover:border-[#4b556e]'
            }`}
          >
            <span
              className={`w-5 h-5 rounded-sm border border-black/40 shrink-0 ${
                store.secondaryColor === 'transparent' ? 'checker-bg-sm' : ''
              }`}
              style={
                store.secondaryColor === 'transparent'
                  ? undefined
                  : { backgroundColor: store.secondaryColor }
              }
            />
            <span className="text-[11px] text-[#e5e9f0] truncate">
              {store.secondaryColor === 'transparent' ? 'Erase' : 'Secondary'}
            </span>
          </button>
        </div>

        {/* HSV Saturation / Value square */}
        <div className="relative w-full h-28 shrink-0">
          <div className="w-full h-full rounded overflow-hidden border border-[#2d3444] cursor-crosshair">
            <canvas
              ref={svCanvasRef}
              width={200}
              height={112}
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
                e.currentTarget.releasePointerCapture(e.pointerId);
              }}
            />
          </div>
          <span
            className="pointer-events-none absolute w-3 h-3 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.8)] -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${hsv.s}%`,
              top: `${100 - hsv.v}%`,
            }}
          />
        </div>

        {/* Hue slider */}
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
          className="w-full h-3 rounded-sm appearance-none cursor-pointer border border-[#2d3444]"
          style={{
            background:
              'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
          }}
        />

        {/* Hex + RGB numeric inputs */}
        <div className="grid grid-cols-[1.85fr_1fr_1fr_1fr] gap-1">
          <label className="flex flex-col gap-0.5">
            <span className="text-[10px] text-[#8c96a8]">Hex</span>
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
              className="w-full bg-[#111318] border border-[#2d3444] rounded px-1.5 py-0.5 font-mono text-[11px] text-[#e5e9f0] uppercase"
            />
          </label>
          {(['r', 'g', 'b'] as const).map((ch) => (
            <label key={ch} className="flex flex-col gap-0.5">
              <span className="text-[10px] text-[#8c96a8] uppercase">{ch}</span>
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
                className="w-full bg-[#111318] border border-[#2d3444] rounded px-0.5 py-0.5 font-mono tabular-nums text-[11px] text-[#e5e9f0] text-center"
              />
            </label>
          ))}
        </div>

        {/* Palette preset + Import/Export */}
        <div className="flex items-center gap-1 pt-1 border-t border-[#2d3444]">
          <select
            aria-label="Load palette preset"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                store.loadPalettePreset(e.target.value);
                e.target.value = '';
              }
            }}
            className="flex-1 min-w-0 bg-[#111318] border border-[#2d3444] rounded px-1.5 py-1 text-[11px] text-[#c3cad6]"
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
            className="p-1 rounded border border-[#2d3444] bg-[#212631] text-[#c3cad6] hover:text-[#fbbf24] transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => store.setActiveModal('export')}
            title="Export Palette (.hex, .gpl, .png)"
            aria-label="Export palette"
            className="p-1 rounded border border-[#2d3444] bg-[#212631] text-[#c3cad6] hover:text-[#fbbf24] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Palette swatches grid with drag-and-drop reordering */}
        <div className="grid grid-cols-8 gap-0.5 p-1 bg-[#111318] border border-[#2d3444] rounded">
          <button
            type="button"
            title="Transparent / Erase (left: primary · right: secondary)"
            aria-label="Transparent color swatch"
            onClick={() => store.setPrimaryColor('transparent')}
            onContextMenu={(e) => {
              e.preventDefault();
              store.setSecondaryColor('transparent');
            }}
            className={`aspect-square rounded-[2px] checker-bg-sm border ${
              store.primaryColor === 'transparent'
                ? 'border-[#fbbf24] ring-1 ring-[#fbbf24]'
                : 'border-black/40 hover:border-white/60'
            }`}
          />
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
                className={`aspect-square rounded-[2px] border transition-transform cursor-grab active:cursor-grabbing ${
                  isPrimary
                    ? 'border-white ring-1 ring-[#f59e0b] scale-105 z-10'
                    : isSecondary
                      ? 'border-[#10b981] ring-1 ring-[#10b981]'
                      : 'border-black/30 hover:border-white/70'
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (activeColor !== 'transparent') store.addPaletteColor(activeColor);
            }}
            disabled={activeColor === 'transparent'}
            className="flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded bg-[#212631] border border-[#2d3444] text-[11px] text-[#e5e9f0] hover:border-[#f59e0b]/70 hover:text-[#fbbf24] disabled:opacity-40 transition-colors"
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
            className="p-1.5 rounded bg-[#212631] border border-[#2d3444] text-[#8c96a8] hover:text-[#ef4444] hover:border-[#ef4444]/50 disabled:opacity-35 transition-colors"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
    </section>
  );
};
