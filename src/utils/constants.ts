import type { PalettePreset, ToolId, ToolOptions, ViewSettings } from '../types/pixel';

export const APP_NAME = 'PixelForge';
export const MAX_CANVAS_SIZE = 512;
export const MIN_CANVAS_SIZE = 1;
export const MAX_LAYERS = 64;
export const MAX_FRAMES = 128;
export const MAX_TAGS = 64;
export const MAX_PALETTE_COLORS = 256;
export const MAX_PROJECT_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_PALETTE_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMAGE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_IMAGE_IMPORT_DIM = 2048;
export const MAX_HISTORY_STEPS = 60;
export const MAX_LABEL_LENGTH = 80;
export const MAX_FILENAME_LENGTH = 64;

export const DEFAULT_CANVAS_PRESETS = [
  { label: '16×16', w: 16, h: 16, desc: 'Tiny icon / tile' },
  { label: '32×32', w: 32, h: 32, desc: 'Classic character' },
  { label: '48×48', w: 48, h: 48, desc: 'Detailed sprite' },
  { label: '64×64', w: 64, h: 64, desc: 'Large hero / boss' },
  { label: '128×128', w: 128, h: 128, desc: 'Portrait / scene' },
] as const;

export const TAG_COLORS = [
  '#f59e0b',
  '#10b981',
  '#3b82f6',
  '#ef4444',
  '#a855f7',
  '#ec4899',
  '#06b6d4',
  '#84cc16',
] as const;

export const BUILTIN_PALETTES: PalettePreset[] = [
  {
    id: 'endesga-32',
    name: 'Endesga 32',
    colors: [
      '#be4a2f', '#d77643', '#ead4aa', '#e4a672', '#b86f50', '#733e39', '#3e2731', '#a22633',
      '#e43b44', '#f77622', '#feae34', '#fee761', '#63c74d', '#3e8948', '#265c42', '#193c3e',
      '#124e89', '#0099db', '#2ce8f5', '#ffffff', '#c0cbdc', '#8b9bb4', '#5a6988', '#3a4466',
      '#262b44', '#181425', '#ff0044', '#68386c', '#b55088', '#f6757a', '#e8b796', '#c28569',
    ],
  },
  {
    id: 'pico-8',
    name: 'PICO-8',
    colors: [
      '#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8',
      '#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff', '#83769c', '#ff77a8', '#ffccaa',
    ],
  },
  {
    id: 'sweetie-16',
    name: 'Sweetie 16',
    colors: [
      '#1a1c2c', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75', '#a7f070', '#38b764', '#257179',
      '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4', '#94b0c2', '#566c86', '#333c57',
    ],
  },
  {
    id: 'gameboy-4',
    name: 'Game Boy 4-Color',
    colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
  },
];

export const BLEND_MODES: ReadonlyArray<{ id: 'normal' | 'multiply' | 'screen' | 'overlay' | 'add' | 'darken' | 'lighten'; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'add', label: 'Add' },
  { id: 'darken', label: 'Darken' },
  { id: 'lighten', label: 'Lighten' },
];

export const DEFAULT_TOOL_OPTIONS: ToolOptions = {
  brushSize: 1,
  brushShape: 'square',
  opacity: 255,
  pixelPerfect: true,
  fillContiguous: true,
  fillTolerance: 0,
  shapeMode: 'outline',
  ditherPattern: 'none',
  shadeMode: 'lighten',
  shadeStrength: 12,
  sampleAllLayers: true,
  mirrorX: false,
  mirrorY: false,
  tileMode: 'none',
  selectionShape: 'rect',
  selectionCombineMode: 'replace',
};

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  zoom: 12,
  panX: 0,
  panY: 0,
  showPixelGrid: true,
  tileGridSize: 0,
  tilePreview3x3: false,
  showRulers: true,
  canvasBgMode: 'dark',
  canvasBgColor: '#1f2937',
  onionSkin: false,
  onionSkinPrevCount: 1,
  onionSkinNextCount: 1,
  onionSkinOpacity: 28,
  previewScale: 2,
  timelineOpen: true,
  timelineHeight: 224,
  rightPanelWidth: 268,
};

export const TOOL_HINTS: Record<ToolId, string> = {
  pencil: 'Drag: draw · Right-click: secondary · [/]: size · Space: pan',
  eraser: 'Drag: erase · [/]: size · Shift+Del: clear layer',
  bucket: 'Click: fill · Toggle Contiguous / Global Replace in options bar',
  eyedropper: 'Click: sample primary · Right-click: sample secondary',
  line: 'Drag: line · Shift: snap 0°/45°/90°',
  rect: 'Drag: rectangle · Shift: constrain square',
  ellipse: 'Drag: ellipse · Shift: constrain circle',
  shade: 'Drag: lighten/darken once per stroke · [/]: size',
  marquee: 'Drag: select (Rect/Ellipse/Lasso) · Ctrl+Shift+I: invert · Arrow: nudge',
  wand: 'Click: select matching pixels · Adjust Tolerance in options bar',
  move: 'Drag or Arrow keys: move layer / selection by exact pixels',
};

export interface ToolMeta {
  id: ToolId;
  label: string;
  shortcut: string;
  description: string;
}

export const TOOL_LIST: ToolMeta[] = [
  { id: 'pencil', label: 'Pencil', shortcut: 'B', description: 'Draw crisp pixels (right-click for secondary color)' },
  { id: 'eraser', label: 'Eraser', shortcut: 'E', description: 'Erase pixels to transparent' },
  { id: 'bucket', label: 'Paint Bucket', shortcut: 'G', description: 'Flood fill contiguous area or replace color globally' },
  { id: 'eyedropper', label: 'Eyedropper', shortcut: 'I', description: 'Sample color from canvas (hold Alt)' },
  { id: 'line', label: 'Line', shortcut: 'L', description: 'Bresenham integer line (Shift snaps angle)' },
  { id: 'rect', label: 'Rectangle', shortcut: 'U', description: 'Outline or filled rectangle (Shift for square)' },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'O', description: 'Midpoint ellipse (Shift for circle)' },
  { id: 'shade', label: 'Shading Brush', shortcut: 'D', description: 'Lighten or darken pixels in controlled steps' },
  { id: 'marquee', label: 'Marquee Select', shortcut: 'M', description: 'Select rectangular, elliptical, or freehand lasso region' },
  { id: 'wand', label: 'Magic Wand', shortcut: 'W', description: 'Select contiguous matching pixels' },
  { id: 'move', label: 'Move', shortcut: 'V', description: 'Move active layer or current selection' },
];
