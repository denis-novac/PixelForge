export type ToolId =
  | 'pencil'
  | 'eraser'
  | 'bucket'
  | 'eyedropper'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'shade'
  | 'marquee'
  | 'wand'
  | 'move';

export type BrushShape = 'square' | 'round';
export type DitherPattern = 'none' | 'checker2x2' | 'bayer4x4';
export type ShapeMode = 'outline' | 'filled';
export type ShadeMode = 'lighten' | 'darken';
export type PlaybackMode = 'loop' | 'pingpong';
export type TileMode = 'none' | 'x' | 'y' | 'xy';
export type BackgroundChoice = 'transparent' | 'white' | 'dark';
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'add' | 'darken' | 'lighten';
export type SelectionShape = 'rect' | 'ellipse' | 'lasso';
export type SelectionCombineMode = 'replace' | 'add' | 'subtract';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface HSV {
  h: number; // 0..360
  s: number; // 0..100
  v: number; // 0..100
}

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..255
  /** When true, edits to any frame on this layer propagate across all frames. */
  linked?: boolean;
  /** Layer blend mode for compositing (defaults to 'normal'). */
  blendMode?: BlendMode;
}

export type CanvasBgMode = 'dark' | 'light' | 'gray' | 'solid';

export interface ReferenceOverlay {
  dataUrl: string;
  name: string;
  width: number;
  height: number;
  visible: boolean;
  opacity: number; // 0..100
}

export interface Frame {
  id: string;
  durationMs: number; // 10..60000
}

export interface AnimationTag {
  id: string;
  name: string;
  from: number; // 0-based inclusive frame index
  to: number; // 0-based inclusive frame index
  color: string; // #rrggbb
}

export interface PalettePreset {
  id: string;
  name: string;
  colors: string[];
}

export interface Project {
  id: string;
  name: string;
  width: number;
  height: number;
  layers: Layer[];
  frames: Frame[];
  /** Keyed by `${layerId}:${frameId}` -> RGBA Uint8ClampedArray (width * height * 4) */
  cels: Record<string, Uint8ClampedArray>;
  tags: AnimationTag[];
  palette: string[];
  updatedAt: number;
}

export interface ProjectSerialized {
  format: 'pixelforge-project';
  version: 1;
  id: string;
  name: string;
  width: number;
  height: number;
  layers: Layer[];
  frames: Frame[];
  /** Base64 encoded RGBA buffers keyed by `${layerId}:${frameId}` */
  cels: Record<string, string>;
  tags: AnimationTag[];
  palette: string[];
  updatedAt: number;
}

export interface RecentProjectSummary {
  id: string;
  name: string;
  width: number;
  height: number;
  frameCount: number;
  layerCount: number;
  updatedAt: number;
  thumbnailDataUrl?: string;
}

export interface ToolOptions {
  brushSize: number; // 1..16
  brushShape: BrushShape;
  opacity: number; // 1..255
  pixelPerfect: boolean;
  fillContiguous: boolean;
  fillTolerance: number; // 0..255
  shapeMode: ShapeMode;
  ditherPattern: DitherPattern;
  shadeMode: ShadeMode;
  shadeStrength: number; // 1..40 (%)
  sampleAllLayers: boolean;
  mirrorX: boolean;
  mirrorY: boolean;
  tileMode: TileMode;
  selectionShape: SelectionShape;
  selectionCombineMode: SelectionCombineMode;
}

export interface ViewSettings {
  zoom: number;
  panX: number;
  panY: number;
  showPixelGrid: boolean;
  tileGridSize: 0 | 8 | 16 | 32;
  tilePreview3x3: boolean;
  showRulers: boolean;
  canvasBgMode: CanvasBgMode;
  canvasBgColor: string;
  onionSkin: boolean;
  onionSkinPrevCount: number;
  onionSkinNextCount: number;
  onionSkinOpacity: number;
  previewScale: 1 | 2 | 4;
  timelineOpen: boolean;
  timelineHeight: number;
  rightPanelWidth: number;
}

export interface SelectionMask {
  width: number;
  height: number;
  /** 1 = selected, 0 = unselected */
  mask: Uint8Array;
  bounds: Rect;
}

export interface PixelClipboard {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  mask: Uint8Array;
}

export type ModalId =
  | null
  | 'new'
  | 'export'
  | 'resize'
  | 'effects'
  | 'adjustments'
  | 'slice'
  | 'command'
  | 'legal'
  | 'shortcuts';

export type EffectsTab = 'outline' | 'shadow' | 'replace';

export type LegalTab = 'terms' | 'privacy' | 'opensource';

export interface HistoryEntry {
  label: string;
  kind: 'cels' | 'snapshot';
  /** For fast per-cel pixel edits */
  celDiffs?: Array<{
    key: string;
    before: Uint8ClampedArray | null;
    after: Uint8ClampedArray | null;
  }>;
  /** For structural changes (layers, frames, resize, tags) */
  beforeProject?: Project;
  afterProject?: Project;
  beforeActiveLayerId?: string;
  afterActiveLayerId?: string;
  beforeActiveFrameId?: string;
  afterActiveFrameId?: string;
}

export type SpriteSheetLayout = 'horizontal' | 'vertical' | 'grid';

export interface ExportOptions {
  tab: 'single' | 'animated' | 'spritesheet' | 'project' | 'palette';
  singleFormat: 'png' | 'webp' | 'jpg';
  scale: number;
  transparentBg: boolean;
  bgColor: string;
  animatedFormat: 'gif' | 'zip';
  sheetLayout: SpriteSheetLayout;
  sheetColumns: number;
  sheetPadding: number;
  sheetMargin: number;
  includeJson: boolean;
  tagId: string; // 'all' or specific tag ID
  paletteFormat: 'hex' | 'gpl' | 'png';
}

export function celKey(layerId: string, frameId: string): string {
  return `${layerId}:${frameId}`;
}
