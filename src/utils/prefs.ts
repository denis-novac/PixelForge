import type { ToolOptions, ViewSettings } from '../types/pixel';
import { normalizeHex } from './color';
import { DEFAULT_TOOL_OPTIONS, DEFAULT_VIEW_SETTINGS } from './constants';

export const PREFS_STORAGE_KEY = 'pixelforge_prefs';

export interface StoredPreferences {
  view?: Partial<Omit<ViewSettings, 'panX' | 'panY'>>;
  toolOptions?: Partial<ToolOptions>;
  recentColors?: string[];
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;
}

/**
 * Safely loads and validates persisted UI preferences from localStorage.
 */
export function loadPreferences(): {
  view: ViewSettings;
  toolOptions: ToolOptions;
  recentColors: string[];
} {
  const baseView = { ...DEFAULT_VIEW_SETTINGS };
  const baseTools = { ...DEFAULT_TOOL_OPTIONS };
  const recentColors: string[] = [];

  if (typeof window === 'undefined') {
    return { view: baseView, toolOptions: baseTools, recentColors };
  }

  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { view: baseView, toolOptions: baseTools, recentColors };
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainRecord(parsed)) return { view: baseView, toolOptions: baseTools, recentColors };

    if (isPlainRecord(parsed.view)) {
      const v = parsed.view;
      baseView.zoom = clampNum(v.zoom, 1, 64, baseView.zoom);
      if (typeof v.showPixelGrid === 'boolean') baseView.showPixelGrid = v.showPixelGrid;
      if (v.tileGridSize === 0 || v.tileGridSize === 8 || v.tileGridSize === 16 || v.tileGridSize === 32) {
        baseView.tileGridSize = v.tileGridSize;
      }
      if (typeof v.tilePreview3x3 === 'boolean') baseView.tilePreview3x3 = v.tilePreview3x3;
      if (typeof v.showRulers === 'boolean') baseView.showRulers = v.showRulers;
      if (v.canvasBgMode === 'dark' || v.canvasBgMode === 'light' || v.canvasBgMode === 'gray' || v.canvasBgMode === 'solid') {
        baseView.canvasBgMode = v.canvasBgMode;
      }
      if (typeof v.canvasBgColor === 'string') {
        const hex = normalizeHex(v.canvasBgColor);
        if (hex) baseView.canvasBgColor = hex;
      }
      if (typeof v.onionSkin === 'boolean') baseView.onionSkin = v.onionSkin;
      baseView.onionSkinPrevCount = Math.round(clampNum(v.onionSkinPrevCount, 1, 3, baseView.onionSkinPrevCount));
      baseView.onionSkinNextCount = Math.round(clampNum(v.onionSkinNextCount, 0, 3, baseView.onionSkinNextCount));
      baseView.onionSkinOpacity = Math.round(clampNum(v.onionSkinOpacity, 10, 80, baseView.onionSkinOpacity));
      if (v.previewScale === 1 || v.previewScale === 2 || v.previewScale === 4) {
        baseView.previewScale = v.previewScale;
      }
      if (typeof v.timelineOpen === 'boolean') baseView.timelineOpen = v.timelineOpen;
      baseView.timelineHeight = Math.round(clampNum(v.timelineHeight, 140, 480, baseView.timelineHeight));
      baseView.rightPanelWidth = Math.round(clampNum(v.rightPanelWidth, 220, 400, baseView.rightPanelWidth));
    }

    if (isPlainRecord(parsed.toolOptions)) {
      const t = parsed.toolOptions;
      baseTools.brushSize = Math.round(clampNum(t.brushSize, 1, 16, baseTools.brushSize));
      if (t.brushShape === 'square' || t.brushShape === 'round') baseTools.brushShape = t.brushShape;
      baseTools.opacity = Math.round(clampNum(t.opacity, 1, 255, baseTools.opacity));
      if (typeof t.pixelPerfect === 'boolean') baseTools.pixelPerfect = t.pixelPerfect;
      if (typeof t.fillContiguous === 'boolean') baseTools.fillContiguous = t.fillContiguous;
      baseTools.fillTolerance = Math.round(clampNum(t.fillTolerance, 0, 255, baseTools.fillTolerance));
      if (t.shapeMode === 'outline' || t.shapeMode === 'filled') baseTools.shapeMode = t.shapeMode;
      if (t.ditherPattern === 'none' || t.ditherPattern === 'checker2x2' || t.ditherPattern === 'bayer4x4') {
        baseTools.ditherPattern = t.ditherPattern;
      }
      if (t.shadeMode === 'lighten' || t.shadeMode === 'darken') baseTools.shadeMode = t.shadeMode;
      baseTools.shadeStrength = Math.round(clampNum(t.shadeStrength, 1, 40, baseTools.shadeStrength));
      if (typeof t.sampleAllLayers === 'boolean') baseTools.sampleAllLayers = t.sampleAllLayers;
      if (typeof t.mirrorX === 'boolean') baseTools.mirrorX = t.mirrorX;
      if (typeof t.mirrorY === 'boolean') baseTools.mirrorY = t.mirrorY;
      if (t.tileMode === 'none' || t.tileMode === 'x' || t.tileMode === 'y' || t.tileMode === 'xy') {
        baseTools.tileMode = t.tileMode;
      }
      if (t.selectionShape === 'rect' || t.selectionShape === 'ellipse' || t.selectionShape === 'lasso') {
        baseTools.selectionShape = t.selectionShape;
      }
      if (t.selectionCombineMode === 'replace' || t.selectionCombineMode === 'add' || t.selectionCombineMode === 'subtract') {
        baseTools.selectionCombineMode = t.selectionCombineMode;
      }
    }

    if (Array.isArray(parsed.recentColors)) {
      const seen = new Set<string>();
      for (const c of parsed.recentColors) {
        if (typeof c !== 'string') continue;
        const hex = normalizeHex(c);
        if (hex && !seen.has(hex)) {
          seen.add(hex);
          recentColors.push(hex);
          if (recentColors.length >= 16) break;
        }
      }
    }
  } catch {
    // Ignore malformed localStorage entries and fall back to defaults.
  }

  return { view: baseView, toolOptions: baseTools, recentColors };
}

/**
 * Persists UI preferences to localStorage (excludes transient pan offsets).
 */
export function savePreferences(prefs: {
  view: ViewSettings;
  toolOptions: ToolOptions;
  recentColors: string[];
}): void {
  if (typeof window === 'undefined') return;
  try {
    const { panX: _px, panY: _py, ...persistView } = prefs.view;
    const payload: StoredPreferences = {
      view: persistView,
      toolOptions: prefs.toolOptions,
      recentColors: prefs.recentColors.slice(0, 16),
    };
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota or storage restriction errors silently.
  }
}
