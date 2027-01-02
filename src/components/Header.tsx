import React, { useEffect, useRef, useState } from 'react';
import { Download, History, Redo2, Search, Undo2 } from 'lucide-react';
import type { EditorStore } from '../store/useEditorStore';
import { BUILTIN_PALETTES } from '../utils/constants';
import { PWAInstallButton } from './PWAInstallButton';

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
      { label: 'Import Sprite Sheet (Slice Grid)...', action: () => store.setActiveModal('slice') },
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
      { label: 'Invert Selection', shortcut: 'Ctrl+Shift+I', action: store.invertSelection },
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
      {
        label: 'Color & Transform Adjustments...',
        action: () => store.setActiveModal('adjustments'),
      },
      { divider: true, label: '' },
      { label: 'Auto-Crop Transparent Borders', action: store.autoCropCanvas },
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
      { label: 'Command Palette', shortcut: 'Ctrl+K', action: () => store.setActiveModal('command') },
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
    <header className="h-10 shrink-0 bg-[#171a22] border-b border-[#262d3b] px-2 sm:px-3 flex items-center justify-between lg:grid lg:grid-cols-[1fr_auto_1fr] gap-1.5 sm:gap-3 select-none z-40">
      {/* Left: Brand mark + Menus */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0" ref={navRef}>
        <div className="flex items-center gap-2 shrink-0 pr-1.5 sm:pr-2.5 border-r border-[#262d3b]">
          <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
            <rect x="0" y="0" width="16" height="16" rx="3" fill="#232836" />
            <rect x="3" y="3" width="4" height="4" fill="#f59e0b" />
            <rect x="7" y="3" width="3" height="3" fill="#fbbf24" />
            <rect x="3" y="7" width="3" height="6" fill="#d97706" />
            <rect x="7" y="7" width="3" height="3" fill="#e6eaf2" />
            <rect x="10" y="10" width="3" height="3" fill="#10b981" />
          </svg>
          <span className="font-semibold tracking-tight text-[#e6eaf2] text-[13px] whitespace-nowrap">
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
                  className={`px-2 py-1 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    isOpen
                      ? 'bg-[#262c3a] text-[#fbbf24]'
                      : 'text-[#aeb7c8] hover:bg-[#1f2430] hover:text-[#e6eaf2]'
                  }`}
                >
                  {menuName}
                </button>
                {isOpen && (
                  <div
                    role="menu"
                    className="dialog-enter absolute left-0 top-full mt-1.5 min-w-[252px] bg-[#1e232f] border border-[#2f3749] rounded-lg shadow-xl shadow-black/55 py-1.5 z-50"
                  >
                    {menus[menuName].map((item, idx) =>
                      item.divider ? (
                        <div key={`div-${idx}`} className="my-1.5 border-t border-[#2a3142]" />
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
                          className="w-full px-3 py-1.5 text-left text-[12px] flex items-center justify-between gap-4 text-[#e6eaf2] hover:bg-[#f59e0b]/15 hover:text-[#fbbf24] disabled:text-[#555f73] disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors"
                        >
                          <span className="truncate">{item.label}</span>
                          {item.shortcut && (
                            <span className="font-mono text-[10.5px] text-[#7c869c] shrink-0">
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
            className="px-2.5 py-1.5 text-[12px] font-medium rounded-md text-[#c8d0de] bg-[#212633] hover:text-[#fbbf24] whitespace-nowrap transition-colors"
          >
            Menu
          </button>
          {openMenu === '__mobile__' && (
            <div
              role="menu"
              className="dialog-enter fixed left-2 top-11 w-[calc(100vw-16px)] max-w-[280px] max-h-[75dvh] overflow-y-auto studio-scroll bg-[#1e232f] border border-[#2f3749] rounded-xl shadow-2xl shadow-black/70 py-1.5 z-50"
            >
              {Object.entries(menus).map(([group, items]) => (
                <div key={group} className="pb-1 mb-1 border-b border-[#2a3142] last:border-b-0 last:mb-0">
                  <div className="px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#7c869c]">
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
                        className="w-full px-3.5 py-2.5 text-left text-[13px] text-[#e6eaf2] active:bg-[#f59e0b]/20 hover:bg-[#f59e0b]/15 hover:text-[#fbbf24] disabled:text-[#555f73] truncate"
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

      {/* Center: Truly centered editable project title */}
      <div className="hidden lg:flex items-center justify-center min-w-0">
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
            className="bg-[#101218] border border-[#f59e0b] text-[#e6eaf2] text-[12px] font-medium px-2.5 py-0.5 rounded-md w-48 text-center outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingName(true)}
            title="Click to rename project"
            className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-md hover:bg-[#1f2430] transition-colors text-[12px] text-[#d8dde8] hover:text-[#e6eaf2] font-medium max-w-[260px]"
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

      {/* Right: Quick search, Undo/Redo/History, Export */}
      <div className="flex items-center justify-end gap-0.5 sm:gap-1 shrink-0">
        <button
          type="button"
          onClick={() => store.setActiveModal('command')}
          title="Command Palette (Ctrl+K)"
          aria-label="Open command palette"
          className="flex items-center gap-1.5 p-1.5 sm:px-2 sm:py-1 rounded-md bg-transparent sm:bg-[#1f2430] hover:bg-[#282f3e] text-[#8a94a8] hover:text-[#e6eaf2] text-[11px] transition-colors sm:mr-1"
        >
          <Search className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
          <span className="hidden xl:inline">Search</span>
          <span className="hidden xl:inline font-mono text-[10px] text-[#687389] pl-0.5">Ctrl+K</span>
        </button>

        <button
          type="button"
          onClick={store.undo}
          disabled={!store.canUndo}
          title={store.undoLabel ? `Undo: ${store.undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
          aria-label="Undo"
          className="p-2 sm:p-1.5 rounded-md text-[#b8c0d0] hover:bg-[#232938] hover:text-[#e6eaf2] disabled:text-[#424a5c] disabled:hover:bg-transparent transition-colors"
        >
          <Undo2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
        </button>
        <button
          type="button"
          onClick={store.redo}
          disabled={!store.canRedo}
          title={store.redoLabel ? `Redo: ${store.redoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'}
          aria-label="Redo"
          className="p-2 sm:p-1.5 rounded-md text-[#b8c0d0] hover:bg-[#232938] hover:text-[#e6eaf2] disabled:text-[#424a5c] disabled:hover:bg-transparent transition-colors"
        >
          <Redo2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
        </button>

        <div className="relative hidden sm:block" ref={historyRef}>
          <button
            type="button"
            disabled={store.undoLabels.length === 0}
            onClick={() => setHistoryOpen((v) => !v)}
            title="Undo History"
            aria-label="Edit history"
            className={`p-1.5 rounded-md transition-colors disabled:text-[#424a5c] disabled:hover:bg-transparent ${
              historyOpen
                ? 'bg-[#262c3a] text-[#fbbf24]'
                : 'text-[#8a94a8] hover:bg-[#232938] hover:text-[#e6eaf2]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
          </button>
          {historyOpen && (
            <div className="dialog-enter absolute right-0 top-full mt-1.5 w-52 bg-[#1e232f] border border-[#2f3749] rounded-lg shadow-xl shadow-black/60 py-1.5 z-50">
              <div className="px-3 py-1 text-[11px] font-medium text-[#7c869c] border-b border-[#2a3142]">
                Undo History
              </div>
              <div className="max-h-52 overflow-y-auto studio-scroll py-1">
                {store.undoLabels.map((lbl, idx) => (
                  <button
                    key={`${lbl}-${idx}`}
                    type="button"
                    onClick={() => {
                      store.jumpUndo(idx + 1);
                      setHistoryOpen(false);
                    }}
                    className="w-full px-3 py-1.5 text-left text-[12px] text-[#e6eaf2] hover:bg-[#f59e0b]/15 hover:text-[#fbbf24] flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="truncate">{lbl}</span>
                    <span className="font-mono text-[10px] text-[#7c869c]">−{idx + 1}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="hidden lg:block mr-1">
          <PWAInstallButton compact />
        </div>
        <div className="w-px h-4 bg-[#262d3b] mx-1 hidden sm:block" />
        <button
          type="button"
          onClick={() => store.setActiveModal('export')}
          aria-label="Export"
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-1 rounded-md bg-[#f59e0b] hover:bg-[#fbbf24] text-[#111318] font-semibold text-[12px] transition-colors whitespace-nowrap shrink-0 shadow-sm ml-0.5 sm:ml-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden min-[380px]:inline">Export</span>
        </button>
      </div>
    </header>
  );
};
