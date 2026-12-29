import React, { useEffect, useRef, useState } from 'react';
import { Download, History, Redo2, Undo2 } from 'lucide-react';
import type { EditorStore } from '../store/useEditorStore';
import { BUILTIN_PALETTES } from '../utils/constants';

interface MenuItem {
  label: string;
  shortcut?: string;
  action?: () => void;
  disabled?: boolean;
  divider?: boolean;
}

interface HeaderProps {
  store: EditorStore;
  onFitView: () => void;
}

export const Header: React.FC<HeaderProps> = ({ store, onFitView }) => {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(store.project.name);
  const navRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftName(store.project.name);
  }, [store.project.name]);

  useEffect(() => {
    if (!openMenu && !historyOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
      if (historyRef.current && !historyRef.current.contains(e.target as Node)) {
        setHistoryOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setHistoryOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openMenu, historyOpen]);

  const commitName = () => {
    setEditingName(false);
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== store.project.name) {
      store.renameProject(trimmed);
    } else {
      setDraftName(store.project.name);
    }
  };

  const menus: Record<string, MenuItem[]> = {
    File: [
      { label: 'New Sprite / Templates...', shortcut: 'Ctrl+N', action: () => store.setActiveModal('new') },
      { label: 'Open Project (.pxproj.json)...', shortcut: 'Ctrl+O', action: () => void store.openLocalFile() },
      { divider: true, label: '' },
      { label: 'Save Project', shortcut: 'Ctrl+S', action: () => void store.saveLocalFile(false) },
      { label: 'Save Project As...', shortcut: 'Ctrl+Shift+S', action: () => void store.saveLocalFile(true) },
      { divider: true, label: '' },
      { label: 'Import Image as New Sprite...', action: () => void store.importImage(true) },
      { label: 'Import Image as New Layer...', action: () => void store.importImage(false) },
      { label: 'Load Reference Overlay...', action: () => void store.loadReferenceImage() },
      { divider: true, label: '' },
      { label: 'Export...', shortcut: 'Ctrl+E', action: () => store.setActiveModal('export') },
    ],
    Edit: [
      {
        label: store.undoLabel ? `Undo: ${store.undoLabel}` : 'Undo',
        shortcut: 'Ctrl+Z',
        action: store.undo,
        disabled: !store.canUndo,
      },
      {
        label: store.redoLabel ? `Redo: ${store.redoLabel}` : 'Redo',
        shortcut: 'Ctrl+Y',
        action: store.redo,
        disabled: !store.canRedo,
      },
      { divider: true, label: '' },
      { label: 'Cut', shortcut: 'Ctrl+X', action: () => store.copySelection(true) },
      { label: 'Copy', shortcut: 'Ctrl+C', action: () => store.copySelection(false) },
      { label: 'Paste', shortcut: 'Ctrl+V', action: store.pasteClipboard, disabled: !store.clipboard },
      { label: 'Delete Pixels', shortcut: 'Del', action: store.deleteSelectionPixels },
      { divider: true, label: '' },
      { label: 'Select All', shortcut: 'Ctrl+A', action: store.selectAll },
      { label: 'Deselect', shortcut: 'Esc', action: store.clearSelection, disabled: !store.selection },
    ],
    Sprite: [
      {
        label: 'Auto-Outline...',
        action: () => {
          store.setEffectsTab('outline');
          store.setActiveModal('effects');
        },
      },
      {
        label: 'Drop Shadow...',
        action: () => {
          store.setEffectsTab('shadow');
          store.setActiveModal('effects');
        },
      },
      {
        label: 'Replace Color...',
        action: () => {
          store.setEffectsTab('replace');
          store.setActiveModal('effects');
        },
      },
      { divider: true, label: '' },
      { label: 'Resize / Scale Canvas...', action: () => store.setActiveModal('resize') },
      { divider: true, label: '' },
      { label: 'Flip Layer Horizontal', action: () => store.flipSpriteOrLayer('h', 'layer') },
      { label: 'Flip Layer Vertical', action: () => store.flipSpriteOrLayer('v', 'layer') },
      { label: 'Flip Sprite Horizontal', action: () => store.flipSpriteOrLayer('h', 'sprite') },
      { label: 'Flip Sprite Vertical', action: () => store.flipSpriteOrLayer('v', 'sprite') },
      { divider: true, label: '' },
      { label: 'Rotate 90° Clockwise', action: () => store.rotateSprite90('cw') },
      { label: 'Rotate 90° Counter-Clockwise', action: () => store.rotateSprite90('ccw') },
    ],
    View: [
      { label: 'Fit Canvas to Viewport', shortcut: '0', action: onFitView },
      { label: 'Zoom In', shortcut: '+', action: () => store.setView((v) => ({ ...v, zoom: Math.min(48, Math.round(v.zoom * 1.25 + 0.5)) })) },
      { label: 'Zoom Out', shortcut: '-', action: () => store.setView((v) => ({ ...v, zoom: Math.max(1, Math.floor(v.zoom / 1.25)) })) },
      { divider: true, label: '' },
      {
        label: store.view.showPixelGrid ? 'Hide Pixel Grid' : 'Show Pixel Grid',
        shortcut: '#',
        action: () => store.setView((v) => ({ ...v, showPixelGrid: !v.showPixelGrid })),
      },
      {
        label: store.view.showRulers ? 'Hide Pixel Rulers' : 'Show Pixel Rulers',
        action: () => store.setView((v) => ({ ...v, showRulers: !v.showRulers })),
      },
      {
        label: store.view.tilePreview3x3 ? 'Disable 3×3 Tile Preview' : 'Enable 3×3 Tile Preview',
        action: () => store.setView((v) => ({ ...v, tilePreview3x3: !v.tilePreview3x3 })),
      },
      {
        label: `Tile Grid: ${store.view.tileGridSize === 0 ? 'Off' : `${store.view.tileGridSize}×${store.view.tileGridSize}`}`,
        action: () =>
          store.setView((v) => ({
            ...v,
            tileGridSize: v.tileGridSize === 0 ? 8 : v.tileGridSize === 8 ? 16 : v.tileGridSize === 16 ? 32 : 0,
          })),
      },
      {
        label: store.view.onionSkin ? 'Disable Onion Skin' : 'Enable Onion Skin',
        action: () => store.setView((v) => ({ ...v, onionSkin: !v.onionSkin })),
      },
      { divider: true, label: '' },
      { label: 'Background: Dark Checker', action: () => store.setView((v) => ({ ...v, canvasBgMode: 'dark' })) },
      { label: 'Background: Light Checker', action: () => store.setView((v) => ({ ...v, canvasBgMode: 'light' })) },
      { label: 'Background: Mid Gray', action: () => store.setView((v) => ({ ...v, canvasBgMode: 'gray' })) },
      { divider: true, label: '' },
      {
        label: store.view.timelineOpen ? 'Hide Timeline' : 'Show Timeline',
        shortcut: 'Tab',
        action: () => store.setView((v) => ({ ...v, timelineOpen: !v.timelineOpen })),
      },
    ],
    Palette: [
      ...BUILTIN_PALETTES.map((p) => ({
        label: `Preset: ${p.name}`,
        action: () => store.loadPalettePreset(p.id),
      })),
      { divider: true, label: '' },
      { label: 'Extract Palette from Sprite', action: store.extractPaletteFromSprite },
      { label: 'Import Palette (.hex / .gpl / .png)...', action: () => void store.importPaletteFile() },
      { label: 'Export Palette...', action: () => store.setActiveModal('export') },
    ],
    Help: [
      { label: 'Keyboard Shortcuts', shortcut: '?', action: () => store.setActiveModal('shortcuts') },
      { divider: true, label: '' },
      {
        label: 'About / Legal',
        action: () => {
          store.setLegalTab('terms');
          store.setActiveModal('legal');
        },
      },
      {
        label: 'Privacy & Local Data',
        action: () => {
          store.setLegalTab('privacy');
          store.setActiveModal('legal');
        },
      },
      {
        label: 'Open Source & AI Disclosure',
        action: () => {
          store.setLegalTab('opensource');
          store.setActiveModal('legal');
        },
      },
    ],
  };

  return (
    <header className="h-10 shrink-0 bg-[#191c24] border-b border-[#2d3444] px-3 flex items-center justify-between gap-3 select-none z-40">
      <div className="flex items-center gap-3 min-w-0" ref={navRef}>
        <div className="flex items-center gap-2 shrink-0 pr-2 border-r border-[#2d3444]">
          <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
            <rect x="0" y="0" width="16" height="16" rx="2.5" fill="#212631" />
            <rect x="3" y="3" width="4" height="4" fill="#f59e0b" />
            <rect x="7" y="3" width="3" height="3" fill="#fbbf24" />
            <rect x="3" y="7" width="3" height="6" fill="#d97706" />
            <rect x="7" y="7" width="3" height="3" fill="#e5e9f0" />
            <rect x="10" y="10" width="3" height="3" fill="#10b981" />
          </svg>
          <span className="font-semibold tracking-wide text-[#e5e9f0] text-[13px] whitespace-nowrap">
            PixelForge
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-0.5" aria-label="Application Menu">
          {Object.keys(menus).map((menuName) => {
            const isOpen = openMenu === menuName;
            return (
              <div key={menuName} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu(isOpen ? null : menuName)}
                  onMouseEnter={() => {
                    if (openMenu && openMenu !== menuName) setOpenMenu(menuName);
                  }}
                  aria-haspopup="menu"
                  aria-expanded={isOpen}
                  className={`px-2 py-1 text-[12px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    isOpen
                      ? 'bg-[#29303e] text-[#fbbf24]'
                      : 'text-[#c3cad6] hover:bg-[#212631] hover:text-[#e5e9f0]'
                  }`}
                >
                  {menuName}
                </button>
                {isOpen && (
                  <div
                    role="menu"
                    className="absolute left-0 top-full mt-1 min-w-[248px] bg-[#212631] border border-[#2d3444] rounded-md shadow-xl shadow-black/50 py-1 z-50"
                  >
                    {menus[menuName].map((item, idx) =>
                      item.divider ? (
                        <div key={`div-${idx}`} className="my-1 border-t border-[#2d3444]" />
                      ) : (
                        <button
                          key={item.label}
                          type="button"
                          role="menuitem"
                          disabled={item.disabled}
                          onClick={() => {
                            setOpenMenu(null);
                            item.action?.();
                          }}
                          className="w-full px-3 py-1.5 text-left text-[12px] flex items-center justify-between gap-4 text-[#e5e9f0] hover:bg-[#f59e0b]/15 hover:text-[#fbbf24] disabled:text-[#555f73] disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors"
                        >
                          <span className="truncate">{item.label}</span>
                          {item.shortcut && (
                            <span className="font-mono text-[11px] text-[#8c96a8] shrink-0">
                              {item.shortcut}
                            </span>
                          )}
                        </button>
                      ),
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="relative md:hidden">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === '__mobile__' ? null : '__mobile__')}
            aria-haspopup="menu"
            aria-expanded={openMenu === '__mobile__'}
            aria-label="Open menu"
            className="px-2 py-1 text-[12px] font-medium rounded text-[#c3cad6] bg-[#212631] border border-[#2d3444] hover:text-[#fbbf24] whitespace-nowrap"
          >
            Menu
          </button>
          {openMenu === '__mobile__' && (
            <div
              role="menu"
              className="absolute left-0 top-full mt-1 w-60 max-h-[70vh] overflow-y-auto studio-scroll bg-[#212631] border border-[#2d3444] rounded-md shadow-xl shadow-black/60 py-1 z-50"
            >
              {Object.entries(menus).map(([group, items]) => (
                <div key={group} className="pb-1 mb-1 border-b border-[#2d3444] last:border-b-0 last:mb-0">
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8c96a8]">
                    {group}
                  </div>
                  {items
                    .filter((i) => !i.divider)
                    .map((item) => (
                      <button
                        key={`${group}-${item.label}`}
                        type="button"
                        role="menuitem"
                        disabled={item.disabled}
                        onClick={() => {
                          setOpenMenu(null);
                          item.action?.();
                        }}
                        className="w-full px-3 py-1.5 text-left text-[12px] text-[#e5e9f0] hover:bg-[#f59e0b]/15 hover:text-[#fbbf24] disabled:text-[#555f73] truncate"
                      >
                        {item.label}
                      </button>
                    ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Editable project title */}
      <div className="hidden lg:flex items-center gap-1.5 min-w-0">
        {editingName ? (
          <input
            type="text"
            autoFocus
            value={draftName}
            maxLength={80}
            aria-label="Project name"
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName();
              if (e.key === 'Escape') {
                setDraftName(store.project.name);
                setEditingName(false);
              }
            }}
            className="bg-[#111318] border border-[#f59e0b] text-[#e5e9f0] text-[12px] font-medium px-2 py-0.5 rounded w-48 text-center outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingName(true)}
            title="Click to rename project"
            className="flex items-center gap-1.5 px-2 py-0.5 rounded hover:bg-[#212631] transition-colors text-[12px] text-[#e5e9f0] font-medium max-w-[260px]"
          >
            <span className="truncate">{store.project.name}</span>
            {store.dirty && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#f59e0b] shrink-0"
                title="Unsaved local file changes"
                aria-label="Unsaved changes"
              />
            )}
          </button>
        )}
      </div>

      {/* Undo/Redo + History Popover + Export */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={store.undo}
          disabled={!store.canUndo}
          title={store.undoLabel ? `Undo: ${store.undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
          aria-label="Undo"
          className="p-1.5 rounded text-[#c3cad6] hover:bg-[#212631] hover:text-[#e5e9f0] disabled:text-[#4b5466] disabled:hover:bg-transparent transition-colors"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={store.redo}
          disabled={!store.canRedo}
          title={store.redoLabel ? `Redo: ${store.redoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'}
          aria-label="Redo"
          className="p-1.5 rounded text-[#c3cad6] hover:bg-[#212631] hover:text-[#e5e9f0] disabled:text-[#4b5466] disabled:hover:bg-transparent transition-colors"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <div className="relative hidden sm:block" ref={historyRef}>
          <button
            type="button"
            disabled={store.undoLabels.length === 0}
            onClick={() => setHistoryOpen((v) => !v)}
            title="Edit History"
            aria-label="Edit history"
            className="p-1.5 rounded text-[#8c96a8] hover:bg-[#212631] hover:text-[#fbbf24] disabled:text-[#4b5466] disabled:hover:bg-transparent transition-colors"
          >
            <History className="w-3.5 h-3.5" />
          </button>
          {historyOpen && (
            <div className="absolute right-0 top-full mt-1 w-48 bg-[#212631] border border-[#2d3444] rounded-md shadow-xl shadow-black/60 py-1 z-50">
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8c96a8] border-b border-[#2d3444]">
                Undo History
              </div>
              <div className="max-h-52 overflow-y-auto studio-scroll py-0.5">
                {store.undoLabels.map((lbl, idx) => (
                  <button
                    key={`${lbl}-${idx}`}
                    type="button"
                    onClick={() => {
                      store.jumpUndo(idx + 1);
                      setHistoryOpen(false);
                    }}
                    className="w-full px-2.5 py-1 text-left text-[11.5px] text-[#e5e9f0] hover:bg-[#f59e0b]/15 hover:text-[#fbbf24] flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{lbl}</span>
                    <span className="font-mono text-[10px] text-[#8c96a8]">-{idx + 1}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="w-px h-4 bg-[#2d3444] mx-1" />
        <button
          type="button"
          onClick={() => store.setActiveModal('export')}
          className="flex items-center gap-1.5 px-3 py-1 rounded bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111318] font-semibold text-[12px] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export
        </button>
      </div>
    </header>
  );
};
