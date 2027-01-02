import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, RotateCcw, X } from 'lucide-react';
import { applyAdjustmentOperation, type AdjustmentOperation } from '../../engine/adjustments';
import { bufferToCanvas, createEmptyBuffer } from '../../engine/compositor';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { EditorStore } from '../../store/useEditorStore';
import { celKey } from '../../types/pixel';

type AdjustmentTab = 'hsl' | 'tone' | 'quick' | 'rotate';

interface AdjustmentsModalProps {
  store: EditorStore;
}

const TABS: ReadonlyArray<{ id: AdjustmentTab; label: string }> = [
  { id: 'hsl', label: 'HSL' },
  { id: 'tone', label: 'Tone' },
  { id: 'quick', label: 'Quick Ops' },
  { id: 'rotate', label: 'Free Rotate' },
];

export const AdjustmentsModal: React.FC<AdjustmentsModalProps> = ({ store }) => {
  const [tab, setTab] = useState<AdjustmentTab>('hsl');
  const [scope, setScope] = useState<'cel' | 'layer' | 'sprite'>('cel');

  // HSL state
  const [hueShift, setHueShift] = useState(0);
  const [satShift, setSatShift] = useState(0);
  const [valShift, setValShift] = useState(0);

  // Tone state
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);

  // Quick op state
  const [quickOp, setQuickOp] = useState<'invert' | 'grayscale' | 'remap'>('grayscale');

  // Free rotation state
  const [angleDeg, setAngleDeg] = useState(15);

  const dialogRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  useFocusTrap(dialogRef, true);

  const activeCelBuffer = useMemo(() => {
    return (
      store.project.cels[celKey(store.activeLayerId, store.activeFrameId)] ??
      createEmptyBuffer(store.project.width, store.project.height)
    );
  }, [store.project, store.activeLayerId, store.activeFrameId]);

  const currentOp = useMemo<AdjustmentOperation>(() => {
    if (tab === 'hsl') {
      return { kind: 'hsl', hueShift, saturationShift: satShift, valueShift: valShift };
    }
    if (tab === 'tone') {
      return { kind: 'tone', brightness, contrast };
    }
    if (tab === 'rotate') {
      return { kind: 'rotate', angleDeg };
    }
    if (quickOp === 'remap') {
      return { kind: 'remap', palette: store.project.palette };
    }
    return { kind: quickOp };
  }, [tab, hueShift, satShift, valShift, brightness, contrast, angleDeg, quickOp, store.project.palette]);

  const previewBuffer = useMemo(() => {
    return applyAdjustmentOperation(
      activeCelBuffer,
      store.project.width,
      store.project.height,
      currentOp,
      scope === 'cel' ? store.selection?.mask ?? null : null,
    );
  }, [activeCelBuffer, store.project.width, store.project.height, currentOp, scope, store.selection]);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const src = bufferToCanvas(previewBuffer, store.project.width, store.project.height);
    canvas.width = store.project.width;
    canvas.height = store.project.height;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(src, 0, 0);
  }, [previewBuffer, store.project.width, store.project.height]);

  const handleReset = () => {
    setHueShift(0);
    setSatShift(0);
    setValShift(0);
    setBrightness(0);
    setContrast(0);
    setAngleDeg(0);
  };

  const isNoOp =
    (tab === 'hsl' && hueShift === 0 && satShift === 0 && valShift === 0) ||
    (tab === 'tone' && brightness === 0 && contrast === 0) ||
    (tab === 'rotate' && ((angleDeg % 360) + 360) % 360 === 0);

  const handleApply = () => {
    if (isNoOp) return;
    const labelMap: Record<AdjustmentTab, string> = {
      hsl: 'HSL Adjustment',
      tone: 'Brightness / Contrast',
      quick: quickOp === 'invert' ? 'Invert Colors' : quickOp === 'grayscale' ? 'Grayscale' : 'Palette Remap',
      rotate: `Rotate ${angleDeg}°`,
    };
    store.applyAdjustment(labelMap[tab], currentOp, scope);
    store.setActiveModal(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="adjustments-modal-title"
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
            <SlidersHorizontal className="w-4 h-4 text-[#fbbf24]" />
            <h2 id="adjustments-modal-title" className="font-semibold text-[#e6eaf2] text-[14px]">
              Color &amp; Transform Adjustments
            </h2>
            <span className="hidden sm:inline text-[12px] text-[#7c869c]">
              · {store.activeLayer.name}
            </span>
          </div>
          <button
            type="button"
            aria-label="Close adjustments modal"
            onClick={() => store.setActiveModal(null)}
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-2 border-b border-[#2d3444] flex items-center gap-1 overflow-x-auto bg-[#161922]">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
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
          <div className="flex flex-col gap-4">
            {tab === 'hsl' && (
              <>
                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11.5px] text-[#8c96a8]">
                    <span>Hue Shift</span>
                    <span className="font-mono text-[#e5e9f0] tabular-nums">{hueShift > 0 ? `+${hueShift}` : hueShift}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={hueShift}
                    onChange={(e) => setHueShift(Number(e.target.value))}
                    className="accent-[#f59e0b] touch-slider"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11.5px] text-[#8c96a8]">
                    <span>Saturation</span>
                    <span className="font-mono text-[#e5e9f0] tabular-nums">{satShift > 0 ? `+${satShift}` : satShift}%</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={satShift}
                    onChange={(e) => setSatShift(Number(e.target.value))}
                    className="accent-[#f59e0b] touch-slider"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11.5px] text-[#8c96a8]">
                    <span>Lightness / Value</span>
                    <span className="font-mono text-[#e5e9f0] tabular-nums">{valShift > 0 ? `+${valShift}` : valShift}%</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={valShift}
                    onChange={(e) => setValShift(Number(e.target.value))}
                    className="accent-[#f59e0b] touch-slider"
                  />
                </label>
              </>
            )}

            {tab === 'tone' && (
              <>
                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11.5px] text-[#8c96a8]">
                    <span>Brightness</span>
                    <span className="font-mono text-[#e5e9f0] tabular-nums">{brightness > 0 ? `+${brightness}` : brightness}</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    className="accent-[#f59e0b] touch-slider"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11.5px] text-[#8c96a8]">
                    <span>Contrast</span>
                    <span className="font-mono text-[#e5e9f0] tabular-nums">{contrast > 0 ? `+${contrast}` : contrast}</span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={contrast}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    className="accent-[#f59e0b] touch-slider"
                  />
                </label>
              </>
            )}

            {tab === 'quick' && (
              <div className="flex flex-col gap-2">
                {(
                  [
                    { id: 'grayscale', title: 'Grayscale', desc: 'Convert colors to perceptual luminance' },
                    { id: 'invert', title: 'Invert Colors', desc: 'Flip RGB channels while keeping alpha' },
                    { id: 'remap', title: 'Remap to Active Palette', desc: `Snap every pixel to the nearest of ${store.project.palette.length} swatches` },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setQuickOp(item.id)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      quickOp === item.id
                        ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                        : 'border-[#2d3444] bg-[#111318] text-[#c3cad6] hover:bg-[#1d222e]'
                    }`}
                  >
                    <div className="text-[12.5px] font-semibold">{item.title}</div>
                    <div className="text-[11px] text-[#8c96a8] mt-0.5">{item.desc}</div>
                  </button>
                ))}
              </div>
            )}

            {tab === 'rotate' && (
              <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-[11.5px] text-[#8c96a8]">
                    <span>Angle (Nearest-Neighbor)</span>
                    <span className="font-mono text-[#e5e9f0] tabular-nums">{angleDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={angleDeg}
                    onChange={(e) => setAngleDeg(Number(e.target.value))}
                    className="accent-[#f59e0b] touch-slider"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[-45, -15, 15, 30, 45, 180].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAngleDeg(preset)}
                      className={`px-2.5 py-1 rounded border font-mono text-[11px] ${
                        angleDeg === preset
                          ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                          : 'border-[#2d3444] bg-[#111318] text-[#c3cad6] hover:text-[#e5e9f0]'
                      }`}
                    >
                      {preset > 0 ? `+${preset}°` : `${preset}°`}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#8c96a8]">
                  Uses crisp integer nearest-neighbor mapping with zero anti-aliasing or blur.
                </p>
              </div>
            )}

            <div className="pt-2 border-t border-[#262d3b]">
              <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">Apply To</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'cel', label: store.selection ? 'Selection' : 'Active Cel' },
                    { id: 'layer', label: 'Layer Frames' },
                    { id: 'sprite', label: 'Whole Sprite' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setScope(s.id)}
                    className={`py-1.5 rounded border text-[11px] font-medium transition-colors ${
                      scope === s.id
                        ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                        : 'border-[#2d3444] bg-[#111318] text-[#c3cad6] hover:text-[#e5e9f0]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] text-[#8c96a8]">
              <span>Live Cel Preview</span>
              <span className="font-mono tabular-nums text-[#e5e9f0]">
                {store.project.width}×{store.project.height} px
              </span>
            </div>
            <div className="h-56 rounded-lg border border-[#2d3444] checker-bg flex items-center justify-center p-4 overflow-hidden">
              <canvas
                ref={previewRef}
                data-testid="adjustments-preview-canvas"
                className="pixelated w-full h-full object-contain"
              />
            </div>
            <p className="text-[11px] text-[#8c96a8]">
              Frame {store.activeFrameIndex + 1} of <span className="text-[#e5e9f0]">{store.activeLayer.name}</span>.
              Applies as a single undoable step.
            </p>
          </div>
        </div>

        <div className="px-4 py-3 bg-[#212631] border-t border-[#2d3444] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-[#2d3444] text-[#9aa5b8] hover:text-[#e5e9f0] text-[12px]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => store.setActiveModal(null)}
              className="px-3 py-1.5 rounded border border-[#2d3444] text-[#c3cad6] hover:text-[#e5e9f0] text-[12px]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isNoOp}
              onClick={handleApply}
              className="px-4 py-1.5 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111318] font-semibold text-[12px] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
