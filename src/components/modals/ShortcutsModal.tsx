import React, { useRef } from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { EditorStore } from '../../store/useEditorStore';

interface ShortcutsModalProps {
  store: EditorStore;
}

const GROUPS = [
  {
    title: 'Drawing & Selection Tools',
    items: [
      ['B', 'Pencil'],
      ['E', 'Eraser'],
      ['G', 'Paint Bucket / Fill'],
      ['I / Alt+Click', 'Eyedropper'],
      ['L', 'Line (Shift: snap 0°/45°/90°)'],
      ['U', 'Rectangle (Shift: square)'],
      ['O', 'Ellipse (Shift: circle)'],
      ['D', 'Shading Brush (Lighten/Darken)'],
      ['M', 'Rectangular Marquee'],
      ['W', 'Magic Wand'],
      ['V', 'Move Layer / Selection'],
      ['X', 'Swap Primary & Secondary'],
    ],
  },
  {
    title: 'Canvas & Editing',
    items: [
      ['Space + Drag', 'Pan viewport'],
      ['Mouse Wheel', 'Zoom centered on cursor'],
      ['0', 'Fit canvas to viewport'],
      ['#', 'Toggle pixel grid'],
      ['Ctrl+Z', 'Undo'],
      ['Ctrl+Y / Ctrl+Shift+Z', 'Redo'],
      ['Ctrl+X / C / V', 'Cut / Copy / Paste'],
      ['Ctrl+A / Esc', 'Select all / Deselect'],
      ['Ctrl+Shift+I', 'Invert selection'],
      ['Delete', 'Clear selected pixels'],
      ['Tab', 'Toggle timeline dock'],
      ['[ / ]', 'Decrease / increase brush size'],
      ['Arrow Keys', 'Nudge layer or selection 1px'],
      [', / .', 'Previous / next frame'],
      ['Enter', 'Play / pause animation'],
      ['Ctrl+K', 'Command palette (quick search)'],
      ['Ctrl+S', 'Save project locally'],
      ['Ctrl+E', 'Open export dialog'],
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ store }) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) store.setActiveModal(null);
      }}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-xl bg-[#191c24] border border-[#2d3444] rounded-lg shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#212631] border-b border-[#2d3444] flex items-center justify-between">
          <h2 id="shortcuts-title" className="font-semibold text-[#e5e9f0] text-[14px]">
            Keyboard Shortcuts
          </h2>
          <button
            type="button"
            aria-label="Close shortcuts modal"
            onClick={() => store.setActiveModal(null)}
            className="p-1 rounded text-[#8c96a8] hover:bg-[#29303e] hover:text-[#e5e9f0]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-5 max-h-[75vh] overflow-y-auto studio-scroll">
          {GROUPS.map((g) => (
            <div key={g.title}>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#fbbf24] mb-2">
                {g.title}
              </h3>
              <dl className="space-y-1.5">
                {g.items.map(([key, label]) => (
                  <div key={key} className="flex items-center justify-between gap-2 text-[12px]">
                    <dt className="text-[#c3cad6]">{label}</dt>
                    <dd className="font-mono text-[11px] text-[#e5e9f0] bg-[#111318] border border-[#2d3444] rounded px-1.5 py-0.5 shrink-0">
                      {key}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <div className="px-4 py-2.5 bg-[#212631] border-t border-[#2d3444] text-[11px] text-[#8c96a8]">
          Tip: Drag &amp; drop <span className="font-mono text-[#e5e9f0]">.pxproj.json</span>,{' '}
          <span className="font-mono text-[#e5e9f0]">PNG/JPG/WebP</span>, or{' '}
          <span className="font-mono text-[#e5e9f0]">.hex/.gpl</span> files straight onto the canvas.
          Touch screens support pinch-to-zoom, pan, two-finger tap Undo, and three-finger tap Redo.
        </div>
      </div>
    </div>
  );
};
