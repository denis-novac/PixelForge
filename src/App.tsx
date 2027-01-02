import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Palette, X } from 'lucide-react';
import { CanvasViewport, type CanvasViewportHandle } from './components/CanvasViewport';
import { ColorPanel } from './components/ColorPanel';
import { Header } from './components/Header';
import { MobileWorkspaceControls } from './components/MobileWorkspaceControls';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OptionsBar } from './components/OptionsBar';
import { PreviewWindow } from './components/PreviewWindow';
import { Timeline } from './components/Timeline';
import { Toolbar } from './components/Toolbar';
import { useEditorStore } from './store/useEditorStore';
import type { ToolId } from './types/pixel';

const AdjustmentsModal = lazy(() =>
  import('./components/modals/AdjustmentsModal').then((m) => ({ default: m.AdjustmentsModal })),
);
const CommandPaletteModal = lazy(() =>
  import('./components/modals/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal })),
);
const EffectsModal = lazy(() =>
  import('./components/modals/EffectsModal').then((m) => ({ default: m.EffectsModal })),
);
const ExportModal = lazy(() =>
  import('./components/modals/ExportModal').then((m) => ({ default: m.ExportModal })),
);
const LegalModal = lazy(() =>
  import('./components/modals/LegalModal').then((m) => ({ default: m.LegalModal })),
);
const NewSpriteModal = lazy(() =>
  import('./components/modals/NewSpriteModal').then((m) => ({ default: m.NewSpriteModal })),
);
const ResizeModal = lazy(() =>
  import('./components/modals/ResizeModal').then((m) => ({ default: m.ResizeModal })),
);
const ShortcutsModal = lazy(() =>
  import('./components/modals/ShortcutsModal').then((m) => ({ default: m.ShortcutsModal })),
);
const SliceSheetModal = lazy(() =>
  import('./components/modals/SliceSheetModal').then((m) => ({ default: m.SliceSheetModal })),
);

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

  const swapColors = () => {
    const p = store.primaryColor;
    store.setPrimaryColor(store.secondaryColor);
    store.setSecondaryColor(p);
  };

  useEffect(() => {
    const isInputTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Always allow Ctrl+K command palette toggle
      if (mod && key === 'k') {
        e.preventDefault();
        store.setActiveModal(store.activeModal === 'command' ? null : 'command');
        return;
      }

      if (isInputTarget(e.target)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpaceHeld(true);
        return;
      }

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
        } else if (key === 'i' && e.shiftKey) {
          e.preventDefault();
          store.invertSelection();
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
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-[#101218] text-[#e6eaf2]">
      <Header store={store} onFitView={() => canvasRef.current?.fitToViewport()} />
      <OptionsBar store={store} />

      {/* Main Docked Studio Body */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <Toolbar
          activeTool={store.activeTool}
          onSelectTool={store.setActiveTool}
          primaryColor={store.primaryColor}
          secondaryColor={store.secondaryColor}
          onSwapColors={swapColors}
        />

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
          className="hidden lg:block w-px shrink-0 cursor-ew-resize bg-[#262d3b] hover:bg-[#f59e0b]/70 hover:w-1 transition-colors"
        />

        {/* Right Dock (Desktop persistent, Mobile drawer toggle) */}
        <aside
          aria-label="Color, Palette and Live Preview"
          style={{ width: store.view.rightPanelWidth }}
          className="hidden lg:flex shrink-0 bg-[#171a22] flex-col min-h-0"
        >
          <ColorPanel store={store} />
          <PreviewWindow store={store} />
        </aside>

        {/* Tablet palette toggle button (md to < lg only; phones use bottom bar) */}
        <button
          type="button"
          onClick={() => setMobilePaletteOpen((v) => !v)}
          aria-label="Toggle color and preview panel"
          className="hidden md:flex lg:hidden absolute top-7 right-2.5 z-30 p-2 rounded-lg bg-[#1c202a]/95 border border-[#2f3749] text-[#fbbf24] shadow-lg hover:bg-[#252b3b] transition-colors"
        >
          <Palette className="w-4 h-4" />
        </button>

        {mobilePaletteOpen && (
          <div className="hidden md:flex lg:hidden absolute inset-0 z-30 justify-end">
            <button
              type="button"
              aria-label="Close color and preview drawer"
              onClick={() => setMobilePaletteOpen(false)}
              className="flex-1 bg-black/45 cursor-default"
            />
            <div className="dialog-enter relative w-[292px] max-w-[85vw] bg-[#171a22] border-l border-[#2f3749] shadow-2xl flex flex-col min-h-0 overflow-hidden">
              <div className="px-3 py-1.5 border-b border-[#262d3b] bg-[#1c202a] flex items-center justify-between shrink-0">
                <span className="text-[12px] font-semibold text-[#d8dde8]">Color & Preview</span>
                <button
                  type="button"
                  onClick={() => setMobilePaletteOpen(false)}
                  aria-label="Close drawer"
                  className="p-1 rounded-md text-[#8a94a8] hover:bg-[#282f3e] hover:text-[#e6eaf2]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0 flex flex-col overflow-y-auto studio-scroll">
                <ColorPanel store={store} />
                <PreviewWindow store={store} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Collapsible Timeline & Layers Matrix (Tablet & Desktop) */}
      <div className="hidden md:flex shrink-0 flex-col">
        <Timeline store={store} />
      </div>

      {/* Ergonomic Thumb Bar & Slide-Up Sheets (Phones < md) */}
      <MobileWorkspaceControls
        store={store}
        onFitView={() => canvasRef.current?.fitToViewport()}
        onSwapColors={swapColors}
      />

      {/* Active Modal (Code-split on demand) */}
      <Suspense fallback={null}>
        {store.activeModal === 'command' && (
          <CommandPaletteModal store={store} onFitView={() => canvasRef.current?.fitToViewport()} />
        )}
        {store.activeModal === 'new' && <NewSpriteModal store={store} />}
        {store.activeModal === 'export' && <ExportModal store={store} />}
        {store.activeModal === 'resize' && <ResizeModal store={store} />}
        {store.activeModal === 'effects' && <EffectsModal store={store} />}
        {store.activeModal === 'adjustments' && <AdjustmentsModal store={store} />}
        {store.activeModal === 'slice' && <SliceSheetModal store={store} />}
        {store.activeModal === 'legal' && <LegalModal store={store} />}
        {store.activeModal === 'shortcuts' && <ShortcutsModal store={store} />}
      </Suspense>

      <OfflineIndicator />

      {/* Subtle Toast Notification with Optional Inline Undo */}
      {store.toast && (
        <div
          role="status"
          aria-live="polite"
          className={`dialog-enter fixed bottom-[68px] md:bottom-10 left-3 right-3 sm:left-auto sm:right-4 z-50 px-3 py-2 md:py-1.5 rounded-lg border shadow-xl text-[12px] font-medium flex items-center justify-between sm:justify-start gap-2.5 ${
            store.toast.tone === 'error'
              ? 'bg-[#2a181c] border-[#ef4444]/55 text-[#fecaca]'
              : store.toast.tone === 'success'
                ? 'bg-[#162722] border-[#10b981]/55 text-[#a7f3d0]'
                : 'bg-[#1f2430] border-[#323b4f] text-[#e6eaf2]'
          }`}
        >
          <span className="truncate">{store.toast.text}</span>
          {store.toast.canUndo && (
            <button
              type="button"
              onClick={() => store.undo()}
              className="px-2 md:px-1.5 py-0.5 rounded bg-[#f59e0b]/20 hover:bg-[#f59e0b]/35 text-[#fbbf24] font-semibold text-[11px] shrink-0 transition-colors"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
