import type { ExportOptions, Frame, Project, SpriteSheetLayout } from '../types/pixel';
import { hexToRgba } from '../utils/color';
import { sanitizeFilename } from '../utils/sanitize';
import { bufferToCanvas, compositeFrame } from './compositor';
import { encodeAnimatedGif } from './gifEncoder';
import { buildZipBlob } from './zipWriter';

export interface PackedSheetResult {
  canvas: HTMLCanvasElement;
  metadataJson: string;
  frameRects: Array<{ name: string; x: number; y: number; w: number; h: number; duration: number }>;
  sheetWidth: number;
  sheetHeight: number;
}

function getExportFrameIndices(project: Project, tagId: string): number[] {
  if (tagId === 'all') {
    return project.frames.map((_, i) => i);
  }
  const tag = project.tags.find((t) => t.id === tagId);
  if (!tag) {
    return project.frames.map((_, i) => i);
  }
  const indices: number[] = [];
  for (let i = Math.max(0, tag.from); i <= Math.min(project.frames.length - 1, tag.to); i++) {
    indices.push(i);
  }
  return indices.length > 0 ? indices : [0];
}

function scaleRgbaNearest(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  scale: number,
  bgHex: string | null,
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const s = Math.max(1, Math.round(scale));
  const outW = width * s;
  const outH = height * s;
  const out = new Uint8ClampedArray(outW * outH * 4);
  const bg = bgHex ? hexToRgba(bgHex, 255) : null;

  for (let y = 0; y < outH; y++) {
    const sy = Math.floor(y / s);
    for (let x = 0; x < outW; x++) {
      const sx = Math.floor(x / s);
      const si = (sy * width + sx) * 4;
      const di = (y * outW + x) * 4;
      const sa = src[si + 3];
      if (!bg || sa === 255) {
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = sa;
      } else if (sa === 0) {
        out[di] = bg.r;
        out[di + 1] = bg.g;
        out[di + 2] = bg.b;
        out[di + 3] = 255;
      } else {
        const a = sa / 255;
        out[di] = Math.round(src[si] * a + bg.r * (1 - a));
        out[di + 1] = Math.round(src[si + 1] * a + bg.g * (1 - a));
        out[di + 2] = Math.round(src[si + 2] * a + bg.b * (1 - a));
        out[di + 3] = 255;
      }
    }
  }
  return { rgba: out, width: outW, height: outH };
}

/**
 * Renders a single composited frame to an integer-scaled HTMLCanvasElement.
 */
export function renderSingleFrameCanvas(
  project: Project,
  frameId: string,
  scale: number,
  transparentBg: boolean,
  bgColor: string,
): HTMLCanvasElement {
  const buf = compositeFrame(project, frameId);
  const scaled = scaleRgbaNearest(buf, project.width, project.height, scale, transparentBg ? null : bgColor);
  return bufferToCanvas(scaled.rgba, scaled.width, scaled.height);
}

/**
 * Converts a canvas element into a Blob with the requested image MIME type.
 */
export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality = 0.95): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode image blob.'));
      },
      mime,
      quality,
    );
  });
}

/**
 * Exports an animated GIF Blob with integer nearest-neighbor scaling and exact frame delays.
 */
export function exportAnimatedGifBlob(project: Project, options: ExportOptions): Blob {
  const indices = getExportFrameIndices(project, options.tagId);
  const scale = Math.max(1, Math.min(16, Math.round(options.scale)));
  const bg = options.transparentBg ? null : options.bgColor;

  const gifFrames = indices.map((idx) => {
    const f: Frame = project.frames[idx];
    const buf = compositeFrame(project, f.id);
    const scaled = scaleRgbaNearest(buf, project.width, project.height, scale, bg);
    return { rgba: scaled.rgba, delayMs: f.durationMs };
  });

  const outW = project.width * scale;
  const outH = project.height * scale;
  const bytes = encodeAnimatedGif(outW, outH, gifFrames, true);
  return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
}

/**
 * Exports a PNG frame sequence bundled inside a ZIP archive.
 */
export async function exportFrameSequenceZip(project: Project, options: ExportOptions): Promise<Blob> {
  const indices = getExportFrameIndices(project, options.tagId);
  const stem = sanitizeFilename(project.name, 'sprite');
  const entries = [];

  for (let i = 0; i < indices.length; i++) {
    const f = project.frames[indices[i]];
    const canvas = renderSingleFrameCanvas(project, f.id, options.scale, options.transparentBg, options.bgColor);
    const blob = await canvasToBlob(canvas, 'image/png');
    const data = new Uint8Array(await blob.arrayBuffer());
    const num = String(i + 1).padStart(3, '0');
    entries.push({ name: `${stem}_${num}.png`, data });
  }

  return buildZipBlob(entries);
}

/**
 * Computes sprite sheet dimensions and cell rectangles for horizontal, vertical, or grid layouts.
 */
export function packSpriteSheetLayout(
  frameCount: number,
  frameW: number,
  frameH: number,
  layout: SpriteSheetLayout,
  columns: number,
  padding: number,
  margin: number,
): { sheetW: number; sheetH: number; positions: Array<{ x: number; y: number }> } {
  const count = Math.max(1, frameCount);
  const pad = Math.max(0, Math.round(padding));
  const mar = Math.max(0, Math.round(margin));

  let cols = count;
  let rows = 1;
  if (layout === 'vertical') {
    cols = 1;
    rows = count;
  } else if (layout === 'grid') {
    cols = Math.max(1, Math.min(count, Math.round(columns)));
    rows = Math.ceil(count / cols);
  }

  const sheetW = mar * 2 + cols * frameW + Math.max(0, cols - 1) * pad;
  const sheetH = mar * 2 + rows * frameH + Math.max(0, rows - 1) * pad;

  const positions: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    positions.push({
      x: mar + c * (frameW + pad),
      y: mar + r * (frameH + pad),
    });
  }

  return { sheetW, sheetH, positions };
}

/**
 * Renders a packed sprite sheet canvas alongside Aseprite-compatible JSON metadata.
 */
export function buildSpriteSheet(project: Project, options: ExportOptions): PackedSheetResult {
  const indices = getExportFrameIndices(project, options.tagId);
  const scale = Math.max(1, Math.min(16, Math.round(options.scale)));
  const cellW = project.width * scale;
  const cellH = project.height * scale;

  const { sheetW, sheetH, positions } = packSpriteSheetLayout(
    indices.length,
    cellW,
    cellH,
    options.sheetLayout,
    options.sheetColumns,
    options.sheetPadding,
    options.sheetMargin,
  );

  const canvas = document.createElement('canvas');
  canvas.width = sheetW;
  canvas.height = sheetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D context for sprite sheet export.');
  }
  ctx.imageSmoothingEnabled = false;

  if (!options.transparentBg) {
    ctx.fillStyle = options.bgColor;
    ctx.fillRect(0, 0, sheetW, sheetH);
  }

  const stem = sanitizeFilename(project.name, 'sprite');
  const frameRects: PackedSheetResult['frameRects'] = [];
  const asepriteFrames: Record<string, unknown> = {};

  for (let i = 0; i < indices.length; i++) {
    const frameIndex = indices[i];
    const frame = project.frames[frameIndex];
    const pos = positions[i];
    const frameCanvas = renderSingleFrameCanvas(project, frame.id, scale, true, options.bgColor);
    ctx.drawImage(frameCanvas, pos.x, pos.y);

    const frameName = `${stem} ${i}.aseprite`;
    frameRects.push({
      name: frameName,
      x: pos.x,
      y: pos.y,
      w: cellW,
      h: cellH,
      duration: frame.durationMs,
    });

    asepriteFrames[frameName] = {
      frame: { x: pos.x, y: pos.y, w: cellW, h: cellH },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: cellW, h: cellH },
      sourceSize: { w: cellW, h: cellH },
      duration: frame.durationMs,
    };
  }

  const frameTags =
    options.tagId === 'all'
      ? project.tags.map((t) => ({
          name: t.name,
          from: t.from,
          to: t.to,
          direction: 'forward',
          color: `${t.color}ff`,
        }))
      : project.tags
          .filter((t) => t.id === options.tagId)
          .map((t) => ({
            name: t.name,
            from: 0,
            to: indices.length - 1,
            direction: 'forward',
            color: `${t.color}ff`,
          }));

  const metadata = {
    frames: asepriteFrames,
    meta: {
      app: 'PixelForge',
      version: '1.0',
      image: `${stem}_sheet.png`,
      format: 'RGBA8888',
      size: { w: sheetW, h: sheetH },
      scale: '1',
      frameTags,
      layers: project.layers.map((l) => ({
        name: l.name,
        opacity: l.opacity,
        blendMode: l.blendMode ?? 'normal',
      })),
    },
  };

  return {
    canvas,
    metadataJson: JSON.stringify(metadata, null, 2),
    frameRects,
    sheetWidth: sheetW,
    sheetHeight: sheetH,
  };
}

/**
 * Renders the current palette as a crisp PNG swatch image (16x16 per swatch).
 */
export function renderPalettePngCanvas(colors: string[], swatchSize = 16): HTMLCanvasElement {
  const count = Math.max(1, colors.length);
  const cols = Math.min(count, 16);
  const rows = Math.ceil(count / cols);
  const canvas = document.createElement('canvas');
  canvas.width = cols * swatchSize;
  canvas.height = rows * swatchSize;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < colors.length; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      ctx.fillStyle = colors[i];
      ctx.fillRect(c * swatchSize, r * swatchSize, swatchSize, swatchSize);
    }
  }
  return canvas;
}
