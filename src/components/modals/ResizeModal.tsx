import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { EditorStore } from '../../store/useEditorStore';
import { MAX_CANVAS_SIZE } from '../../utils/constants';

interface ResizeModalProps {
  store: EditorStore;
}

export const ResizeModal: React.FC<ResizeModalProps> = ({ store }) => {
  const [width, setWidth] = useState(store.project.width);
  const [height, setHeight] = useState(store.project.height);
  const [mode, setMode] = useState<'canvas' | 'scale'>('canvas');
  const [anchor, setAnchor] = useState<'center' | 'topleft'>('center');
  const dialogRef = useRef<HTMLFormElement>(null);
  useFocusTrap(dialogRef, true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    store.resizeSprite(width, height, mode, anchor);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resize-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) store.setActiveModal(null);
      }}
    >
      <form
        ref={dialogRef}
        onSubmit={handleSubmit}
        className="w-full max-w-sm bg-[#191c24] border border-[#2d3444] rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#212631] border-b border-[#2d3444] flex items-center justify-between">
          <h2 id="resize-title" className="font-semibold text-[#e5e9f0] text-[14px]">
            Resize / Scale Sprite
          </h2>
          <button
            type="button"
            aria-label="Close resize modal"
            onClick={() => store.setActiveModal(null)}
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setMode('canvas')}
              className={`py-1.5 rounded border text-[12px] ${
                mode === 'canvas'
                  ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                  : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
              }`}
            >
              Resize Canvas
            </button>
            <button
              type="button"
              onClick={() => setMode('scale')}
              className={`py-1.5 rounded border text-[12px] ${
                mode === 'scale'
                  ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                  : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
              }`}
            >
              Scale Pixels
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[#8c96a8]">Width (px)</span>
              <input
                type="number"
                min={1}
                max={MAX_CANVAS_SIZE}
                value={width}
                onChange={(e) => setWidth(Math.max(1, Math.min(MAX_CANVAS_SIZE, Number(e.target.value) || 1)))}
                className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[#e5e9f0]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[#8c96a8]">Height (px)</span>
              <input
                type="number"
                min={1}
                max={MAX_CANVAS_SIZE}
                value={height}
                onChange={(e) => setHeight(Math.max(1, Math.min(MAX_CANVAS_SIZE, Number(e.target.value) || 1)))}
                className="bg-[#111318] border border-[#2d3444] rounded px-2.5 py-1.5 font-mono text-[#e5e9f0]"
              />
            </label>
          </div>

          {mode === 'canvas' && (
            <div className="flex items-center gap-2 text-[12px]">
              <span className="text-[#8c96a8]">Anchor:</span>
              {(['center', 'topleft'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAnchor(a)}
                  className={`px-2.5 py-1 rounded border text-[11px] ${
                    anchor === a
                      ? 'border-[#f59e0b] bg-[#f59e0b]/15 text-[#fbbf24]'
                      : 'border-[#2d3444] bg-[#111318] text-[#c3cad6]'
                  }`}
                >
                  {a === 'center' ? 'Center' : 'Top-Left'}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-3 bg-[#212631] border-t border-[#2d3444] flex justify-end gap-2">
          <button
            type="button"
            onClick={() => store.setActiveModal(null)}
            className="px-3 py-1.5 rounded border border-[#2d3444] text-[#c3cad6] text-[12px]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111318] font-semibold text-[12px]"
          >
            Apply
          </button>
        </div>
      </form>
    </div>
  );
};
