import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Blend, X } from 'lucide-react';
import { bufferToCanvas, createEmptyBuffer } from '../../engine/compositor';
import { applyDropShadow, applyOutline, replaceColorGlobal } from '../../engine/effects';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { EditorStore } from '../../store/useEditorStore';
import { celKey, type EffectsTab } from '../../types/pixel';
import { hexToRgba, normalizeHex } from '../../utils/color';

interface EffectsModalProps {
  store: EditorStore;
}

const TABS: Array<{ id: EffectsTab; label: string }> = [
  { id: 'outline', label: 'Auto-Outline' },
  { id: 'shadow', label: 'Drop Shadow' },
  { id: 'replace', label: 'Replace Color' },
];

export const EffectsModal: React.FC<EffectsModalProps> = ({ store }) => {
  const tab = store.effectsTab;
  const dialogRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  useFocusTrap(dialogRef, true);

  // Outline settings
  const [outlineColor, setOutlineColor] = useState('#181425');
  const [outlineConn, setOutlineConn] = useState<4 | 8>(4);
  const [outlineAllFrames, setOutlineAllFrames] = useState(false);

  // Drop shadow settings
  const [shadowColor, setShadowColor] = useState('#111318');
  const [shadowOx, setShadowOx] = useState(1);
  const [shadowOy, setShadowOy] = useState(2);
  const [shadowOpacity, setShadowOpacity] = useState(65);
  const [shadowAllFrames, setShadowAllFrames] = useState(false);

  // Color replace settings
  const [replaceFrom, setReplaceFrom] = useState(() =>
    store.primaryColor === 'transparent' ? '#feae34' : store.primaryColor,
  );
  const [replaceTo, setReplaceTo] = useState('#fbbf24');
  const [replaceToTransparent, setReplaceToTransparent] = useState(false);
  const [replaceTolerance, setReplaceTolerance] = useState(0);
  const [replaceScope, setReplaceScope] = useState<'cel' | 'layer' | 'sprite'>('layer');

  const activeCelBuffer = useMemo(() => {
    return (
      store.project.cels[celKey(store.activeLayerId, store.activeFrameId)] ??
      createEmptyBuffer(store.project.width, store.project.height)
    );
  }, [store.project, store.activeLayerId, store.activeFrameId]);

  const previewResult = useMemo(() => {
    const { width, height } = store.project;
    if (tab === 'outline') {
      return {
        buffer: applyOutline(
          activeCelBuffer,
          width,
          height,
          hexToRgba(outlineColor, 255),
          outlineConn,
          outlineAllFrames ? null : store.selection,
        ),
        matchCount: null as number | null,
      };
    }
    if (tab === 'shadow') {
      const alpha = Math.max(10, Math.min(255, Math.round((shadowOpacity / 100) * 255)));
      return {
        buffer: applyDropShadow(
          activeCelBuffer,
          width,
          height,
          hexToRgba(shadowColor, alpha),
          shadowOx,
          shadowOy,
        ),
        matchCount: null as number | null,
      };
    }
    const target = hexToRgba(replaceFrom, 255);
    const replacement = replaceToTransparent
      ? { r: 0, g: 0, b: 0, a: 0 }
      : hexToRgba(replaceTo, 255);
    const res = replaceColorGlobal(activeCelBuffer, target, replacement, replaceTolerance);
    return {
      buffer: res.buffer,
      matchCount: res.replacedCount,
    };
  }, [
    tab,
    store.project,
    store.selection,
    activeCelBuffer,
    outlineColor,
    outlineConn,
    outlineAllFrames,
    shadowColor,
    shadowOx,
    shadowOy,
    shadowOpacity,
    replaceFrom,
    replaceTo,
    replaceToTransparent,
    replaceTolerance,
  ]);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const src = bufferToCanvas(previewResult.buffer, store.project.width, store.project.height);
    canvas.width = store.project.width;
    canvas.height = store.project.height;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(src, 0, 0);
  }, [previewResult.buffer, store.project.width, store.project.height]);

  const handleApply = () => {
    if (tab === 'outline') {
      store.runOutlineEffect(outlineColor, outlineConn, outlineAllFrames);
    } else if (tab === 'shadow') {
      store.runDropShadowEffect(shadowColor, shadowOx, shadowOy, shadowOpacity, shadowAllFrames);
    } else {
      store.runGlobalColorReplace(
        replaceFrom,
        replaceToTransparent ? 'transparent' : replaceTo,
        replaceTolerance,
        replaceScope,
      );
    }
    store.setActiveModal(null);
  };

  const quickSwatches = store.project.palette.slice(0, 12);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="effects-modal-title"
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
            <Blend className="w-4 h-4 text-[#fbbf24]" />
            <h2 id="effects-modal-title" className="font-semibold text-[#e6eaf2] text-[14px]">
              Pixel Effects
            </h2>
            <span className="text-[12px] text-[#7c869c]">
              · {store.activeLayer.name}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close effects modal"
            onClick={() => store.setActiveModal(null)}
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-2 border-b border-[#2d3444] flex items-center gap-1 bg-[#161922]">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => store.setEffectsTab(t.id)}
              className={`px-3 py-2 text-[12px] font-medium border-b-2 transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'border-[#f59e0b] text-[#fbbf24]'
                  : 'border-transparent text-[#8c96a8] hover:text-[#e5e9f0]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr] gap-5 overflow-y-auto studio-scroll">
          {/* Controls */}
          <div className="flex flex-col gap-3.5">
            {tab === 'outline' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#8c96a8]">Outline Color</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Outline color picker"
                      value={outlineColor}
                      onChange={(e) => setOutlineColor(e.target.value)}
                      className="w-9 h-8 rounded border border-[#2d3444] bg-transparent cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      aria-label="Outline hex color"
                      value={outlineColor.toUpperCase()}
                      onChange={(e) => {
                        const n = normalizeHex(e.target.value);
                        if (n) setOutlineColor(n);
                      }}
                      className="flex-1 bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[12px] text-[#e5e9f0]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {quickSwatches.map((hex) => (
                      <button
                        key={`out-${hex}`}
                        type="button"
                        aria-label={`Use ${hex} for outline`}
                        onClick={() => setOutlineColor(hex)}
                        style={{ backgroundColor: hex }}
                        className={`w-5 h-5 rounded-sm border ${
                          outlineColor.toLowerCase() === hex.toLowerCase()
                            ? 'border-[#fbbf24] ring-1 ring-[#fbbf24]'
                            : 'border-[#2d3444]'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">
                    Connectivity
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOutlineConn(4)}
                      className={`py-2 px-3 rounded border text-[12px] text-left transition-colors ${
                        outlineConn === 4
                          ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                          : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                      }`}
                    >
                      <div className="font-semibold">4-Way (Crisp)</div>
                      <div className="text-[10px] text-[#8c96a8]">Top, bottom, left, right</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutlineConn(8)}
                      className={`py-2 px-3 rounded border text-[12px] text-left transition-colors ${
                        outlineConn === 8
                          ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                          : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                      }`}
                    >
                      <div className="font-semibold">8-Way (Thick)</div>
                      <div className="text-[10px] text-[#8c96a8]">Includes diagonal corners</div>
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-[12px] text-[#e5e9f0] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={outlineAllFrames}
                    onChange={(e) => setOutlineAllFrames(e.target.checked)}
                    className="accent-[#f59e0b]"
                  />
                  Apply to all frames on &ldquo;{store.activeLayer.name}&rdquo;
                </label>
              </>
            )}

            {tab === 'shadow' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-[#8c96a8]">Shadow Color</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Shadow color picker"
                      value={shadowColor}
                      onChange={(e) => setShadowColor(e.target.value)}
                      className="w-9 h-8 rounded border border-[#2d3444] bg-transparent cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      aria-label="Shadow hex color"
                      value={shadowColor.toUpperCase()}
                      onChange={(e) => {
                        const n = normalizeHex(e.target.value);
                        if (n) setShadowColor(n);
                      }}
                      className="flex-1 bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[12px] text-[#e5e9f0]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px] text-[#8c96a8]">
                      <span>Offset X</span>
                      <span className="font-mono text-[#e5e9f0] tabular-nums">{shadowOx}px</span>
                    </div>
                    <input
                      type="range"
                      min={-8}
                      max={8}
                      value={shadowOx}
                      onChange={(e) => setShadowOx(Number(e.target.value))}
                      className="accent-[#f59e0b]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between text-[11px] text-[#8c96a8]">
                      <span>Offset Y</span>
                      <span className="font-mono text-[#e5e9f0] tabular-nums">{shadowOy}px</span>
                    </div>
                    <input
                      type="range"
                      min={-8}
                      max={8}
                      value={shadowOy}
                      onChange={(e) => setShadowOy(Number(e.target.value))}
                      className="accent-[#f59e0b]"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1">
                  <div className="flex justify-between text-[11px] text-[#8c96a8]">
                    <span>Opacity</span>
                    <span className="font-mono text-[#e5e9f0] tabular-nums">{shadowOpacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={shadowOpacity}
                    onChange={(e) => setShadowOpacity(Number(e.target.value))}
                    className="accent-[#f59e0b]"
                  />
                </label>

                <label className="flex items-center gap-2 text-[12px] text-[#e5e9f0] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={shadowAllFrames}
                    onChange={(e) => setShadowAllFrames(e.target.checked)}
                    className="accent-[#f59e0b]"
                  />
                  Apply to all frames on &ldquo;{store.activeLayer.name}&rdquo;
                </label>
              </>
            )}

            {tab === 'replace' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#8c96a8]">From Color</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        aria-label="Source color picker"
                        value={replaceFrom}
                        onChange={(e) => setReplaceFrom(e.target.value)}
                        className="w-8 h-7 rounded border border-[#2d3444] bg-transparent cursor-pointer shrink-0"
                      />
                      <input
                        type="text"
                        aria-label="Source hex color"
                        value={replaceFrom.toUpperCase()}
                        onChange={(e) => {
                          const n = normalizeHex(e.target.value);
                          if (n) setReplaceFrom(n);
                        }}
                        className="w-full min-w-0 bg-[#111318] border border-[#2d3444] rounded px-2 py-1 font-mono text-[11px] text-[#e5e9f0]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[#8c96a8]">To Color</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        disabled={replaceToTransparent}
                        aria-label="Replacement color picker"
                        value={replaceTo}
                        onChange={(e) => setReplaceTo(e.target.value)}
                        className="w-8 h-7 rounded border border-[#2d3444] bg-transparent cursor-pointer shrink-0 disabled:opacity-40"
                      />
                      <input
                        type="text"
                        disabled={replaceToTransparent}
                        aria-label="Replacement hex color"
                        value={replaceToTransparent ? 'CLEAR' : replaceTo.toUpperCase()}
                        onChange={(e) => {
                          const n = normalizeHex(e.target.value);
                          if (n) setReplaceTo(n);
                        }}
                        className="w-full min-w-0 bg-[#111318] border border-[#2d3444] rounded px-2 py-1 font-mono text-[11px] text-[#e5e9f0] disabled:opacity-50"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {quickSwatches.map((hex) => (
                    <button
                      key={`rep-${hex}`}
                      type="button"
                      title={`Set source color to ${hex}`}
                      aria-label={`Set source color to ${hex}`}
                      onClick={() => setReplaceFrom(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-5 h-5 rounded-sm border ${
                        replaceFrom.toLowerCase() === hex.toLowerCase()
                          ? 'border-[#fbbf24] ring-1 ring-[#fbbf24]'
                          : 'border-[#2d3444]'
                      }`}
                    />
                  ))}
                </div>

                <label className="flex items-center gap-2 text-[12px] text-[#e5e9f0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceToTransparent}
                    onChange={(e) => setReplaceToTransparent(e.target.checked)}
                    className="accent-[#f59e0b]"
                  />
                  Replace with transparent (erase color)
                </label>

                <label className="flex flex-col gap-1">
                  <div className="flex justify-between text-[11px] text-[#8c96a8]">
                    <span>Color Tolerance</span>
                    <span className="font-mono text-[#e5e9f0] tabular-nums">{replaceTolerance}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={128}
                    value={replaceTolerance}
                    onChange={(e) => setReplaceTolerance(Number(e.target.value))}
                    className="accent-[#f59e0b]"
                  />
                </label>

                <div>
                  <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">Scope</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'cel', label: 'Current Cel' },
                        { id: 'layer', label: 'All Frames' },
                        { id: 'sprite', label: 'Entire Sprite' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setReplaceScope(s.id)}
                        className={`py-1.5 rounded border text-[11px] transition-colors ${
                          replaceScope === s.id
                            ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                            : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Live Preview */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] text-[#8c96a8]">
              <span>Active Cel Preview</span>
              {tab === 'replace' && previewResult.matchCount !== null ? (
                <span className="font-mono tabular-nums text-[#fbbf24]">
                  {previewResult.matchCount} match{previewResult.matchCount === 1 ? '' : 'es'} on cel
                </span>
              ) : (
                <span className="font-mono tabular-nums text-[#e5e9f0]">
                  {store.project.width}×{store.project.height} px
                </span>
              )}
            </div>
            <div className="h-56 rounded border border-[#2d3444] checker-bg flex items-center justify-center p-4 overflow-hidden">
              <canvas
                ref={previewRef}
                data-testid="effects-preview-canvas"
                className="pixelated w-full h-full object-contain"
              />
            </div>
            <p className="text-[11px] text-[#8c96a8]">
              Preview shows the effect on frame {store.activeFrameIndex + 1} of{' '}
              <span className="text-[#e5e9f0]">{store.activeLayer.name}</span>. Every effect is one atomic undo step.
            </p>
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
            onClick={handleApply}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111318] font-semibold text-[12px] transition-colors"
          >
            <Blend className="w-3.5 h-3.5" />
            Apply Effect
          </button>
        </div>
      </div>
    </div>
  );
};
