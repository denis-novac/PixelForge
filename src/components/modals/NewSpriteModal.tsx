import React, { useEffect, useRef, useState } from 'react';
import { FolderOpen, ImagePlus, LayoutTemplate, Trash2, X } from 'lucide-react';
import { bufferToCanvas, compositeFrame } from '../../engine/compositor';
import { STARTER_TEMPLATES, type SpriteTemplate } from '../../engine/templates';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { EditorStore } from '../../store/useEditorStore';
import type { BackgroundChoice } from '../../types/pixel';
import { DEFAULT_CANVAS_PRESETS, MAX_CANVAS_SIZE } from '../../utils/constants';

interface NewSpriteModalProps {
  store: EditorStore;
}

const TemplateThumb: React.FC<{ template: SpriteTemplate }> = ({ template }) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const proj = template.build();
    const frame = proj.frames[0];
    if (!frame) return;
    const buf = compositeFrame(proj, frame.id);
    const src = bufferToCanvas(buf, proj.width, proj.height);
    canvas.width = proj.width;
    canvas.height = proj.height;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, proj.width, proj.height);
    ctx.drawImage(src, 0, 0);
  }, [template]);

  return (
    <canvas
      ref={ref}
      className="w-10 h-10 object-contain pixelated"
      aria-hidden="true"
    />
  );
};

export const NewSpriteModal: React.FC<NewSpriteModalProps> = ({ store }) => {
  const [name, setName] = useState('Untitled Sprite');
  const [width, setWidth] = useState(32);
  const [height, setHeight] = useState(32);
  const [bg, setBg] = useState<BackgroundChoice>('transparent');
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    store.createNewSprite(name, width, height, bg);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-sprite-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) store.setActiveModal(null);
      }}
    >
      <div
        ref={dialogRef}
        className="dialog-enter w-full max-w-3xl bg-[#191d27] border border-[#2f3749] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
      >
        <div className="px-4 py-3 bg-[#1f2430] border-b border-[#2a3142] flex items-center justify-between">
          <h2 id="new-sprite-title" className="font-semibold text-[#e6eaf2] text-[14px]">
            New Sprite / Open Project
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={() => store.setActiveModal(null)}
            className="p-1 rounded-md text-[#8a94a8] hover:bg-[#293040] hover:text-[#e6eaf2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto studio-scroll">
          {/* Curated Starter Templates */}
          <div className="px-4 pt-3.5 pb-3.5 border-b border-[#262d3b] bg-[#151821]">
            <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#d8dde8] mb-2">
              <LayoutTemplate className="w-3.5 h-3.5 text-[#fbbf24]" />
              <span>Start from a Template</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => store.loadTemplate(tpl.id)}
                  title={tpl.description}
                  className="p-2 rounded border border-[#2d3444] bg-[#111318] hover:border-[#f59e0b]/70 hover:bg-[#1b1f29] flex flex-col items-center gap-1.5 text-center transition-colors"
                >
                  <div className="w-12 h-12 rounded border border-[#2d3444] checker-bg-sm flex items-center justify-center p-1">
                    <TemplateThumb template={tpl} />
                  </div>
                  <div className="w-full min-w-0">
                    <div className="text-[11px] font-medium text-[#e5e9f0] truncate">{tpl.name}</div>
                    <div className="font-mono text-[9px] text-[#8c96a8]">{tpl.sizeLabel}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 grid grid-cols-1 md:grid-cols-[1.1fr_0.9fr] gap-5">
            {/* Left: Create form */}
            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium text-[#8c96a8]">Project Name</span>
              <input
                type="text"
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 text-[#e5e9f0] text-[13px]"
              />
            </label>

            <div>
              <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">Size Presets</span>
              <div className="grid grid-cols-3 gap-1.5">
                {DEFAULT_CANVAS_PRESETS.map((preset) => {
                  const selected = width === preset.w && height === preset.h;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setWidth(preset.w);
                        setHeight(preset.h);
                      }}
                      className={`p-2 rounded border text-left transition-colors ${
                        selected
                          ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                          : 'border-[#2d3444] bg-[#111318] text-[#c3cad6] hover:border-[#4b556e]'
                      }`}
                    >
                      <div className="font-mono font-semibold text-[12px]">{preset.label}</div>
                      <div className="text-[10px] text-[#8c96a8] truncate">{preset.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#8c96a8]">Width (px)</span>
                <input
                  type="number"
                  min={1}
                  max={MAX_CANVAS_SIZE}
                  value={width}
                  onChange={(e) => setWidth(Math.max(1, Math.min(MAX_CANVAS_SIZE, Number(e.target.value) || 1)))}
                  className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono tabular-nums text-[#e5e9f0]"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[#8c96a8]">Height (px)</span>
                <input
                  type="number"
                  min={1}
                  max={MAX_CANVAS_SIZE}
                  value={height}
                  onChange={(e) => setHeight(Math.max(1, Math.min(MAX_CANVAS_SIZE, Number(e.target.value) || 1)))}
                  className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono tabular-nums text-[#e5e9f0]"
                />
              </label>
            </div>

            <div>
              <span className="text-[11px] font-medium text-[#8c96a8] block mb-1.5">Background</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'transparent', label: 'Transparent' },
                    { id: 'white', label: 'Solid White' },
                    { id: 'dark', label: 'Solid Dark' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBg(opt.id)}
                    className={`py-1.5 px-2 rounded border text-[11px] transition-colors ${
                      bg === opt.id
                        ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                        : 'border-[#2d3444] bg-[#111318] text-[#c3cad6] hover:border-[#4b556e]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1 flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 py-2 px-4 rounded bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111318] font-semibold text-[12px] transition-colors"
              >
                Create Sprite
              </button>
            </div>
          </form>

          {/* Right: Open local + Recent IndexedDB projects */}
          <div className="flex flex-col gap-3 md:border-l md:border-[#2d3444] md:pl-5">
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-[#8c96a8]">Open From Disk</span>
              <button
                type="button"
                onClick={() => void store.openLocalFile()}
                className="w-full py-2 px-3 rounded border border-[#2d3444] bg-[#212631] hover:border-[#f59e0b]/60 hover:text-[#fbbf24] text-[#e5e9f0] text-[12px] flex items-center gap-2 transition-colors"
              >
                <FolderOpen className="w-4 h-4" />
                Open Project (.pxproj.json)
              </button>
              <button
                type="button"
                onClick={() => void store.importImage(true)}
                className="w-full py-2 px-3 rounded border border-[#2d3444] bg-[#212631] hover:border-[#f59e0b]/60 hover:text-[#fbbf24] text-[#e5e9f0] text-[12px] flex items-center gap-2 transition-colors"
              >
                <ImagePlus className="w-4 h-4" />
                Import Image (PNG / JPG / WebP)
              </button>
            </div>

            <div className="flex flex-col gap-1.5 flex-1 min-h-0">
              <span className="text-[11px] font-medium text-[#8c96a8]">Recent Browser Projects</span>
              {store.recentProjects.length === 0 ? (
                <div className="p-3 rounded border border-dashed border-[#2d3444] text-[11px] text-[#8c96a8]">
                  Projects auto-save here locally in IndexedDB as you work.
                </div>
              ) : (
                <div className="flex flex-col gap-1.5 max-h-52 overflow-y-auto studio-scroll pr-1">
                  {store.recentProjects.map((rec) => (
                    <div
                      key={rec.id}
                      className="group flex items-center gap-2.5 p-1.5 rounded border border-[#2d3444] bg-[#111318] hover:border-[#4b556e] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => void store.openRecentProject(rec.id)}
                        className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                      >
                        <div className="w-9 h-9 rounded border border-[#2d3444] checker-bg-sm flex items-center justify-center shrink-0 overflow-hidden">
                          {rec.thumbnailDataUrl ? (
                            <img
                              src={rec.thumbnailDataUrl}
                              alt={rec.name}
                              className="w-full h-full object-contain pixelated"
                            />
                          ) : (
                            <span className="font-mono text-[9px] text-[#8c96a8]">
                              {rec.width}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[12px] text-[#e5e9f0] font-medium truncate">
                            {rec.name}
                          </div>
                          <div className="font-mono text-[10px] text-[#8c96a8]">
                            {rec.width}×{rec.height} · {rec.frameCount}f
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove recent project ${rec.name}`}
                        onClick={() => void store.deleteRecentProject(rec.id)}
                        className="p-1 rounded text-[#555f73] hover:text-[#ef4444] opacity-70 group-hover:opacity-100"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
};
