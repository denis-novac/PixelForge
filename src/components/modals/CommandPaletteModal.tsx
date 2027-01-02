import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search } from 'lucide-react';
import { STARTER_TEMPLATES } from '../../engine/templates';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { EditorStore } from '../../store/useEditorStore';
import { BUILTIN_PALETTES, TOOL_LIST } from '../../utils/constants';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  shortcut?: string;
  keywords?: string;
  run: () => void;
}

interface CommandPaletteModalProps {
  store: EditorStore;
  onFitView: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({ store, onFitView }) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, true);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items = useMemo<CommandItem[]>(() => {
    const close = () => store.setActiveModal(null);

    const list: CommandItem[] = [
      // Common Actions
      { id: 'new', group: 'File', label: 'New Sprite / Open Project', shortcut: 'Ctrl+N', keywords: 'create blank canvas', run: () => store.setActiveModal('new') },
      { id: 'open', group: 'File', label: 'Open Project File (.pxproj.json)', shortcut: 'Ctrl+O', run: () => { close(); void store.openLocalFile(); } },
      { id: 'save', group: 'File', label: 'Save Project Locally', shortcut: 'Ctrl+S', run: () => { close(); void store.saveLocalFile(false); } },
      { id: 'export', group: 'File', label: 'Export Sprite, GIF or Sheet', shortcut: 'Ctrl+E', keywords: 'png webp jpg gif zip json', run: () => store.setActiveModal('export') },
      { id: 'import-img', group: 'File', label: 'Import Image as Layer', keywords: 'png jpg webp', run: () => { close(); void store.importImage(false); } },
      { id: 'slice-sheet', group: 'File', label: 'Import Sprite Sheet (Slice Grid)', keywords: 'atlas strip animation', run: () => store.setActiveModal('slice') },
      { id: 'ref-img', group: 'File', label: 'Load Reference Image Overlay', keywords: 'trace guide underlay', run: () => { close(); void store.loadReferenceImage(); } },

      // Selection, Effects & Sprite
      { id: 'invert-sel', group: 'Edit', label: 'Invert Selection', shortcut: 'Ctrl+Shift+I', keywords: 'marquee inverse', run: () => { close(); store.invertSelection(); } },
      { id: 'fx-adjust', group: 'Sprite', label: 'Color & Transform Adjustments', keywords: 'hsl hue saturation brightness contrast invert grayscale remap rotate', run: () => store.setActiveModal('adjustments') },
      { id: 'fx-outline', group: 'Effects', label: 'Auto-Outline', keywords: 'border stroke 4-way 8-way', run: () => { store.setEffectsTab('outline'); store.setActiveModal('effects'); } },
      { id: 'fx-shadow', group: 'Effects', label: 'Drop Shadow', keywords: 'shade offset', run: () => { store.setEffectsTab('shadow'); store.setActiveModal('effects'); } },
      { id: 'fx-replace', group: 'Effects', label: 'Replace Color', keywords: 'swap recolor tolerance', run: () => { store.setEffectsTab('replace'); store.setActiveModal('effects'); } },
      { id: 'auto-crop', group: 'Sprite', label: 'Auto-Crop Transparent Borders', keywords: 'trim bounds tight', run: () => { close(); store.autoCropCanvas(); } },
      { id: 'resize', group: 'Sprite', label: 'Resize or Scale Canvas', keywords: 'dimensions crop', run: () => store.setActiveModal('resize') },
      { id: 'flip-lh', group: 'Sprite', label: 'Flip Layer Horizontal', run: () => { close(); store.flipSpriteOrLayer('h', 'layer'); } },
      { id: 'flip-lv', group: 'Sprite', label: 'Flip Layer Vertical', run: () => { close(); store.flipSpriteOrLayer('v', 'layer'); } },
      { id: 'rot-cw', group: 'Sprite', label: 'Rotate Sprite 90° Clockwise', run: () => { close(); store.rotateSprite90('cw'); } },
      { id: 'rot-ccw', group: 'Sprite', label: 'Rotate Sprite 90° Counter-Clockwise', run: () => { close(); store.rotateSprite90('ccw'); } },

      // View
      { id: 'fit', group: 'View', label: 'Fit Canvas to Viewport', shortcut: '0', run: () => { close(); onFitView(); } },
      { id: 'grid', group: 'View', label: store.view.showPixelGrid ? 'Hide Pixel Grid' : 'Show Pixel Grid', shortcut: '#', run: () => { close(); store.setView((v) => ({ ...v, showPixelGrid: !v.showPixelGrid })); } },
      { id: 'rulers', group: 'View', label: store.view.showRulers ? 'Hide Pixel Rulers' : 'Show Pixel Rulers', run: () => { close(); store.setView((v) => ({ ...v, showRulers: !v.showRulers })); } },
      { id: 'tile3', group: 'View', label: store.view.tilePreview3x3 ? 'Disable 3×3 Tile Preview' : 'Enable 3×3 Tile Preview', keywords: 'seamless pattern', run: () => { close(); store.setView((v) => ({ ...v, tilePreview3x3: !v.tilePreview3x3 })); } },
      { id: 'onion', group: 'View', label: store.view.onionSkin ? 'Disable Onion Skinning' : 'Enable Onion Skinning', keywords: 'ghost animation', run: () => { close(); store.setView((v) => ({ ...v, onionSkin: !v.onionSkin })); } },
      { id: 'bg-dark', group: 'View', label: 'Canvas Background: Dark Checker', run: () => { close(); store.setView((v) => ({ ...v, canvasBgMode: 'dark' })); } },
      { id: 'bg-light', group: 'View', label: 'Canvas Background: Light Checker', run: () => { close(); store.setView((v) => ({ ...v, canvasBgMode: 'light' })); } },
      { id: 'bg-gray', group: 'View', label: 'Canvas Background: Mid Gray', run: () => { close(); store.setView((v) => ({ ...v, canvasBgMode: 'gray' })); } },
      { id: 'timeline', group: 'View', label: store.view.timelineOpen ? 'Collapse Timeline' : 'Expand Timeline', shortcut: 'Tab', run: () => { close(); store.setView((v) => ({ ...v, timelineOpen: !v.timelineOpen })); } },
      { id: 'extract', group: 'Palette', label: 'Extract Palette from Sprite', keywords: 'colors generate', run: () => { close(); store.extractPaletteFromSprite(); } },
      { id: 'shortcuts', group: 'Help', label: 'Keyboard Shortcuts', shortcut: '?', run: () => store.setActiveModal('shortcuts') },
      { id: 'play', group: 'Animation', label: store.isPlaying ? 'Pause Animation' : 'Play Animation', shortcut: 'Enter', run: () => { close(); store.setIsPlaying((p) => !p); } },
      { id: 'add-frame', group: 'Animation', label: 'Add Blank Frame', run: () => { close(); store.addFrame(false); } },
      { id: 'dup-frame', group: 'Animation', label: 'Duplicate Active Frame', run: () => { close(); store.addFrame(true); } },
      { id: 'add-layer', group: 'Layer', label: 'Add New Layer', run: () => { close(); store.addLayer(); } },

      // Tools
      ...TOOL_LIST.map((t) => ({
        id: `tool-${t.id}`,
        group: 'Tools',
        label: `Select Tool: ${t.label}`,
        shortcut: t.shortcut,
        keywords: t.description,
        run: () => { close(); store.setActiveTool(t.id); },
      })),

      // Palettes
      ...BUILTIN_PALETTES.map((p) => ({
        id: `pal-${p.id}`,
        group: 'Palette',
        label: `Load Palette: ${p.name}`,
        keywords: `${p.colors.length} colors`,
        run: () => { close(); store.loadPalettePreset(p.id); },
      })),

      // Templates
      ...STARTER_TEMPLATES.map((tpl) => ({
        id: `tpl-${tpl.id}`,
        group: 'Templates',
        label: `Load Template: ${tpl.name}`,
        keywords: tpl.description,
        run: () => store.loadTemplate(tpl.id),
      })),
    ];

    return list;
  }, [store, onFitView]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    const terms = q.split(/\s+/);
    return items.filter((item) => {
      const hay = `${item.group} ${item.label} ${item.keywords ?? ''} ${item.shortcut ?? ''}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-cmd-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex].run();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      store.setActiveModal(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[1px] flex items-start justify-center pt-[8dvh] sm:pt-[12vh] p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) store.setActiveModal(null);
      }}
    >
      <div
        ref={dialogRef}
        className="dialog-enter w-full max-w-lg bg-[#1c202b] border border-[#2f3749] rounded-xl shadow-2xl shadow-black/70 overflow-hidden flex flex-col"
      >
        <div className="px-3.5 py-2.5 border-b border-[#2a3142] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#8a94a8] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search tools, effects, palettes, templates..."
            aria-label="Search commands"
            className="flex-1 bg-transparent text-[13px] text-[#e6eaf2] placeholder-[#687389] outline-none"
          />
          <button
            type="button"
            onClick={() => store.setActiveModal(null)}
            className="text-[11px] font-mono text-[#6e798f] hover:text-[#e6eaf2] px-1.5 py-0.5 rounded bg-[#14171f]"
          >
            Esc
          </button>
        </div>

        <div ref={listRef} className="max-h-80 overflow-y-auto studio-scroll p-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-[#6e798f]">
              No matching commands found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-cmd-idx={idx}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.run}
                  className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between gap-3 transition-colors ${
                    selected
                      ? 'bg-[#f59e0b]/15 text-[#fbbf24]'
                      : 'text-[#d8dde8] hover:bg-[#242a38]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] text-[#6e798f] w-16 shrink-0 truncate">
                      {item.group}
                    </span>
                    <span className="text-[12.5px] font-medium truncate">{item.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.shortcut && (
                      <span className="font-mono text-[10.5px] text-[#8a94a8] bg-[#14171f] px-1.5 py-0.5 rounded">
                        {item.shortcut}
                      </span>
                    )}
                    {selected && <CornerDownLeft className="w-3.5 h-3.5 opacity-75" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-[#262d3b] bg-[#171a22] flex items-center justify-between text-[11px] text-[#6e798f]">
          <span>Use arrow keys to navigate · Enter to run</span>
          <span>{filtered.length} command{filtered.length === 1 ? '' : 's'}</span>
        </div>
      </div>
    </div>
  );
};
