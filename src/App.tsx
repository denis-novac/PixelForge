import { useEffect, useRef, useState } from 'react';
import { Palette } from 'lucide-react';
import { CanvasViewport, type CanvasViewportHandle } from './components/CanvasViewport';
import { ColorPanel } from './components/ColorPanel';
import { Header } from './components/Header';
import { EffectsModal } from './components/modals/EffectsModal';
import { ExportModal } from './components/modals/ExportModal';
import { LegalModal } from './components/modals/LegalModal';
import { NewSpriteModal } from './components/modals/NewSpriteModal';
import { ResizeModal } from './components/modals/ResizeModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import { OptionsBar } from './components/OptionsBar';
import { PreviewWindow } from './components/PreviewWindow';
import { Timeline } from './components/Timeline';
import { Toolbar } from './components/Toolbar';
import { useEditorStore } from './store/useEditorStore';
import type { ToolId } from './types/pixel';

const SHORTCUT_TOOL_MAP: Record<string, ToolId> = {
  b: 'pencil',
  e: 'eraser',
  g: 'bucket',
  i: 'eyedropper',
  l: 'line',
  u: 'rect',
  o: 'ellipse',
  d: 'shade',
  m: 'marquee',
  w: 'wand',
  v: 'move',
};

export default function App() {
  const store = useEditorStore();
  const canvasRef = useRef<CanvasViewportHandle>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
  const rightResizeRef = useRef<{ startX: number; startW: number } | null>(null);

  useEffect(() => {
    const isInputTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isInputTarget(e.target)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpaceHeld(true);
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod) {
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          store.undo();
        } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          store.redo();
        } else if (key === 's') {
          e.preventDefault();
          void store.saveLocalFile(e.shiftKey);
        } else if (key === 'o') {
          e.preventDefault();
          void store.openLocalFile();
        } else if (key === 'n') {
          e.preventDefault();
          store.setActiveModal('new');
        } else if (key === 'e') {
          e.preventDefault();
          store.setActiveModal('export');
        } else if (key === 'a') {
          e.preventDefault();
          store.selectAll();
        } else if (key === 'c') {
          e.preventDefault();
          store.copySelection(false);
        } else if (key === 'x') {
          e.preventDefault();
          store.copySelection(true);
        } else if (key === 'v') {
          e.preventDefault();
          store.pasteClipboard();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (store.activeModal) store.setActiveModal(null);
        else store.clearSelection();
        return;
      }

      if (store.activeModal) return;

      if (key in SHORTCUT_TOOL_MAP) {
        store.setActiveTool(SHORTCUT_TOOL_MAP[key]);
      } else if (key === 'x') {
        const p = store.primaryColor;
        store.setPrimaryColor(store.secondaryColor);
        store.setSecondaryColor(p);
      } else if (e.key === '[') {
        store.setToolOptions((o) => ({ ...o, brushSize: Math.max(1, o.brushSize - 1) }));
      } else if (e.key === ']') {
        store.setToolOptions((o) => ({ ...o, brushSize: Math.min(16, o.brushSize + 1) }));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        store.nudgeActive(-1, 0);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        store.nudgeActive(1, 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        store.nudgeActive(0, -1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        store.nudgeActive(0, 1);
      } else if (e.key === ',') {
        const frames = store.project.frames;
        const prev = (store.activeFrameIndex - 1 + frames.length) % frames.length;
        if (frames[prev]) store.setActiveFrameId(frames[prev].id);
      } else if (e.key === '.') {
        const frames = store.project.frames;
        const next = (store.activeFrameIndex + 1) % frames.length;
        if (frames[next]) store.setActiveFrameId(frames[next].id);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        store.setIsPlaying((v) => !v);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        store.deleteSelectionPixels();
      } else if (e.key === '0') {
        canvasRef.current?.fitToViewport();
      } else if (e.key === '+' || e.key === '=') {
        store.setView((v) => ({ ...v, zoom: Math.min(48, Math.round(v.zoom * 1.25 + 0.5)) }));
      } else if (e.key === '-') {
        store.setView((v) => ({ ...v, zoom: Math.max(1, Math.floor(v.zoom / 1.25)) }));
      } else if (e.key === '#') {
        store.setView((v) => ({ ...v, showPixelGrid: !v.showPixelGrid }));
      } else if (e.key === 'Tab') {
        e.preventDefault();
        store.setView((v) => ({ ...v, timelineOpen: !v.timelineOpen }));
      } else if (e.key === '?') {
        store.setActiveModal('shortcuts');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };

    const handleBlur = () => setSpaceHeld(false);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [store]);

  // Right dock width resize handlers
  const handleRightResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    rightResizeRef.current = { startX: e.clientX, startW: store.view.rightPanelWidth };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleRightResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rightResizeRef.current) return;
    const dx = rightResizeRef.current.startX - e.clientX;
    const nextW = Math.max(236, Math.min(360, Math.round(rightResizeRef.current.startW + dx)));
    store.setView((v) => ({ ...v, rightPanelWidth: nextW }));
  };

  const handleRightResizeEnd = () => {
    rightResizeRef.current = null;
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#111318] text-[#e5e9f0]">
      <Header store={store} onFitView={() => canvasRef.current?.fitToViewport()} />
      <OptionsBar store={store} />

      {/* Main Docked IDE Body */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <Toolbar activeTool={store.activeTool} onSelectTool={store.setActiveTool} />

        <CanvasViewport ref={canvasRef} store={store} spaceHeld={spaceHeld} />

        {/* Resizable Vertical Splitter (Desktop) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize color and preview panel"
          onPointerDown={handleRightResizeStart}
          onPointerMove={handleRightResizeMove}
          onPointerUp={handleRightResizeEnd}
          onPointerCancel={handleRightResizeEnd}
          className="hidden lg:block w-1 shrink-0 cursor-ew-resize bg-[#2d3444] hover:bg-[#f59e0b]/70 transition-colors"
        />

        {/* Right Dock (Desktop persistent, Mobile drawer toggle) */}
        <aside
          aria-label="Color, Palette and Live Preview"
          style={{ width: store.view.rightPanelWidth }}
          className="hidden lg:flex shrink-0 bg-[#191c24] flex-col min-h-0"
        >
          <ColorPanel store={store} />
          <PreviewWindow store={store} />
        </aside>

        {/* Mobile palette toggle button */}
        <button
          type="button"
          onClick={() => setMobilePaletteOpen((v) => !v)}
          aria-label="Toggle color and preview panel"
          className="lg:hidden absolute top-7 right-2 z-30 p-2 rounded border border-[#2d3444] bg-[#191c24]/95 text-[#fbbf24] shadow-lg"
        >
          <Palette className="w-4 h-4" />
        </button>

        {mobilePaletteOpen && (
          <div className="lg:hidden absolute inset-y-0 right-0 z-30 w-[268px] bg-[#191c24] border-l border-[#2d3444] shadow-2xl flex flex-col min-h-0">
            <ColorPanel store={store} />
            <PreviewWindow store={store} />
          </div>
        )}
      </div>

      {/* Bottom Collapsible Timeline & Layers Matrix */}
      <Timeline store={store} />

      {/* Active Modal */}
      {store.activeModal === 'new' && <NewSpriteModal store={store} />}
      {store.activeModal === 'export' && <ExportModal store={store} />}
      {store.activeModal === 'resize' && <ResizeModal store={store} />}
      {store.activeModal === 'effects' && <EffectsModal store={store} />}
      {store.activeModal === 'legal' && <LegalModal store={store} />}
      {store.activeModal === 'shortcuts' && <ShortcutsModal store={store} />}

      {/* Subtle Toast Notification with Optional Inline Undo */}
      {store.toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-10 right-4 z-50 px-3 py-1.5 rounded border shadow-lg text-[12px] font-medium flex items-center gap-2.5 ${
            store.toast.tone === 'error'
              ? 'bg-[#2a181c] border-[#ef4444]/60 text-[#fecaca]'
              : store.toast.tone === 'success'
                ? 'bg-[#162722] border-[#10b981]/60 text-[#a7f3d0]'
                : 'bg-[#212631] border-[#3a4256] text-[#e5e9f0]'
          }`}
        >
          <span>{store.toast.text}</span>
          {store.toast.canUndo && (
            <button
              type="button"
              onClick={() => store.undo()}
              className="px-1.5 py-0.5 rounded bg-[#f59e0b]/20 hover:bg-[#f59e0b]/35 border border-[#f59e0b]/50 text-[#fbbf24] font-semibold text-[11px] transition-colors"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
